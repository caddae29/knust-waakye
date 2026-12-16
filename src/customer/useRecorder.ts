import { useRef } from 'react'

/**
 * Records real audio with MediaRecorder when the browser allows the microphone.
 * Falls back to a timed, simulated recording (url = null) when it does not.
 */
export function useRecorder() {
  const rec = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const startedAt = useRef(0)
  const stopRequested = useRef(false)

  const start = async () => {
    startedAt.current = Date.now()
    stopRequested.current = false
    rec.current = null
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (stopRequested.current) { s.getTracks().forEach((t) => t.stop()); return }
      const r = new MediaRecorder(s)
      chunks.current = []
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data) }
      r.start()
      rec.current = r
      stream.current = s
    } catch {
      rec.current = null
    }
  }

  const stop = () =>
    new Promise<{ secs: number; url: string | null }>((resolve) => {
      const secs = (Date.now() - startedAt.current) / 1000
      const r = rec.current
      stopRequested.current = true
      if (!r || r.state === 'inactive') return resolve({ secs, url: null })
      r.onstop = () => {
        stream.current?.getTracks().forEach((t) => t.stop())
        const blob = new Blob(chunks.current, { type: r.mimeType || 'audio/webm' })
        resolve({ secs, url: blob.size ? URL.createObjectURL(blob) : null })
      }
      try {
        r.stop()
      } catch {
        // The recorder already died (microphone unplugged, permission pulled): keep the order going without audio.
        stream.current?.getTracks().forEach((t) => t.stop())
        resolve({ secs, url: null })
      }
    })

  return { start, stop }
}

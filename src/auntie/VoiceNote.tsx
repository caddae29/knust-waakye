import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { speak } from '@/lib/ui'

/** Simulated WhatsApp voice note: progress over its duration, transcript read aloud. */
export default function VoiceNote({ secs, transcript, audioUrl, big = false, compact = false }: { secs: number; transcript?: string; audioUrl?: string; big?: boolean; compact?: boolean }) {
  const [pos, setPos] = useState(0)
  const [playing, setPlaying] = useState(false)
  const timer = useRef<number | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)

  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current) }, [])

  const toggle = () => {
    if (playing) {
      if (timer.current) window.clearInterval(timer.current)
      window.speechSynthesis?.cancel()
      audio.current?.pause()
      setPlaying(false)
      return
    }
    setPlaying(true)
    setPos(0)
    // The original recording plays as spoken, in the customer's own voice and language.
    if (audioUrl) {
      audio.current = new Audio(audioUrl)
      void audio.current.play().catch(() => {})
    } else if (transcript) speak(transcript, undefined, 'person')
    const startedAt = Date.now()
    timer.current = window.setInterval(() => {
      const p = (Date.now() - startedAt) / 1000 / secs
      if (p >= 1) {
        if (timer.current) window.clearInterval(timer.current)
        setPos(0)
        setPlaying(false)
      } else setPos(p)
    }, 80)
  }

  const bars = big ? 28 : 14
  if (compact)
    return (
      <button type="button" onClick={toggle} aria-label={playing ? 'Pause voice note' : 'Play voice note'} className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-cream-2 text-ink">
        <span className="absolute inset-x-0 bottom-0 bg-terra/25" style={{ height: `${pos * 100}%` }} />
        {playing ? <Pause size={22} fill="currentColor" strokeWidth={0} className="relative" /> : <Play size={22} fill="currentColor" strokeWidth={0} className="relative translate-x-0.5" />}
      </button>
    )
  return (
    <div className={`flex items-center ${big ? 'gap-4' : 'gap-2'}`}>
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`flex shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${big ? 'h-24 w-24 bg-terra text-white shadow-card' : 'h-12 w-12 bg-cream-2 text-ink'}`}
      >
        {playing ? <Pause size={big ? 44 : 22} fill="currentColor" strokeWidth={0} /> : <Play size={big ? 44 : 22} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />}
      </button>
      <div className="flex flex-1 items-center gap-[3px]" aria-hidden>
        {Array.from({ length: bars }).map((_, i) => {
          const h = 30 + Math.abs(Math.sin(i * 1.7 + secs)) * 70
          const on = i / bars < pos
          return <span key={i} className={`w-[4px] rounded-full ${on ? 'bg-terra' : 'bg-ink/20'}`} style={{ height: `${(big ? 44 : 22) * (h / 100)}px` }} />
        })}
      </div>
      <span className={`shrink-0 tabular-nums font-semibold text-ink-2 ${big ? 'text-[20px]' : 'text-[14px]'}`}>0:{String(secs).padStart(2, '0')}</span>
    </div>
  )
}

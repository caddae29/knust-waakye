import { useEffect, useRef, useState } from 'react'
import { Mic } from 'lucide-react'
import { feedback } from '@/lib/ui'
import { useRecorder } from './useRecorder'

/** Hold to record; release to finish. Recordings under one second are ignored. */
export default function RecordButton({ onDone, size = 136, hint = 'Hold to talk' }: { onDone: (secs: number, url: string | null) => void; size?: number; hint?: string }) {
  const { start, stop } = useRecorder()
  const [elapsed, setElapsed] = useState(0)
  const [on, setOn] = useState(false)
  const startedAt = useRef(0)

  useEffect(() => {
    if (!on) return
    const t = window.setInterval(() => setElapsed((Date.now() - startedAt.current) / 1000), 100)
    return () => window.clearInterval(t)
  }, [on])

  const begin = () => {
    feedback('tap')
    startedAt.current = Date.now()
    setElapsed(0)
    setOn(true)
    void start()
  }
  const end = async () => {
    if (!on) return
    setOn(false)
    const { secs, url } = await stop()
    if (secs >= 1) {
      feedback('ok')
      onDone(Math.min(59, Math.round(secs)), url)
    } else if (url) URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        aria-label="Hold to record your order"
        onPointerDown={begin}
        onPointerUp={end}
        onPointerLeave={end}
        onContextMenu={(e) => e.preventDefault()}
        className={`relative flex touch-none select-none items-center justify-center rounded-full text-white transition-transform active:scale-95 ${on ? 'bg-alarm' : 'bg-leaf shadow-[0_12px_30px_-8px_rgb(23_96_58/0.6)]'}`}
        style={{ width: size, height: size }}
      >
        {on && <span className="absolute inset-0 animate-pulse-ring rounded-full bg-alarm" />}
        <Mic size={size * 0.44} strokeWidth={2.25} className="relative" />
      </button>
      {on ? (
        <span className="font-display text-[26px] font-extrabold tabular-nums text-alarm">0:{String(Math.floor(elapsed)).padStart(2, '0')}</span>
      ) : (
        <span className="text-[16px] font-bold text-ink-3">{hint}</span>
      )}
    </div>
  )
}

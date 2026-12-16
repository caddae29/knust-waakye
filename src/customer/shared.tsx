import { useState, type ReactNode } from 'react'
import { ArrowLeft, Check, Copy, Star } from 'lucide-react'
import { feedback } from '@/lib/ui'

export function GhanaFlag({ size = 28 }: { size?: number }) {
  return (
    <span className="relative inline-flex flex-col overflow-hidden rounded-[4px] ring-1 ring-black/10" style={{ width: size * 1.4, height: size }} aria-label="Ghana">
      <span className="flex-1 bg-[#ce1126]" />
      <span className="flex flex-1 items-center justify-center bg-[#fcd116]">
        <Star size={size * 0.34} fill="#000" strokeWidth={0} />
      </span>
      <span className="flex-1 bg-[#006b3f]" />
    </span>
  )
}

export function TopBar({ onBack, title, right }: { onBack?: () => void; title?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex min-h-16 items-center gap-2 px-4 pt-2">
      {onBack && (
        <button type="button" onClick={onBack} aria-label="Back" className="-ml-2 flex h-14 w-14 items-center justify-center rounded-full active:bg-black/5">
          <ArrowLeft size={28} strokeWidth={2.5} />
        </button>
      )}
      <div className="flex-1 text-[18px] font-bold">{title}</div>
      {right}
    </div>
  )
}

export function CopyId({ id, tone = 'dark' }: { id: string; tone?: 'dark' | 'light' }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(id).catch(() => {})
        feedback('tap')
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1600)
      }}
      aria-label={`Copy order ID ${id}`}
      className={`flex min-h-14 items-center gap-3 rounded-2xl px-4 ${tone === 'light' ? 'bg-white/15 text-white' : 'bg-white text-ink shadow-card'}`}
    >
      <span className="font-display text-[28px] font-extrabold tracking-[0.06em] tabular-nums">{id}</span>
      {copied ? <Check size={22} strokeWidth={3} /> : <Copy size={22} />}
    </button>
  )
}

export function Dots({ filled, total = 5, light = false }: { filled: number; total?: number; light?: boolean }) {
  return (
    <span className="flex gap-1.5" aria-label={`${Math.min(filled, total)} of ${total} payments`}>
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className={`h-3.5 w-3.5 rounded-full border-2 ${i < filled ? (light ? 'border-white bg-white' : 'border-leaf bg-leaf') : light ? 'border-white/60' : 'border-ink-3'}`} />
      ))}
    </span>
  )
}

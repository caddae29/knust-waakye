import type { ReactNode } from 'react'
import { Delete } from 'lucide-react'
import { feedback } from './ui'

export default function Keypad({ onKey, onDelete, extra, dark = false }: { onKey: (d: string) => void; onDelete: () => void; extra?: ReactNode; dark?: boolean }) {
  const key = `flex h-[64px] items-center justify-center rounded-2xl font-display text-[32px] font-bold active:scale-95 transition-transform ${dark ? 'bg-white/10 text-cream active:bg-white/20' : 'bg-white text-ink shadow-card active:bg-cream-2'}`
  return (
    <div className="grid grid-cols-3 gap-2.5">
      {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
        <button key={d} type="button" className={key} onClick={() => { feedback('tap'); onKey(d) }}>
          {d}
        </button>
      ))}
      {extra ?? <span />}
      <button type="button" className={key} onClick={() => { feedback('tap'); onKey('0') }}>
        0
      </button>
      <button type="button" aria-label="Delete" className={`${key} ${dark ? '' : 'bg-cream-2!'}`} onClick={onDelete}>
        <Delete size={30} strokeWidth={2.5} />
      </button>
    </div>
  )
}

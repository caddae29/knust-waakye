import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, Package, Hand, Hourglass, Mic, Minus, Plus } from 'lucide-react'
import { findCustomer, isOpen, packsLeft, useStore } from '@/lib/store'
import { feedback } from '@/lib/ui'
import OrderCard, { type Shelf } from './OrderCard'

const SHELF_STYLE: Record<Shelf, { badge: string; icon: ReactNode; en: string }> = {
  waiting: { badge: 'bg-plum text-white', icon: <Hourglass size={18} strokeWidth={3} />, en: 'Waiting' },
  ready: { badge: 'bg-leaf text-white', icon: <Check size={18} strokeWidth={3.5} />, en: 'Ready' },
  cooking: { badge: 'bg-amber text-ink', icon: <Package size={18} strokeWidth={3} />, en: 'To pack' },
  collected: { badge: 'bg-ink-3 text-white', icon: <Hand size={18} strokeWidth={3} />, en: 'Collected' },
}

function Section({ shelf, count, open, onToggle, children }: { shelf: Shelf; count: number; open: boolean; onToggle: () => void; children: ReactNode }) {
  const s = SHELF_STYLE[shelf]
  return (
    <section className="flex flex-col gap-3">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-16 items-center gap-3 text-left">
        <span className={`flex h-11 min-w-11 items-center justify-center gap-1 rounded-full px-3 font-display text-[22px] font-extrabold ${s.badge}`}>
          {s.icon}
          {count}
        </span>
        <span className="text-[22px] font-bold">{s.en}</span>
        <ChevronDown size={28} className={`ml-auto text-ink-2 transition-transform ${open ? '' : '-rotate-90'}`} />
      </button>
      {open && children}
    </section>
  )
}

export default function Queue({ onPack, onCollect, onOpenNew, setUndo }: { onPack: (id: string) => void; onCollect: (code?: string) => void; onOpenNew: () => void; setUndo: (u: { label: string; undo: () => void } | null) => void }) {
  const { state, dispatch } = useStore()
  const [openShelves, setOpen] = useState<Record<Shelf, boolean>>({ waiting: true, ready: true, cooking: true, collected: false })
  const [editCooked, setEditCooked] = useState(false)
  /** What the Open switch had to change to open the shop (Waakye finished, no packs left). */
  const [openNote, setOpenNote] = useState<string | null>(null)

  const byPickup = [...state.orders].sort((a, b) => a.pickup - b.pickup)
  const isWaiting = (o: (typeof byPickup)[0]) => o.status === 'ready' && state.now - o.pickup >= 15
  const shelves: Record<Shelf, typeof byPickup> = {
    waiting: byPickup.filter(isWaiting),
    ready: byPickup.filter((o) => o.status === 'ready' && !isWaiting(o)),
    cooking: byPickup.filter((o) => o.status === 'cooking'),
    collected: byPickup.filter((o) => o.status === 'collected' || o.status === 'noshow').reverse(),
  }
  const toPack = shelves.cooking.reduce((n, o) => n + o.packs.length, 0)
  const newOrders = state.orders.filter((o) => o.status === 'new')
  const left = packsLeft(state)
  const open = isOpen(state)

  return (
    <div className="flex flex-col gap-5 px-4 pt-3 pb-6">
      {/* Top: packs to pack + stop switch */}
      <div className="flex items-stretch gap-3">
        <div className="flex flex-1 items-center gap-3 rounded-[20px] bg-ink p-4 text-cream">
          <span className="font-display text-[76px] font-extrabold leading-[0.8] tabular-nums">{toPack}</span>
          <span className="text-[22px] font-bold leading-tight">To pack</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={open}
          aria-label="Taking orders"
          onClick={() => {
            if (open) { feedback('error'); dispatch({ type: 'setTaking', value: false }); return }
            // Turning on clears whatever was keeping the shop closed, and says so.
            feedback('ok')
            const fixed: string[] = []
            if (!state.takingOrders) dispatch({ type: 'setTaking', value: true })
            if (state.finished.waakye) { dispatch({ type: 'toggleFinished', id: 'waakye' }); fixed.push('Waakye is no longer marked finished.') }
            if (left <= 0) {
              const cooked = state.cooked - left + 5
              dispatch({ type: 'setCooked', value: cooked })
              setEditCooked(true)
              fixed.push(`No packs were left, so Cooked today is now ${cooked}. Change it below if needed.`)
            }
            setOpenNote(fixed.length ? fixed.join(' ') : null)
          }}
          className={`flex w-[124px] flex-col items-center justify-center gap-2 rounded-[20px] p-3 transition-colors ${open ? 'bg-white text-ink shadow-card' : 'bg-alarm text-white'}`}
        >
          <span className={`relative h-9 w-16 rounded-full transition-colors ${open ? 'bg-leaf' : 'bg-white/30'}`}>
            <span className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${open ? 'left-8' : 'left-1'}`} />
          </span>
          <span className="text-[18px] font-bold">{open ? 'Open' : 'Stopped'}</span>
        </button>
      </div>

      {openNote && open && (
        <p role="status" className="-mt-2 rounded-[16px] bg-leaf/10 px-4 py-3 text-[15px] font-semibold text-leaf">{openNote}</p>
      )}

      {/* Morning pack counter */}
      <div className="rounded-[20px] bg-white p-4 shadow-card">
        <button type="button" onClick={() => setEditCooked((v) => !v)} className="flex w-full items-center gap-3 text-left" aria-expanded={editCooked}>
          <span className="font-display text-[40px] font-extrabold leading-none tabular-nums">{Math.max(0, left)}</span>
          <span className="text-[20px] font-bold text-ink-3">/ {state.cooked}</span>
          <span className="ml-1 text-[18px] font-bold">Left</span>
          <ChevronDown size={24} className={`ml-auto text-ink-2 transition-transform ${editCooked ? 'rotate-180' : ''}`} />
        </button>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-cream-2">
          <div className={`h-full rounded-full transition-all ${left <= 5 ? 'bg-alarm' : 'bg-leaf'}`} style={{ width: `${Math.max(0, Math.min(100, (left / Math.max(1, state.cooked)) * 100))}%` }} />
        </div>
        {editCooked && (
          <div className="mt-4 flex items-center gap-3">
            <span className="text-[17px] font-bold">Cooked today</span>
            <div className="ml-auto flex items-center gap-2">
              <button type="button" aria-label="Fewer cooked" onClick={() => dispatch({ type: 'setCooked', value: state.cooked - 5 })} className="flex h-16 w-16 items-center justify-center rounded-full bg-cream-2"><Minus size={28} strokeWidth={3} /></button>
              <span className="w-14 text-center font-display text-[36px] font-extrabold tabular-nums">{state.cooked}</span>
              <button type="button" aria-label="More cooked" onClick={() => dispatch({ type: 'setCooked', value: state.cooked + 5 })} className="flex h-16 w-16 items-center justify-center rounded-full bg-ink text-cream"><Plus size={28} strokeWidth={3} /></button>
            </div>
          </div>
        )}
      </div>

      {/* New tray */}
      {newOrders.length > 0 && (
        <button type="button" onClick={onOpenNew} className="animate-slide-up flex min-h-20 items-center gap-4 rounded-[20px] bg-terra px-4 py-3 text-left text-white shadow-card active:scale-[0.99]">
          <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-white/20">
            <span className="absolute inset-0 animate-pulse-ring rounded-full bg-white" />
            <Mic size={28} strokeWidth={2.5} />
          </span>
          <span className="font-display text-[44px] font-extrabold leading-none">{newOrders.length}</span>
          <span className="text-[22px] font-bold">New orders</span>
        </button>
      )}

      {(['waiting', 'ready', 'cooking', 'collected'] as Shelf[]).map((shelf) =>
        shelf === 'waiting' && shelves.waiting.length === 0 ? null : (
          <Section key={shelf} shelf={shelf} count={shelves[shelf].length} open={openShelves[shelf]} onToggle={() => setOpen((s) => ({ ...s, [shelf]: !s[shelf] }))}>
            {shelves[shelf].length === 0 ? (
              <div className="rounded-[20px] border-2 border-dashed border-cream-2 py-6 text-center text-ink-3">
                <span className="text-[17px] font-bold">Empty</span>
              </div>
            ) : (
              shelves[shelf].map((o) => (
                <OrderCard key={o.id} order={o} customer={findCustomer(state, o.customerId)} shelf={shelf} onPack={() => onPack(o.id)} onCollect={() => onCollect(o.code)} setUndo={setUndo} />
              ))
            )}
          </Section>
        ),
      )}
    </div>
  )
}

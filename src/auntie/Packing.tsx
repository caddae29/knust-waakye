import { useEffect, useMemo, useState } from 'react'
import { Check, PenLine, X } from 'lucide-react'
import { ITEMS, packLines, spokenOrder } from '@/lib/data'
import { findCustomer, useStore } from '@/lib/store'
import { Avatar, Chilli, FoodPhoto, feedback, speak } from '@/lib/ui'

/**
 * Packing ticks are what Auntie has physically put in the pack.
 * They always start empty, however the order arrived; the recording never pre-ticks them.
 */
export default function Packing({ id, onClose, onReady }: { id: string; onClose: () => void; onReady: (code: string) => void }) {
  const { state, dispatch } = useStore()
  const order = state.orders.find((o) => o.id === id)
  const customer = order ? findCustomer(state, order.customerId) : undefined
  const [ticks, setTicks] = useState<Record<string, boolean>>({})
  const [done, setDone] = useState<string | null>(null)

  const required = useMemo(() => (order ? order.packs.flatMap((p, i) => packLines(p).map((l) => `${i}:${l.id}`)) : []), [order])

  useEffect(() => {
    if (order) speak(spokenOrder(order, customer))
    return () => window.speechSynthesis?.cancel()
    // Spoken once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!order) return null
  const allDone = required.length > 0 && required.every((k) => ticks[k])
  const packDone = (i: number) => required.filter((k) => k.startsWith(`${i}:`)).every((k) => ticks[k])
  const donePacks = order.packs.filter((_, i) => packDone(i)).length
  const toggle = (k: string) => { feedback('tap'); setTicks((t) => ({ ...t, [k]: !t[k] })) }

  if (done) {
    return (
      <div className="absolute inset-0 z-30 flex flex-col items-center justify-between bg-leaf px-6 pt-16 pb-8 text-white">
        <div className="animate-pop flex h-24 w-24 items-center justify-center rounded-full bg-white text-leaf">
          <Check size={60} strokeWidth={3.5} />
        </div>
        <div className="flex flex-col items-center gap-2">
          <PenLine size={36} className="opacity-80" aria-label="Write on pack" />
          <span className="font-display text-[150px] font-extrabold leading-none tracking-tight tabular-nums">{done}</span>
          <Avatar customer={customer} size={64} />
        </div>
        <button type="button" onClick={onClose} aria-label="Done" className="flex min-h-20 w-full items-center justify-center rounded-[20px] bg-white text-leaf active:scale-[0.98]">
          <Check size={44} strokeWidth={3.5} />
        </button>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-cream">
      <div className="flex items-center gap-3 px-4 pt-3">
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-card">
          <X size={32} strokeWidth={2.75} />
        </button>
        <Avatar customer={customer} size={56} />
        <span className="ml-auto font-display text-[96px] font-extrabold leading-[0.8] tabular-nums">{order.packs.length}</span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-4">
        {order.packs.length > 1 && (
          <div className="mb-4 flex items-center gap-3" aria-label={`${donePacks} of ${order.packs.length}`}>
            <div className="flex flex-1 gap-1.5">
              {order.packs.map((_, i) => <span key={i} className={`h-2.5 flex-1 rounded-full ${packDone(i) ? 'bg-leaf' : 'bg-cream-2'}`} />)}
            </div>
            <span className="font-display text-[20px] font-bold tabular-nums text-ink-2">{donePacks} of {order.packs.length}</span>
          </div>
        )}

        <div className="flex flex-col gap-4">
          {order.packs.map((p, i) => {
            const struck = [...(p.voice?.refused ?? []), ...(p.voice?.finished ?? [])]
            return (
              <div key={i} className={`rounded-[20px] bg-white p-4 shadow-card transition-shadow ${packDone(i) ? 'ring-4 ring-leaf' : ''}`}>
                {order.packs.length > 1 && <div className="mb-3 font-display text-[22px] font-extrabold">Pack {i + 1}</div>}
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {packLines(p).map((l) => {
                    const k = `${i}:${l.id}`
                    return (
                      <div key={l.id} className="flex flex-col items-center gap-2">
                        <span className="relative">
                          <FoodPhoto src={ITEMS[l.id].img} alt={ITEMS[l.id].name} size={88} ticked={!!ticks[k]} onTick={() => toggle(k)} />
                          {l.id === 'shito' && <span className="pointer-events-none absolute top-1 left-1 rounded-full bg-white p-0.5"><Chilli heat={p.shito as 'hot' | 'mild'} size={30} /></span>}
                        </span>
                        <span className="font-display text-[30px] font-extrabold leading-none tabular-nums">{l.id === 'shito' ? '' : l.tag ?? `¢${l.amount}`}</span>
                      </div>
                    )
                  })}
                  {struck.map((sid) => (
                    <div key={`x-${sid}`} className="flex flex-col items-center gap-2">
                      <FoodPhoto src={ITEMS[sid].img} alt={`No ${ITEMS[sid].name}`} size={88} refused />
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="border-t border-cream-2 bg-cream px-4 pt-3 pb-5">
        <button
          type="button"
          disabled={!allDone}
          aria-label="Ready"
          onClick={() => {
            feedback('ready')
            dispatch({ type: 'ready', id: order.id })
            setDone(order.code)
            onReady(order.code)
          }}
          className="flex min-h-20 w-full items-center justify-center gap-3 rounded-[20px] bg-leaf text-white transition-all active:scale-[0.98] disabled:bg-cream-2 disabled:text-ink-3"
        >
          <Check size={44} strokeWidth={3.5} />
          <span className="font-display text-[26px] font-extrabold">{allDone ? 'Ready' : `${required.filter((k) => ticks[k]).length} / ${required.length}`}</span>
        </button>
      </div>
    </div>
  )
}

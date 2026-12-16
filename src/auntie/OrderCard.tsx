import { useRef, useState } from 'react'
import { AlertTriangle, Bike, Check, CircleX, Coins, Hand, Megaphone, Package, Repeat, Send, UserX, Volume2 } from 'lucide-react'
import { ITEMS, ITEM_IDS, balanceDue, firstName, fmtTime, mask, orderHas, orderTotal, spokenOrder, type Customer, type Order } from '@/lib/data'
import PackChips from '@/components/PackChips'
import { useStore } from '@/lib/store'
import { Avatar, BigButton, PayBadge, feedback, useLongPress, useSpeaking } from '@/lib/ui'
import VoiceNote from './VoiceNote'

export type Shelf = 'waiting' | 'ready' | 'cooking' | 'collected'

const EDGE: Record<Shelf, string> = { waiting: 'bg-plum', ready: 'bg-leaf', cooking: 'bg-amber', collected: 'bg-ink-3' }

const NETWORK_NAME = { mtn: 'MTN', telecel: 'Telecel', airteltigo: 'AirtelTigo' } as const

/** What Auntie still has to collect: deposit paid (and how much), or that the customer has not chosen yet. */
export function PaymentNote({ order }: { order: Order }) {
  if (order.payState === 'paid') return null
  if (!order.payChosen) {
    return <p className="-mt-1 text-[16px] font-bold text-ink-3">Customer has not chosen how to pay yet</p>
  }
  if (order.method !== 'collect') return null
  return (
    <div className="-mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-cream-2 px-3 py-2 text-[16px] font-bold">
      {order.depositPaid ? (
        <span className="flex items-center gap-1.5 text-leaf"><Coins size={18} /> Deposit ¢{order.deposit} paid{order.depositNetwork ? ` (${NETWORK_NAME[order.depositNetwork]})` : ''}</span>
      ) : (
        <span className="flex items-center gap-1.5 text-ink-2"><Coins size={18} /> No deposit</span>
      )}
      <span className="ml-auto text-alarm">¢{balanceDue(order)} to collect</span>
    </div>
  )
}

export function MaskedPhone({ phone }: { phone: string }) {
  const [show, setShow] = useState(false)
  const press = useLongPress(() => { feedback('tap'); setShow(true) }, 500)
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="Hold to show number"
      className="select-none tabular-nums text-[15px] font-semibold text-ink-3"
      onPointerDown={press.onPointerDown}
      onPointerUp={() => { press.onPointerUp(); setShow(false) }}
      onPointerLeave={() => { press.onPointerLeave(); setShow(false) }}
      onContextMenu={press.onContextMenu}
    >
      {show ? phone.replace(/(\d{3})(\d{3})(\d+)/, '$1 $2 $3') : mask(phone)}
    </span>
  )
}

/** Every pack of an order in Auntie's format. */
export function OrderPacks({ order, photo = 44, big = false }: { order: Order; photo?: number; big?: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      {order.packs.map((p, i) => (
        <div key={i} className="flex items-start gap-2">
          {order.packs.length > 1 && <span className="mt-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-ink px-2 font-display text-[16px] font-extrabold text-cream">{i + 1}</span>}
          <PackChips pack={p} photo={photo} big={big} />
        </div>
      ))}
    </div>
  )
}

export default function OrderCard({ order, customer, shelf, onPack, onCollect, setUndo }: {
  order: Order
  customer: Customer | undefined
  shelf: Shelf
  onPack: () => void
  onCollect: () => void
  setUndo: (u: { label: string; undo: () => void } | null) => void
}) {
  const { state, dispatch } = useStore()
  const { speaking, say } = useSpeaking()
  const [dx, setDx] = useState(0)
  const start = useRef<number | null>(null)
  const late = state.now - order.pickup
  const packs = order.packs.length
  const returning = !!customer && (customer.momoCount > 0 || !!customer.usual)
  // Items that ran out after this order was placed.
  const gone = shelf === 'cooking' ? ITEM_IDS.filter((i) => i !== 'waakye' && state.finished[i] && orderHas(order, i)) : []

  const advance = () => {
    feedback('ok')
    if (shelf === 'cooking') onPack()
    else if (shelf === 'ready' || shelf === 'waiting') onCollect()
  }

  // Swipe right to advance the status.
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button,[role=button]') || shelf === 'collected') return
    start.current = e.clientX
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (start.current === null) return
    setDx(Math.max(0, Math.min(160, e.clientX - start.current)))
  }
  const onPointerUp = () => {
    if (start.current === null) return
    if (dx > 110) advance()
    start.current = null
    setDx(0)
  }

  const delay = (mins: number) => {
    const prev = order
    dispatch({ type: 'delay', id: order.id, mins })
    feedback('ok')
    setUndo({ label: `+${mins} min`, undo: () => dispatch({ type: 'restore', order: prev }) })
  }

  if (shelf === 'collected') {
    const noshow = order.status === 'noshow'
    return (
      <article className="relative flex items-center gap-3 overflow-hidden rounded-[20px] bg-white/70 py-3 pr-3 pl-5 shadow-card">
        <span className="absolute inset-y-0 left-0 w-2 bg-ink-3" />
        <Avatar customer={customer} size={44} />
        <span className="font-display text-[32px] font-extrabold leading-none text-ink-2">{packs}</span>
        <div className="flex flex-1 flex-col">
          {noshow ? <span className="text-[17px] font-bold text-ink-2">Did not come</span> : <span className="flex items-center gap-1.5 text-ink-2"><Hand size={20} /> <span className="text-[17px] font-bold">{fmtTime(order.pickup)}</span></span>}
          <span className="text-[11px] font-medium tracking-wide text-ink-3">{order.id}</span>
        </div>
        {noshow && customer && customer.dots > 0 ? (
          <button type="button" onClick={() => { feedback('tap'); dispatch({ type: 'clearDot', customerId: customer.id }) }} className="flex min-h-16 items-center gap-1.5 rounded-2xl bg-cream-2 px-3 text-[15px] font-bold">
            <CircleX size={20} /> Clear dot
          </button>
        ) : (
          <span className="flex items-center gap-2">
            <span className="font-display text-[22px] font-extrabold tabular-nums text-ink-2">¢{orderTotal(order)}</span>
            <PayBadge state={order.payState} size={40} />
          </span>
        )}
      </article>
    )
  }

  return (
    <article className="relative touch-pan-y select-none" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      <div className={`absolute inset-0 flex items-center rounded-[20px] pl-6 text-white ${shelf === 'cooking' ? 'bg-amber' : 'bg-leaf'}`} aria-hidden>
        {shelf === 'cooking' ? <Package size={36} /> : <Hand size={36} />}
      </div>
      <div
        className={`relative overflow-hidden rounded-[20px] bg-white shadow-card ${shelf === 'ready' ? 'ring-2 ring-leaf/30' : ''}`}
        style={{ transform: `translateX(${dx}px)`, transition: start.current === null ? 'transform 0.25s ease' : 'none' }}
      >
        <span className={`absolute inset-y-0 left-0 w-2.5 ${EDGE[shelf]}`} />
        <div className="flex flex-col gap-4 py-4 pr-4 pl-6">
          {/* Who + when */}
          <div className="flex items-center gap-3">
            <Avatar customer={customer} size={56} showTrust unlockAfter={state.settings.unlockAfter} onHold={() => { if (customer) { feedback('ok'); dispatch({ type: 'toggleOverride', customerId: customer.id }) } }} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-1.5 text-[21px] font-bold leading-tight">
                <span className="truncate">{customer?.name ? firstName(customer.name) : 'GH'}</span>
                {returning && <Repeat size={18} strokeWidth={2.75} className="shrink-0 text-terra" aria-label="Returning customer" />}
              </span>
              {customer && <MaskedPhone phone={customer.phone} />}
            </div>
            <span className="flex flex-col items-end">
              {order.fulfil === 'delivery' && <Bike size={26} strokeWidth={2.5} className="text-terra" aria-label="Delivery" />}
              <span className={`font-display text-[40px] font-extrabold leading-none tabular-nums ${late > 0 && shelf !== 'cooking' ? 'text-plum' : ''}`}>{fmtTime(order.pickup)}</span>
            </span>
          </div>
          {order.fulfil === 'delivery' && (
            <div className="-mt-1 flex items-center gap-2 rounded-2xl bg-terra-soft px-3 py-2 text-terra-deep">
              <Bike size={22} strokeWidth={2.5} />
              <span className="truncate text-[18px] font-bold">{order.address}</span>
            </div>
          )}

          {/* What */}
          <div className="flex items-start gap-4">
            <span className="font-display text-[64px] font-extrabold leading-[0.85] tabular-nums">{packs}</span>
            <OrderPacks order={order} />
          </div>

          {gone.map((id) => {
            const asked = order.asked?.includes(id)
            return (
              <div key={id} className="flex items-center gap-3 rounded-2xl bg-amber-soft p-2 pl-3 ring-2 ring-amber">
                <AlertTriangle size={24} className="shrink-0 text-ink" />
                <span className="flex-1 text-[17px] font-extrabold">{ITEMS[id].name} finished</span>
                <button type="button" disabled={asked} onClick={() => { feedback('ok'); dispatch({ type: 'askRemove', id: order.id, item: id }) }} className="flex min-h-16 items-center gap-2 rounded-xl bg-ink px-4 font-bold text-cream disabled:bg-leaf">
                  {asked ? <Check size={22} strokeWidth={3} /> : <Send size={20} />} {asked ? 'Asked' : 'Ask'}
                </button>
              </div>
            )
          })}

          {/* Money + listen */}
          <div className="flex items-center gap-3">
            <PayBadge state={order.payState} size={48} />
            <span className="font-display text-[40px] font-extrabold leading-none tabular-nums">¢{orderTotal(order)}</span>
            <div className="ml-auto flex items-center gap-2">
              {order.voiceSecs > 0 && <VoiceNote secs={order.voiceSecs} transcript={order.transcript} audioUrl={order.audioUrl} compact />}
              <button type="button" onClick={() => say(spokenOrder(order, customer))} aria-label="Read order aloud" className={`flex h-16 w-16 items-center justify-center rounded-full text-white transition-transform active:scale-95 ${speaking ? 'animate-pulse bg-terra-deep' : 'bg-terra'}`}>
                <Volume2 size={32} strokeWidth={2.5} />
              </button>
            </div>
          </div>
          <PaymentNote order={order} />

          {/* Actions */}
          {shelf === 'waiting' ? (
            <div className="flex flex-col gap-2">
              <BigButton tone="plum" className="w-full text-[20px]" onClick={() => { feedback('ok'); dispatch({ type: 'remind', customerId: order.customerId, kind: 'remind' }); setUndo({ label: 'Reminder sent', undo: () => {} }) }}>
                <Megaphone size={28} /> Remind
              </BigButton>
              {late >= 45 && (
                <BigButton
                  tone="red"
                  className="w-full text-[20px]"
                  onClick={() => {
                    const prevOrder = order
                    const prevCustomer = customer
                    feedback('error')
                    dispatch({ type: 'noShow', id: order.id })
                    setUndo({ label: `+${packs} packs back`, undo: () => dispatch({ type: 'restore', order: prevOrder, customer: prevCustomer }) })
                  }}
                >
                  <UserX size={28} /> DID NOT COME
                </BigButton>
              )}
              <BigButton tone="light" className="w-full text-[20px]" onClick={onCollect}>
                <Hand size={26} /> Hand over
              </BigButton>
            </div>
          ) : (
            <div className="flex gap-2">
              <button type="button" onClick={() => delay(15)} className="min-h-16 w-[68px] shrink-0 rounded-[18px] bg-cream-2 font-display text-[19px] font-extrabold active:scale-95">+15</button>
              <button type="button" onClick={() => delay(30)} className="min-h-16 w-[68px] shrink-0 rounded-[18px] bg-cream-2 font-display text-[19px] font-extrabold active:scale-95">+30</button>
              {shelf === 'cooking' ? (
                <BigButton tone="ink" className="flex-1 text-[20px]" onClick={onPack}><Package size={28} /> Pack</BigButton>
              ) : (
                <BigButton tone="green" className="flex-1 text-[20px]" onClick={onCollect}>{order.fulfil === 'delivery' ? <><Bike size={28} /> Delivered</> : <><Hand size={28} /> Hand over</>}</BigButton>
              )}
            </div>
          )}

          <div className="-mt-1 text-[12px] font-medium tracking-[0.08em] text-ink-3">{order.id}</div>
        </div>
      </div>
    </article>
  )
}

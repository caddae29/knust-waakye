import { useEffect, useRef, useState } from 'react'
import { Bike, Check, Clock, Home, Store, Inbox, MessageCircle, Package, Play, ReceiptText, Repeat, Volume2, PencilLine, Send } from 'lucide-react'
import { cedi, firstName, fmtTime, orderTotal, type Customer, type Order } from '@/lib/data'
import ReceiptLines from '@/components/ReceiptLines'
import { useStore } from '@/lib/store'
import { BigButton, PayBadge, speak } from '@/lib/ui'
import { CopyId, TopBar } from './shared'

const STAGES = [
  { key: 'new', icon: Inbox, label: 'Received', on: 'bg-ink-3 text-white' },
  { key: 'cooking', icon: Package, label: 'Packing', on: 'bg-amber text-ink' },
  { key: 'ready', icon: Check, label: 'Ready', on: 'bg-leaf text-white' },
] as const

export default function Status({ order, customer, onHome, onAgain, onPay, onReceipt }: { order: Order; customer: Customer; onHome: () => void; onAgain: () => void; onPay: () => void; onReceipt: () => void }) {
  const { state } = useStore()
  const delivery = order.fulfil === 'delivery'
  const auntieNote = `${customer.name ? firstName(customer.name) : 'My dear'}, your food is ready. ${delivery ? 'It is on the way to you.' : 'You can come now.'}`
  const spoke = useRef(false)
  const [, force] = useState(0)

  useEffect(() => {
    if (order.status === 'ready' && !spoke.current) {
      spoke.current = true
      speak(auntieNote, undefined, 'person')
      force((n) => n + 1)
    }
    if (order.status !== 'ready') spoke.current = false
  }, [order.status, auntieNote])

  const myMessages = state.messages.filter((m) => m.customerId === customer.id && m.at >= order.createdAt).slice(-3).reverse()
  const lateMsg = myMessages.find((m) => m.kind === 'late')
  const finishedMsg = myMessages.find((m) => m.kind === 'finished')
  const minsLeft = order.pickup - state.now
  const stageIndex = order.status === 'new' ? 0 : order.status === 'cooking' ? 1 : 2
  const receiptLink = order.payChosen && (
    <button type="button" onClick={onReceipt} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl text-[17px] font-bold underline underline-offset-4">
      <ReceiptText size={20} /> Receipt
    </button>
  )

  if (order.status === 'ready') {
    return (
      <div className="flex h-full flex-col overflow-y-auto items-center bg-leaf px-6 pt-6 pb-4 text-center text-white">
        <div className="flex w-full justify-start"><button type="button" onClick={onHome} aria-label="Home" className="flex h-14 w-14 items-center justify-center rounded-full bg-white/15"><Home size={26} /></button></div>
        <span className="animate-pop mt-2 flex h-28 w-28 items-center justify-center rounded-full bg-white text-leaf"><Check size={72} strokeWidth={3.5} /></span>
        <span className="mt-5 font-display text-[40px] font-extrabold leading-tight">{delivery ? 'On its way' : 'You can come now'}</span>
        {delivery && <span className="mt-1 text-[16px] font-semibold opacity-85">To {order.address}</span>}
        <span className="mt-5 text-[15px] font-semibold opacity-80">{delivery ? 'Give this code at the door' : 'Show Auntie this code'}</span>
        <span className="font-display text-[132px] font-extrabold leading-[0.9] tracking-tight tabular-nums">{order.code}</span>
        <button type="button" onClick={() => speak(auntieNote, undefined, 'person')} className="mt-4 flex min-h-16 w-full items-center gap-3 rounded-[20px] bg-white/15 px-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-leaf"><Play size={22} fill="currentColor" strokeWidth={0} /></span>
          <span className="flex flex-1 items-center gap-[3px]" aria-hidden>
            {Array.from({ length: 18 }).map((_, i) => <span key={i} className="w-[4px] rounded-full bg-white/70" style={{ height: 8 + Math.abs(Math.sin(i * 1.3)) * 22 }} />)}
          </span>
          <span className="text-[15px] font-bold">Auntie</span>
        </button>
        <div className="mt-auto flex w-full items-center justify-between rounded-[20px] bg-white/10 px-4 py-3">
          <PayBadge state={order.payState} size={40} label />
          <span className="font-display text-[26px] font-extrabold tabular-nums">{cedi(orderTotal(order))}</span>
        </div>
        {receiptLink}
      </div>
    )
  }

  if (order.status === 'collected' || order.status === 'noshow') {
    return (
      <div className="flex h-full flex-col overflow-y-auto items-center px-6 pt-6 pb-6 text-center">
        <div className="flex w-full"><button type="button" onClick={onHome} aria-label="Home" className="flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-card"><Home size={26} /></button></div>
        <span className="mt-16 flex h-24 w-24 items-center justify-center rounded-full bg-terra text-white"><Check size={56} strokeWidth={3} /></span>
        <span className="mt-5 font-display text-[40px] font-extrabold">{order.status === 'collected' ? 'Enjoy your food' : 'Order closed'}</span>
        <span className="mt-3 text-[14px] font-medium tracking-wider text-ink-3">{order.id}</span>
        {receiptLink}
        <BigButton tone="terra" className="mt-auto w-full text-[20px]" onClick={onAgain}><Repeat size={24} /> Order again</BigButton>
      </div>
    )
  }

  // Voice-note order confirmed by Auntie: the customer now sees every price and the total, then pays.
  const awaitingPay = order.status === 'cooking' && !order.payChosen

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={onHome} title="My order" />
      <div className="flex-1 overflow-y-auto px-5 pb-5">
        <div className="flex flex-col items-center gap-2 pt-1">
          <span className="text-[14px] font-semibold text-ink-3">Order ID</span>
          <CopyId id={order.id} />
        </div>

        <ol className="mt-6 flex items-start justify-between">
          {STAGES.map((s, i) => {
            const Icon = s.icon
            const reached = i <= stageIndex
            return (
              <li key={s.key} className="relative flex flex-1 flex-col items-center gap-2">
                {i > 0 && <span className={`absolute top-8 right-1/2 left-[-50%] h-1.5 -translate-y-1/2 rounded-full ${reached ? 'bg-ink/70' : 'bg-cream-2'}`} />}
                <span className={`relative flex h-16 w-16 items-center justify-center rounded-full ${reached ? s.on : 'bg-cream-2 text-ink-3'} ${i === stageIndex ? 'shadow-card ring-4 ring-white' : ''}`}>
                  <Icon size={30} strokeWidth={2.75} />
                </span>
                <span className={`text-[16px] font-bold ${reached ? '' : 'text-ink-3'}`}>{s.label}</span>
              </li>
            )
          })}
        </ol>

        {order.status === 'new' ? (
          <div className="mt-6 rounded-[24px] bg-white p-5 shadow-card">
            <span className="flex items-center gap-2 font-display text-[24px] font-extrabold"><Send size={24} className="text-leaf" /> Sent to Auntie</span>
            {!order.payChosen && <p className="mt-2 text-[17px] font-semibold text-ink-2">Auntie will send you the total.</p>}
            <p className="mt-1 flex items-center gap-2 text-[16px] font-semibold text-ink-2">{delivery ? <><Bike size={18} /> {order.address} • {fmtTime(order.pickup)}</> : <><Store size={18} /> Pickup • {fmtTime(order.pickup)}</>}</p>
          </div>
        ) : awaitingPay ? (
          <div className="mt-6 flex flex-col gap-4 rounded-[24px] bg-white p-5 shadow-card ring-2 ring-leaf">
            <span className="flex items-center gap-2 font-display text-[24px] font-extrabold"><Check size={26} strokeWidth={3} className="text-leaf" /> Auntie confirmed</span>
            {!!order.changes?.length && (
              <div className="rounded-2xl bg-amber-soft p-3">
                <span className="flex items-center gap-2 text-[15px] font-extrabold"><PencilLine size={18} /> Auntie changed</span>
                <ul className="mt-1 flex flex-col gap-0.5 text-[15px] font-semibold">
                  {order.changes.map((c) => <li key={c}>{c}</li>)}
                </ul>
              </div>
            )}
            <ReceiptLines packs={order.packs} deliveryFee={order.deliveryFee} />
            <span className="flex items-center gap-2 text-[15px] font-semibold text-ink-2">{delivery ? <><Bike size={18} /> Delivery to {order.address} • {fmtTime(order.pickup)}</> : <><Store size={18} /> Pickup at the stall • {fmtTime(order.pickup)}</>}</span>
            <div className="flex items-end justify-between border-t-2 border-ink pt-3">
              <span className="text-[20px] font-extrabold">TOTAL</span>
              <span className="font-display text-[48px] font-extrabold leading-none tabular-nums">{cedi(orderTotal(order))}</span>
            </div>
          </div>
        ) : (
          <div className="mt-6 rounded-[24px] bg-amber p-5 text-ink">
            <div className="flex items-center gap-3">
              <Clock size={36} strokeWidth={2.75} />
              <span className="font-display text-[28px] font-extrabold leading-tight">{delivery ? 'Packing your food' : "Not yet, don't come"}</span>
            </div>
            {delivery && <div className="mt-2 flex items-center gap-2 text-[16px] font-bold"><Bike size={20} /> To {order.address}</div>}
            <div className="mt-4 flex items-end justify-between">
              <span className="font-display text-[64px] font-extrabold leading-none tabular-nums">{fmtTime(order.pickup)}</span>
              <span className="pb-1 text-right text-[18px] font-bold">{minsLeft > 0 ? `in ${minsLeft} min` : 'any moment'}</span>
            </div>
          </div>
        )}

        {lateMsg && (
          <div className="mt-3 flex items-center gap-3 rounded-[20px] bg-ink px-4 py-3 text-cream">
            <Volume2 size={24} className="shrink-0 text-amber" />
            <span className="text-[16px] font-semibold">{lateMsg.text}</span>
          </div>
        )}
        {finishedMsg && (
          <div className="mt-3 rounded-[20px] bg-amber-soft px-4 py-3 text-[16px] font-semibold ring-2 ring-amber">{finishedMsg.text}</div>
        )}

        {!awaitingPay && order.payChosen && (
          <div className="mt-4 flex items-center justify-between rounded-[20px] bg-white/60 px-4 py-3">
            <PayBadge state={order.payState} size={40} label />
            <span className="font-display text-[26px] font-extrabold tabular-nums">{cedi(orderTotal(order))}</span>
          </div>
        )}
        {receiptLink}

        {myMessages.length > 0 && (
          <div className="mt-5 flex flex-col gap-2">
            <span className="flex items-center gap-2 text-[13px] font-bold tracking-[0.12em] text-ink-3 uppercase"><MessageCircle size={16} /> WhatsApp</span>
            {myMessages.map((m) => <div key={m.id} className="self-start rounded-2xl rounded-tl-sm bg-[#dcf8c6] px-4 py-2.5 text-[15px] font-medium text-ink">{m.text}</div>)}
          </div>
        )}
      </div>
      {awaitingPay && (
        <div className="border-t border-cream-2 px-5 pt-3 pb-4">
          <BigButton tone="green" className="min-h-20 w-full text-[21px]" onClick={onPay}>Pay {cedi(orderTotal(order))}</BigButton>
        </div>
      )}
    </div>
  )
}

export function Track({ customer, onFound, onBack }: { customer: Customer; onFound: (id: string) => void; onBack: () => void }) {
  const { state } = useStore()
  const [value, setValue] = useState('')
  const [missing, setMissing] = useState(false)
  const mine = state.orders.filter((o) => o.customerId === customer.id).sort((a, b) => b.createdAt - a.createdAt)

  const find = (id: string) => {
    const o = mine.find((x) => x.id === id.trim().toUpperCase())
    if (o) onFound(o.id)
    else setMissing(true)
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={onBack} title="Track my order" />
      <div className="flex flex-col gap-3 px-5">
        <input
          value={value}
          onChange={(e) => { setMissing(false); setValue(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)) }}
          placeholder="AM26K417"
          aria-label="Order ID"
          autoFocus
          className="min-h-[76px] rounded-[20px] bg-white px-5 font-display text-[32px] font-extrabold tracking-[0.08em] shadow-card ring-2 ring-terra outline-none placeholder:text-ink-3/50"
        />
        <div className="grid grid-cols-2 gap-3">
          <BigButton tone="light" onClick={() => navigator.clipboard?.readText().then((t) => setValue(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))).catch(() => {})}>Paste</BigButton>
          <BigButton tone="terra" disabled={value.length !== 8} onClick={() => find(value)}>Track</BigButton>
        </div>
        {missing && <p className="rounded-2xl bg-alarm-soft px-4 py-3 text-[16px] font-semibold text-alarm">No order with that ID on your number.</p>}
      </div>
      {mine.length > 0 && (
        <div className="mt-8 flex flex-col gap-2 px-5">
          <span className="text-[13px] font-bold tracking-[0.12em] text-ink-3 uppercase">Your recent orders</span>
          {mine.slice(0, 3).map((o) => (
            <button key={o.id} type="button" onClick={() => onFound(o.id)} className="flex min-h-16 items-center justify-between rounded-[18px] bg-white px-4 shadow-card">
              <span className="font-display text-[22px] font-extrabold tracking-[0.06em]">{o.id}</span>
              <span className="text-[15px] font-semibold text-ink-2">{fmtTime(o.pickup)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

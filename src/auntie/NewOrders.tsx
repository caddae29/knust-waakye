import { useEffect, useState } from 'react'
import { Bike, Check, ChevronLeft, ChevronRight, Mic, Plus, Store, ThumbsUp, Trash2, Volume2 } from 'lucide-react'
import { TIME_SLOTS, firstName, fmtTime, newPack, orderTotal, spokenOrder, type Customer, type Order, type Pack } from '@/lib/data'
import PackEditor, { shitoMissing } from '@/components/PackEditor'
import { findCustomer, useStore } from '@/lib/store'
import { Avatar, PayBadge, feedback, useSpeaking } from '@/lib/ui'
import { MaskedPhone } from './OrderCard'
import VoiceNote from './VoiceNote'

/** A tapped order has no recording, so Auntie hears it read aloud instead, the same size as a voice note. */
function TappedOrderAudio({ order, customer }: { order: Order; customer?: Customer }) {
  const { speaking, say } = useSpeaking()
  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => { if (speaking) { window.speechSynthesis?.cancel() } else say(spokenOrder(order, customer)) }}
        aria-label={speaking ? 'Stop reading the order' : 'Hear this order read aloud'}
        className={`flex h-24 w-24 shrink-0 items-center justify-center rounded-full text-white shadow-card transition-transform active:scale-95 ${speaking ? 'animate-pulse bg-terra-deep' : 'bg-terra'}`}
      >
        <Volume2 size={44} strokeWidth={2.5} />
      </button>
      <div className="flex flex-col">
        <span className="text-[18px] font-bold">Tapped in app</span>
        <span className="text-[15px] font-semibold text-ink-3">Tap to hear the order</span>
      </div>
    </div>
  )
}

export default function NewOrders({ setUndo }: { setUndo: (u: { label: string; undo: () => void } | null) => void }) {
  const { state, dispatch } = useStore()
  const tray = state.orders.filter((o) => o.status === 'new').sort((a, b) => a.createdAt - b.createdAt)
  const [index, setIndex] = useState(0)
  const [sent, setSent] = useState(false)
  const i = Math.min(index, Math.max(0, tray.length - 1))
  const order = tray[i]

  useEffect(() => { if (index !== i) setIndex(i) }, [index, i])

  if (!order) {
    return (
      <div className="flex h-full flex-col overflow-y-auto items-center justify-center gap-5 px-8 text-center">
        <span className="flex h-28 w-28 items-center justify-center rounded-full bg-cream-2 text-ink-3">
          {sent ? <Check size={56} strokeWidth={3} className="text-leaf" /> : <Mic size={52} />}
        </span>
        <span className="text-[24px] font-bold">No new orders</span>
      </div>
    )
  }

  const customer = findCustomer(state, order.customerId)
  const update = (packs: Pack[], pickup = order.pickup) => dispatch({ type: 'updateDraft', id: order.id, packs, pickup })
  const unclear = order.packs.some((p) => (p.voice?.unclear.length ?? 0) > 0)

  const confirm = () => {
    const prev = order
    feedback('ok')
    dispatch({ type: 'accept', id: order.id })
    setSent(true)
    setUndo({ label: `${firstName(customer?.name ?? 'GH')} • ${order.code}`, undo: () => dispatch({ type: 'restore', order: prev }) })
  }

  return (
    <div key={order.id} className="animate-slide-up flex h-full flex-col overflow-y-auto">
      <div className="flex items-center gap-3 px-4 pt-3">
        <Avatar customer={customer} size={56} showTrust />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[22px] font-bold leading-tight">{customer?.name ? firstName(customer.name) : 'GH'}</span>
          {customer && <MaskedPhone phone={customer.phone} />}
        </div>
        <div className="flex items-center">
          <button type="button" aria-label="Previous" disabled={i === 0} onClick={() => setIndex(i - 1)} className="flex h-16 w-12 items-center justify-center rounded-2xl disabled:opacity-25"><ChevronLeft size={32} /></button>
          <span className="font-display text-[20px] font-bold tabular-nums">{i + 1}/{tray.length}</span>
          <button type="button" aria-label="Next" disabled={i >= tray.length - 1} onClick={() => setIndex(i + 1)} className="flex h-16 w-12 items-center justify-center rounded-2xl disabled:opacity-25"><ChevronRight size={32} /></button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-4">
        <div className={`rounded-[24px] bg-white p-4 shadow-card ${unclear ? 'ring-2 ring-amber' : ''}`}>
          {order.voiceSecs > 0 ? <VoiceNote big secs={order.voiceSecs} transcript={order.transcript} audioUrl={order.audioUrl} /> : <TappedOrderAudio order={order} customer={customer} />}
        </div>

        <div className="mt-4 flex flex-col gap-5">
          {order.packs.map((p, pi) => (
            <section key={pi} className="flex flex-col gap-2">
              <div className="flex min-h-12 items-center gap-3">
                <span className="font-display text-[22px] font-extrabold">Pack {pi + 1}</span>
                {order.packs.length > 1 && (
                  <button type="button" aria-label={`Remove pack ${pi + 1}`} onClick={() => update(order.packs.filter((_, j) => j !== pi))} className="ml-auto flex h-14 w-14 items-center justify-center rounded-2xl text-ink-3 active:bg-black/5">
                    <Trash2 size={24} />
                  </button>
                )}
              </div>
              <PackEditor mode="auntie" pack={p} onChange={(np) => update(order.packs.map((x, j) => (j === pi ? np : x)))} />
            </section>
          ))}
          <button type="button" onClick={() => update([...order.packs, newPack(state.prices)])} className="flex min-h-16 items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-ink/20 text-[19px] font-bold">
            <Plus size={26} /> Pack
          </button>
        </div>

        <div className={`mt-5 flex min-h-16 items-center gap-3 rounded-[20px] px-4 py-3 ${order.fulfil === 'delivery' ? 'bg-terra-soft text-terra-deep' : 'bg-white shadow-card'}`}>
          {order.fulfil === 'delivery' ? <Bike size={28} strokeWidth={2.5} /> : <Store size={28} strokeWidth={2.5} />}
          <span className="flex-1 truncate text-[19px] font-bold">{order.fulfil === 'delivery' ? order.address : 'Pickup'}</span>
          {order.fulfil === 'delivery' && <span className="font-display text-[22px] font-extrabold tabular-nums">¢{order.deliveryFee}</span>}
        </div>
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {TIME_SLOTS.map((t) => (
            <button key={t} type="button" aria-pressed={order.pickup === t} onClick={() => { feedback('tap'); update(order.packs, t) }} className={`min-h-16 rounded-[18px] font-display text-[19px] font-extrabold tabular-nums ${order.pickup === t ? 'bg-ink text-cream' : 'bg-white shadow-card'}`}>
              {fmtTime(t)}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-cream-2 px-4 pt-3 pb-4">
        <div className="mb-3 flex items-center justify-between">
          <PayBadge state={order.payState} size={44} />
          <span className="font-display text-[48px] font-extrabold leading-none tabular-nums">¢{orderTotal(order)}</span>
        </div>
        <button type="button" disabled={shitoMissing(order.packs)} onClick={confirm} className="flex min-h-20 w-full items-center justify-center gap-3 rounded-[20px] bg-leaf text-white active:scale-[0.98] disabled:bg-cream-2 disabled:text-ink-3">
          <ThumbsUp size={36} strokeWidth={2.5} />
          <span className="text-[24px] font-bold">Confirm</span>
        </button>
      </div>
    </div>
  )
}

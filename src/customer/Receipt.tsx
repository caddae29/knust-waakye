import { useState } from 'react'
import { Check, Download, MessageCircle } from 'lucide-react'
import { balanceDue, cedi, fmtTime, orderTotal, packLines, packTotal, type Order } from '@/lib/data'
import ReceiptLines from '@/components/ReceiptLines'
import { useStore } from '@/lib/store'
import { feedback } from '@/lib/ui'
import { networkName } from './PayFlow'
import { CopyId, TopBar } from './shared'

const today = () => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Itemised receipt. Carries the order ID, amounts and MoMo reference only: no phone number, balance or card detail. */
export default function Receipt({ order, fresh = false, onDone }: { order: Order; fresh?: boolean; onDone: () => void }) {
  const { dispatch } = useStore()
  const [sent, setSent] = useState(false)
  const [saved, setSaved] = useState(false)
  const total = orderTotal(order)
  const paid = order.payState === 'paid'

  const save = () => {
    const lines = order.packs
      .map((p, i) => `${order.packs.length > 1 ? `Pack ${i + 1} (GH¢${packTotal(p)})\n` : ''}${packLines(p).map((l) => `  ${l.name.padEnd(22)}${l.free ? 'free' : `GH¢${l.amount}`}`).join('\n')}`)
      .join('\n') + (order.deliveryFee ? `\n  ${'Delivery'.padEnd(22)}GH¢${order.deliveryFee}` : '')
    const pay = paid
      ? `Paid in full GH¢${total}\n${order.network ? networkName(order.network).name : ''} ref ${order.momoRef ?? ''}`
      : `${order.fulfil === 'delivery' ? 'To pay on delivery' : 'To pay at the stall'} GH¢${balanceDue(order)}${order.depositPaid ? ` (deposit GH¢${order.deposit} paid)` : ''}`
    const text = `Waakye Orders receipt\n${order.id}  ${today()}  ${order.fulfil === 'delivery' ? `delivery ${fmtTime(order.pickup)} to ${order.address}` : `pickup ${fmtTime(order.pickup)}`}\n\n${lines}\n\nTOTAL GH¢${total}\n${pay}\n`
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `receipt-${order.id}.txt`
    a.click()
    URL.revokeObjectURL(url)
    feedback('ok')
    setSaved(true)
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={onDone} title="Receipt" />
      <div className="flex-1 overflow-y-auto px-5 pb-4">
        {fresh && (
          <div role="status" className="animate-slide-up mb-4 flex items-center gap-3 rounded-[20px] bg-leaf p-4 text-white">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-leaf"><Check size={28} strokeWidth={3.5} /></span>
            <div className="flex flex-col">
              <span className="text-[19px] font-extrabold">Order made successfully</span>
              <span className="text-[15px] font-semibold opacity-90">Auntie has your order.</span>
            </div>
          </div>
        )}
        <div className="rounded-[24px] bg-white p-5 shadow-card">
          <div className="flex items-start justify-between gap-3 border-b-2 border-dashed border-ink/15 pb-4">
            <div className="flex flex-col gap-1">
              <CopyId id={order.id} />
              <span className="pl-1 text-[15px] font-semibold text-ink-2">{today()} • {order.fulfil === 'delivery' ? 'delivery' : 'pickup'} {fmtTime(order.pickup)}</span>
              {order.fulfil === 'delivery' && <span className="pl-1 text-[15px] font-semibold text-ink-2">To {order.address}</span>}
            </div>
            <div className="flex flex-col items-end">
              <span className="text-[12px] font-bold text-ink-3 uppercase">Code</span>
              <span className="font-display text-[34px] font-extrabold leading-none tabular-nums">{order.code}</span>
            </div>
          </div>

          <div className="py-4"><ReceiptLines packs={order.packs} deliveryFee={order.deliveryFee} /></div>

          <div className="flex items-end justify-between border-t-[3px] border-ink pt-3">
            <span className="text-[22px] font-extrabold">TOTAL</span>
            <span className="font-display text-[60px] font-black leading-none tabular-nums">{cedi(total)}</span>
          </div>
        </div>

        {paid ? (
          <div className="mt-4 rounded-[24px] bg-leaf p-5 text-white">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-leaf"><Check size={30} strokeWidth={3.5} /></span>
              <span className="font-display text-[24px] font-extrabold">Paid in full</span>
              <span className="ml-auto font-display text-[28px] font-extrabold tabular-nums">{cedi(total)}</span>
            </div>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[15px]">
              <dt className="opacity-80">Network</dt><dd className="text-right font-bold">{order.network ? `${networkName(order.network).name} ${networkName(order.network).sub}` : 'MoMo'}</dd>
              <dt className="opacity-80">MoMo ref</dt><dd className="text-right font-bold tabular-nums">{order.momoRef ?? '—'}</dd>
              <dt className="opacity-80">Cleared</dt><dd className="text-right font-bold tabular-nums">{order.paidAt ? fmtTime(order.paidAt) : '—'}</dd>
            </dl>
          </div>
        ) : order.method === 'collect' ? (
          <div className="mt-4 rounded-[24px] bg-amber-soft p-5 ring-2 ring-amber">
            <span className="font-display text-[22px] font-extrabold">{order.fulfil === 'delivery' ? 'To pay on delivery' : 'To pay at the stall'}</span>
            {order.depositPaid ? (
              <dl className="mt-3 grid grid-cols-[1fr_auto] items-baseline gap-y-1.5">
                <dt className="text-[16px] font-semibold">Total</dt><dd className="text-right font-display text-[20px] font-bold tabular-nums">{cedi(total)}</dd>
                <dt className="text-[16px] font-semibold">Deposit paid</dt><dd className="text-right font-display text-[20px] font-bold tabular-nums">−{cedi(order.deposit)}</dd>
                <dt className="text-[18px] font-extrabold">Balance due</dt><dd className="text-right font-display text-[56px] font-black leading-none tabular-nums">{cedi(balanceDue(order))}</dd>
              </dl>
            ) : (
              <div className="mt-2 font-display text-[56px] font-black leading-none tabular-nums">{cedi(balanceDue(order))}</div>
            )}
          </div>
        ) : (
          <div className="mt-4 rounded-[24px] bg-amber-soft p-5 text-[18px] font-bold">Payment pending</div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 border-t border-cream-2 px-5 pt-3 pb-4">
        <button type="button" onClick={save} className="flex min-h-16 items-center justify-center gap-2 rounded-[20px] bg-white text-[18px] font-extrabold ring-2 ring-inset ring-ink/15">
          {saved ? <Check size={22} strokeWidth={3} /> : <Download size={22} />} SAVE
        </button>
        <button type="button" onClick={() => { feedback('ok'); dispatch({ type: 'sendReceipt', id: order.id }); setSent(true) }} className="flex min-h-16 items-center justify-center gap-2 rounded-[20px] bg-[#1fa855] px-2 text-[16px] font-extrabold text-white">
          {sent ? <Check size={22} strokeWidth={3} /> : <MessageCircle size={22} />} SEND TO WHATSAPP
        </button>
      </div>
    </div>
  )
}

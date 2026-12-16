import { useEffect, useState } from 'react'
import { Banknote, Bike, Hand, Hourglass, NotebookPen, Package, X } from 'lucide-react'
import { balanceDue, firstName, orderTotal } from '@/lib/data'
import PackChips from '@/components/PackChips'
import Keypad from '@/lib/Keypad'
import { findCustomer, useStore } from '@/lib/store'
import { Avatar, PayBadge, feedback } from '@/lib/ui'
import { MaskedPhone } from './OrderCard'

export default function Collection({ initialCode, onClose, onPack, setUndo }: { initialCode?: string; onClose: () => void; onPack: (id: string) => void; setUndo: (u: { label: string; undo: () => void } | null) => void }) {
  const { state, dispatch } = useStore()
  const [code, setCode] = useState(initialCode ?? '')
  const [bad, setBad] = useState(false)

  const order = code.length === 3 ? state.orders.find((o) => o.code === code && (o.status === 'ready' || o.status === 'cooking')) : undefined

  useEffect(() => {
    if (code.length === 3 && !order) {
      feedback('error')
      setBad(true)
      const t = window.setTimeout(() => { setBad(false); setCode('') }, 700)
      return () => window.clearTimeout(t)
    }
  }, [code, order])

  const finish = (kind: 'collect' | 'cash' | 'owes') => {
    if (!order) return
    const prev = order
    if (kind === 'cash') dispatch({ type: 'paidCash', id: order.id })
    else dispatch({ type: 'setStatus', id: order.id, status: 'collected' })
    feedback('ok')
    const c = findCustomer(state, order.customerId)
    setUndo({ label: `${firstName(c?.name ?? 'GH')} • ${order.code}`, undo: () => dispatch({ type: 'restore', order: prev }) })
    onClose()
  }

  if (order) {
    const customer = findCustomer(state, order.customerId)
    // The same figure the customer saw on their receipt.
    const due = balanceDue(order)
    return (
      <div className="absolute inset-0 z-20 flex flex-col bg-cream">
        <div className="flex items-center gap-3 px-4 pt-3">
          <button type="button" onClick={() => setCode('')} aria-label="Back to keypad" className="flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-card">
            <X size={32} strokeWidth={2.75} />
          </button>
          <Avatar customer={customer} size={60} />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[24px] font-bold leading-tight">{customer?.name ? firstName(customer.name) : 'GH'}</span>
            {customer && <MaskedPhone phone={customer.phone} />}
          </div>
          <span className="font-display text-[44px] font-extrabold leading-none tracking-tight tabular-nums">{order.code}</span>
        </div>

        <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-2">
          {order.fulfil === 'delivery' && (
            <div className="flex items-center gap-2 rounded-2xl bg-terra-soft px-3 py-2 text-terra-deep">
              <Bike size={24} strokeWidth={2.5} />
              <span className="flex-1 truncate text-[19px] font-bold">{order.address}</span>
              <span className="font-display text-[22px] font-extrabold tabular-nums">¢{order.deliveryFee}</span>
            </div>
          )}
          {order.packs.map((p, i) => (
            <div key={i} className="flex items-start gap-3 rounded-[20px] bg-white p-3 shadow-card">
              <span className="flex h-10 min-w-10 items-center justify-center rounded-full bg-ink font-display text-[20px] font-extrabold text-cream">{i + 1}</span>
              <PackChips pack={p} photo={48} big />
            </div>
          ))}
          <div className="flex items-center justify-between px-2">
            <span className="text-[20px] font-bold text-ink-2">Total</span>
            <span className="font-display text-[60px] font-extrabold leading-none tabular-nums">¢{orderTotal(order)}</span>
          </div>
          {order.status === 'cooking' && (
            <button type="button" onClick={() => onPack(order.id)} className="flex min-h-16 w-full items-center gap-3 rounded-[20px] bg-amber-soft px-4 text-ink">
              <Package size={28} className="text-amber" />
              <span className="text-[20px] font-bold">Not packed</span>
            </button>
          )}
        </div>

        <div className="px-4 pt-2 pb-5">
          {order.payState === 'paid' ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-center"><PayBadge state="paid" size={44} label /></div>
              <button type="button" onClick={() => finish('collect')} className="flex min-h-20 w-full items-center justify-center gap-3 rounded-[20px] bg-leaf text-white active:scale-[0.98]">
                {order.fulfil === 'delivery' ? <Bike size={36} strokeWidth={2.5} /> : <Hand size={36} strokeWidth={2.5} />}
                <span className="text-[24px] font-bold">{order.fulfil === 'delivery' ? 'Delivered' : 'Collected'}</span>
              </button>
            </div>
          ) : (
            <div className={`flex flex-col gap-3 rounded-[24px] p-4 ${order.payState === 'pending' ? 'bg-amber-soft' : 'bg-alarm-soft'}`}>
              <div className="flex items-center gap-3">
                <PayBadge state={order.payState} size={56} />
                <span className={`font-display text-[64px] font-extrabold leading-none tabular-nums ${order.payState === 'pending' ? 'text-ink' : 'text-alarm'}`}>¢{due}</span>
                {order.depositPaid && <span className="ml-auto text-right text-[15px] font-bold text-ink-2">−¢{order.deposit}<br />deposit</span>}
              </div>
              {order.payState === 'pending' && (
                <div className="flex items-center gap-2 text-ink-2"><Hourglass size={20} /><span className="text-[17px] font-bold">MoMo not green</span></div>
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => finish('cash')} className="flex min-h-18 flex-1 items-center justify-center gap-2 rounded-[18px] bg-leaf px-3 text-white active:scale-[0.98]">
                  <Banknote size={28} />
                  <span className="text-[18px] font-bold">Paid cash</span>
                </button>
                <button type="button" onClick={() => finish('owes')} className="flex min-h-18 flex-1 items-center justify-center gap-2 rounded-[18px] bg-white px-3 text-alarm ring-2 ring-inset ring-alarm active:scale-[0.98]">
                  <NotebookPen size={26} />
                  <span className="text-[18px] font-bold">Still owes</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-ink text-cream">
      <div className="flex items-center gap-3 px-4 pt-3">
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10">
          <X size={32} strokeWidth={2.75} />
        </button>
        <span className="text-[24px] font-bold">Pickup code</span>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <div className={`flex gap-3 ${bad ? 'animate-shake' : ''}`}>
          {[0, 1, 2].map((i) => (
            <span key={i} className={`flex h-[104px] w-[84px] items-center justify-center rounded-[20px] font-display text-[68px] font-extrabold ${bad ? 'bg-alarm text-white' : code[i] ? 'bg-cream text-ink' : 'bg-white/10'}`}>
              {code[i] ?? ''}
            </span>
          ))}
        </div>
      </div>
      <div className="px-4 pb-5">
        <Keypad dark onKey={(d) => setCode((c) => (c.length < 3 ? c + d : c))} onDelete={() => setCode((c) => c.slice(0, -1))} />
      </div>
    </div>
  )
}

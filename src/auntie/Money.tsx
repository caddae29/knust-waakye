import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Coins, EyeOff, LogOut, Package, Send, ShieldCheck, Tag, Trash2, UserRound } from 'lucide-react'
import { firstName, orderTotal } from '@/lib/data'
import { findCustomer, useStore } from '@/lib/store'
import { Avatar, SectionLabel, feedback } from '@/lib/ui'

const ACCEPTED = ['cooking', 'ready', 'collected']

export default function Money({ onLock, onItems }: { onLock: () => void; onItems: () => void }) {
  const { state, dispatch } = useStore()
  const [owedOpen, setOwedOpen] = useState(false)
  const [sent, setSent] = useState<Record<string, boolean>>({})

  const accepted = state.orders.filter((o) => ACCEPTED.includes(o.status))
  const sold = accepted.reduce((n, o) => n + o.packs.length, 0)
  const received = state.orders.filter((o) => o.payState === 'paid' && o.status !== 'noshow').reduce((n, o) => n + orderTotal(o), 0)
  const owing = accepted.filter((o) => o.payState !== 'paid')
  const owed = owing.reduce((n, o) => n + orderTotal(o), 0)
  const regulars = state.customers.filter((c) => c.daysSince >= 14 && c.daysSince < 60)

  const send = (key: string, customerId: string, kind: 'remind' | 'regular') => {
    feedback('ok')
    dispatch({ type: 'remind', customerId, kind })
    setSent((s) => ({ ...s, [key]: true }))
  }

  const row = 'flex min-h-16 items-center gap-3 px-4 py-3 text-[17px] font-bold'
  return (
    <div className="flex flex-col gap-4 px-4 pt-3 pb-8">
      <span className="font-display text-[30px] font-extrabold">Settings</span>

      <div className="flex items-center gap-4 rounded-[20px] bg-white p-5 shadow-card">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-cream-2"><Package size={28} /></span>
        <span className="text-[20px] font-bold">Packs sold</span>
        <span className="ml-auto font-display text-[56px] font-extrabold leading-none tabular-nums">{sold}</span>
      </div>

      <div className="flex items-center gap-4 rounded-[20px] bg-leaf p-5 text-white shadow-card">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/20"><Coins size={28} /></span>
        <span className="text-[20px] font-bold">Received</span>
        <span className="ml-auto font-display text-[56px] font-extrabold leading-none tabular-nums">¢{received}</span>
      </div>

      <div className="overflow-hidden rounded-[20px] bg-white shadow-card ring-2 ring-alarm/40">
        <button type="button" onClick={() => setOwedOpen((v) => !v)} aria-expanded={owedOpen} className="flex w-full items-center gap-4 p-5 text-left">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border-[3px] border-dashed border-alarm text-alarm"><Coins size={26} /></span>
          <span className="text-[20px] font-bold">Still owed</span>
          <span className="ml-auto font-display text-[56px] font-extrabold leading-none tabular-nums text-alarm">¢{owed}</span>
          <ChevronDown size={24} className={`text-ink-2 transition-transform ${owedOpen ? 'rotate-180' : ''}`} />
        </button>
        {owedOpen && (
          <div className="flex flex-col gap-2 border-t border-cream-2 p-3">
            {owing.length === 0 && <div className="py-3 text-center text-[18px] font-bold">Nobody</div>}
            {owing.map((o) => {
              const c = findCustomer(state, o.customerId)
              return (
                <div key={o.id} className="flex items-center gap-3 rounded-2xl bg-cream p-2 pl-3">
                  <Avatar customer={c} size={48} />
                  <span className="flex-1 text-[19px] font-bold">{c?.name ? firstName(c.name) : 'GH'}</span>
                  <span className="font-display text-[26px] font-extrabold text-alarm tabular-nums">¢{orderTotal(o)}</span>
                  <button type="button" disabled={sent[o.id]} onClick={() => send(o.id, o.customerId, 'remind')} aria-label="Send polite voice reminder" className="flex h-16 w-16 items-center justify-center rounded-2xl bg-terra text-white disabled:bg-leaf">
                    {sent[o.id] ? <Check size={28} strokeWidth={3} /> : <Send size={26} />}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <button type="button" onClick={onItems} className="flex min-h-20 items-center gap-4 rounded-[20px] bg-ink px-5 text-cream shadow-card active:scale-[0.99]">
        <Tag size={28} />
        <span className="text-[21px] font-bold">Items &amp; prices</span>
        <ChevronRight size={28} className="ml-auto" />
      </button>

      <div className="mt-3"><SectionLabel>Regulars • 2 weeks</SectionLabel></div>
      {regulars.map((c) => (
        <div key={c.id} className="flex items-center gap-3 rounded-[20px] bg-white p-3 shadow-card">
          <Avatar customer={c} size={56} />
          <div className="flex flex-1 flex-col">
            <span className="text-[20px] font-bold">{firstName(c.name)}</span>
            <span className="text-[15px] font-semibold text-ink-3"><span className="font-display text-[20px] font-extrabold text-ink-2">{c.daysSince}</span> days</span>
          </div>
          <button type="button" disabled={sent[c.id]} onClick={() => send(c.id, c.id, 'regular')} aria-label={`Send voice note to ${firstName(c.name)}`} className="flex min-h-16 min-w-16 items-center justify-center rounded-2xl bg-terra px-4 text-white disabled:bg-leaf">
            {sent[c.id] ? <Check size={26} strokeWidth={3} /> : <Send size={24} />}
          </button>
        </div>
      ))}

      <div className="mt-3"><SectionLabel>Privacy</SectionLabel></div>
      <div className="divide-y divide-cream-2 overflow-hidden rounded-[20px] bg-white shadow-card">
        <div className={row}>
          <UserRound size={24} className="text-leaf" /> Your account
          <button type="button" onClick={onLock} className="ml-auto flex min-h-14 items-center gap-2 rounded-2xl bg-ink px-4 text-cream"><LogOut size={20} />Sign out</button>
        </div>
        <div className={row}><EyeOff size={24} className="text-leaf" /> Numbers hidden</div>
        <div className={row}><Trash2 size={24} className="text-leaf" /> Delete after 7 days</div>
        <div className={row}><ShieldCheck size={24} className="text-leaf" /> No PIN, no cards</div>
        <div className={row}>
          <Coins size={24} className="shrink-0 text-terra" />
          <span className="flex flex-col leading-snug">
            <span>Pay when you collect</span>
            <span className="text-[14px] font-semibold text-ink-2">
              Opens after {state.settings.unlockAfter} paid orders. Deposit ¢{state.settings.depositSmall} up to ¢{state.settings.depositThreshold} of food, ¢{state.settings.depositLarge} above.
            </span>
          </span>
        </div>
      </div>
    </div>
  )
}

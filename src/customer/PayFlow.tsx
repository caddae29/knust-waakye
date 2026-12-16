import { useEffect, useState } from 'react'
import { AlertTriangle, Lock, ShieldCheck, Smartphone, Wallet, HandCoins } from 'lucide-react'
import { cedi, depositFor, type Customer, type Fulfil, type Network } from '@/lib/data'
import Keypad from '@/lib/Keypad'
import { payLaterAllowed, useStore } from '@/lib/store'
import { BigButton, feedback } from '@/lib/ui'
import { Dots, GhanaFlag, TopBar } from './shared'

/** Why "pay when I collect" is still locked: progress towards the unlock, or Auntie's lock. */
function LockedNote({ customer }: { customer: Customer }) {
  const { state } = useStore()
  if (customer.override === 'lock') return <span className="text-[15px] font-semibold">Ask Auntie to unlock</span>
  const need = state.settings.unlockAfter
  const more = Math.max(0, need - customer.momoCount)
  return (
    <span className="flex items-center gap-3 text-[15px] font-semibold">
      <Dots filled={Math.min(customer.momoCount, need)} total={need} /> {more} more paid order{more === 1 ? '' : 's'}
    </span>
  )
}

export function HowToPay({ amount, food, fulfil, customer, onMomo, onCollect, onBack }: {
  /** Total including delivery. */
  amount: number
  /** Food only: decides the deposit. */
  food: number
  fulfil: Fulfil
  customer: Customer
  onMomo: () => void
  onCollect: () => void
  onBack: () => void
}) {
  const { state } = useStore()
  const allowed = payLaterAllowed(customer, state.settings)
  const deposit = depositFor(food, state.settings)
  const [confirming, setConfirming] = useState(false)
  const delivery = fulfil === 'delivery'
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={confirming ? () => setConfirming(false) : onBack} title="How to pay" />
      <div className="flex flex-1 flex-col items-center justify-center px-5">
        <span className="text-[16px] font-semibold text-ink-3">Total</span>
        <span className="font-display text-[88px] font-extrabold leading-none tabular-nums">{cedi(amount)}</span>
      </div>
      {confirming ? (
        <div className="animate-slide-up flex flex-col gap-3 px-5 pb-5">
          <div className="rounded-[20px] bg-terra-soft p-5">
            <p className="font-display text-[24px] font-bold leading-snug text-terra-deep">Pay {cedi(deposit)} deposit now by MoMo.</p>
            <p className="mt-2 text-[17px] font-semibold text-ink-2">Pay the other {cedi(Math.max(0, amount - deposit))} in cash {delivery ? 'when your food arrives' : 'when you collect'}. Auntie gets your order after the deposit.</p>
          </div>
          <BigButton tone="terra" className="w-full text-[20px]" onClick={onCollect}>Pay {cedi(deposit)} deposit</BigButton>
        </div>
      ) : (
        <div className="flex flex-col gap-3 px-5 pb-5">
          <BigButton tone="green" className="min-h-20 w-full text-[20px]" onClick={onMomo}>
            <Smartphone size={28} /> PAY NOW WITH MoMo
          </BigButton>
          <button
            type="button"
            disabled={!allowed}
            onClick={() => { feedback('tap'); setConfirming(true) }}
            className="flex min-h-20 w-full flex-col items-center justify-center gap-1.5 rounded-[20px] bg-white px-5 py-3 font-bold text-ink ring-2 ring-inset ring-ink/15 disabled:bg-cream-2 disabled:text-ink-3 disabled:ring-0"
          >
            <span className="flex items-center gap-3 text-[20px]">{allowed ? <HandCoins size={26} /> : <Lock size={24} />} {delivery ? 'PAY ON DELIVERY' : 'PAY WHEN I COLLECT'}</span>
            {allowed ? <span className="text-[15px] font-semibold text-ink-2">{cedi(deposit)} deposit now</span> : <LockedNote customer={customer} />}
          </button>
        </div>
      )}
    </div>
  )
}

const NETWORKS: { id: Network; name: string; sub: string; className: string }[] = [
  { id: 'mtn', name: 'MTN', sub: 'MoMo', className: 'bg-[#ffcb05] text-[#1a1a1a]' },
  { id: 'telecel', name: 'Telecel', sub: 'Cash', className: 'bg-[#e30613] text-white' },
  { id: 'airteltigo', name: 'AirtelTigo', sub: 'Money', className: 'bg-[#0b4ea2] text-white' },
]

export const networkName = (n: Network) => NETWORKS.find((x) => x.id === n) ?? NETWORKS[0]

export function ChooseNetwork({ onPick, onBack }: { onPick: (n: Network) => void; onBack: () => void }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={onBack} title="Your network" />
      <div className="mt-auto flex flex-col gap-3 px-5 pb-6">
        {NETWORKS.map((n) => (
          <button key={n.id} type="button" onClick={() => { feedback('tap'); onPick(n.id) }} className={`flex min-h-[96px] items-center gap-4 rounded-[20px] px-6 shadow-card active:scale-[0.98] ${n.className}`}>
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/10"><Wallet size={28} /></span>
            <span className="font-display text-[30px] font-extrabold">{n.name}</span>
            <span className="text-[22px] font-semibold opacity-85">{n.sub}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function EnterNumber({ amount, phone, network, onSend, onBack }: { amount: number; phone: string; network: Network; onSend: () => void; onBack: () => void }) {
  const [digits, setDigits] = useState(phone.replace(/\D/g, '').slice(-9))
  const n = networkName(network)
  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={onBack} title={<span className={`rounded-full px-3 py-1 text-[15px] ${n.className}`}>{n.name} {n.sub}</span>} />
      <div className="flex flex-col items-center px-5 pt-2">
        <span className="font-display text-[72px] font-extrabold leading-none tabular-nums">{cedi(amount)}</span>
        <div className="mt-5 flex min-h-[72px] w-full items-center gap-3 rounded-[20px] bg-white px-4 shadow-card">
          <GhanaFlag size={24} />
          <span className="text-[22px] font-bold text-ink-2">+233</span>
          <span className="font-display text-[28px] font-bold tabular-nums">{[digits.slice(0, 2), digits.slice(2, 5), digits.slice(5)].filter(Boolean).join(' ')}</span>
        </div>
      </div>
      <div className="mt-auto flex flex-col gap-3 px-5 pb-5">
        <Keypad onKey={(d) => setDigits((v) => (v.length < 9 ? v + d : v))} onDelete={() => setDigits((v) => v.slice(0, -1))} />
        <BigButton tone="green" className="w-full text-[20px]" disabled={digits.length !== 9} onClick={onSend}>SEND PROMPT</BigButton>
      </div>
    </div>
  )
}

const makeRef = (network: Network) => `${network.slice(0, 3).toUpperCase()}.${String(Date.now()).slice(-9, -4)}.${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`

/** The simulated MoMo prompt. It records nothing itself: the caller decides what a success or failure means. */
export function Waiting({ amount, label, network, onResult, onCancel }: { amount: number; label?: string; network: Network; onResult: (ok: boolean, ref?: string) => void; onCancel: () => void }) {
  const { state } = useStore()
  const [left, setLeft] = useState(60)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    setLeft(60)
    const tick = window.setInterval(() => setLeft((n) => n - 1), 1000)
    // Demo: the network replies after ~5s with the outcome chosen in the demo panel.
    const resolve = window.setTimeout(() => {
      const ok = state.nextMomo === 'success'
      onResult(ok, ok ? makeRef(network) : undefined)
    }, 5000)
    return () => { window.clearInterval(tick); window.clearTimeout(resolve) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  useEffect(() => {
    if (left <= 0) onResult(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left])

  const r = 92
  const c = 2 * Math.PI * r
  return (
    <div className="flex h-full flex-col overflow-y-auto items-center bg-[#f6efe2] px-6 pt-14 pb-6 text-center">
      <div className="relative flex h-[220px] w-[220px] items-center justify-center">
        <span className="absolute inset-4 animate-pulse-ring rounded-full bg-leaf/30" />
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 220 220" aria-hidden>
          <circle cx="110" cy="110" r={r} fill="none" stroke="#e5d8c1" strokeWidth="10" />
          <circle cx="110" cy="110" r={r} fill="none" stroke="#17603a" strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - left / 60)} style={{ transition: 'stroke-dashoffset 1s linear' }} />
        </svg>
        <div className="relative flex flex-col items-center">
          <Smartphone size={44} className="text-leaf" />
          <span className="font-display text-[44px] font-extrabold tabular-nums">{left}</span>
        </div>
      </div>
      <h2 className="mt-8 font-display text-[32px] font-extrabold leading-tight">Check your phone. Enter your MoMo PIN.</h2>
      <p className="mt-2 font-display text-[22px] font-bold tabular-nums">{cedi(amount)}{label ? ` ${label}` : ''}</p>
      <p className="mt-3 flex items-center gap-2 text-[16px] font-semibold text-ink-2"><ShieldCheck size={20} className="text-leaf" /> Waakye Orders never sees your PIN.</p>
      <div className="mt-auto flex w-full flex-col gap-1">
        <button type="button" onClick={() => setAttempt((a) => a + 1)} className="min-h-14 text-[18px] font-bold text-leaf">No prompt? Send again</button>
        <button type="button" onClick={onCancel} className="min-h-14 text-[18px] font-bold text-ink-2">Cancel</button>
      </div>
    </div>
  )
}

/**
 * A MoMo prompt that did not go through.
 * kind 'full': paying the whole order. Pay-when-you-collect is offered only if it is unlocked, and it still needs a deposit.
 * kind 'deposit': the deposit failed, so the order was not sent (or, for an order Auntie already has, is not confirmed).
 */
export function PaymentFailed({ kind, fulfil, customer, orderSent, food, onRetry, onCollect, onMomoFull, onBack }: {
  kind: 'full' | 'deposit'
  fulfil: Fulfil
  customer: Customer
  orderSent: boolean
  food: number
  onRetry: () => void
  onCollect: () => void
  onMomoFull: () => void
  onBack: () => void
}) {
  const { state } = useStore()
  const allowed = payLaterAllowed(customer, state.settings)
  const deposit = depositFor(food, state.settings)
  const later = fulfil === 'delivery' ? 'Pay on delivery' : 'Pay when I collect'
  return (
    <div className="flex h-full flex-col overflow-y-auto items-center bg-amber-soft px-6 pt-14 pb-6 text-center">
      <span className="flex h-24 w-24 items-center justify-center rounded-full bg-amber text-ink"><AlertTriangle size={50} strokeWidth={2.5} /></span>
      <h2 className="mt-6 font-display text-[34px] font-extrabold leading-tight">{kind === 'deposit' ? 'Deposit did not go through' : 'Payment did not go through'}</h2>
      <p className="mt-2 text-[17px] font-semibold text-ink-2">
        {kind === 'deposit' ? (orderSent ? 'Your order is not confirmed yet. ' : 'No order was sent to Auntie. ') : ''}No money was taken.
      </p>
      <div className="mt-auto flex w-full flex-col gap-3">
        <BigButton tone="ink" className="w-full text-[20px]" onClick={onRetry}>Try again</BigButton>
        {kind === 'deposit' ? (
          <button type="button" onClick={() => { feedback('tap'); onMomoFull() }} className="flex min-h-16 w-full items-center justify-center gap-2 rounded-[20px] bg-white px-4 text-[18px] font-bold ring-2 ring-inset ring-ink/15 active:scale-[0.98]">
            <Smartphone size={22} /> Pay the full amount with MoMo
          </button>
        ) : (
          <button type="button" disabled={!allowed} onClick={() => { feedback('tap'); onCollect() }} className="flex min-h-16 w-full flex-col items-center justify-center gap-1 rounded-[20px] bg-white px-4 py-2 text-[18px] font-bold ring-2 ring-inset ring-ink/15 active:scale-[0.98] disabled:bg-white/50 disabled:text-ink-3 disabled:ring-0">
            <span className="flex items-center gap-2">{allowed ? <HandCoins size={22} /> : <Lock size={18} />} {later}</span>
            {allowed ? <span className="text-[14px] font-semibold text-ink-2">{cedi(deposit)} deposit now</span> : <LockedNote customer={customer} />}
          </button>
        )}
        <button type="button" onClick={onBack} className="min-h-12 text-[17px] font-bold text-ink-2 underline underline-offset-4">
          {orderSent ? 'Back to home' : 'Back'}
        </button>
      </div>
    </div>
  )
}

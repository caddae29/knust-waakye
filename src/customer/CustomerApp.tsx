import { useCallback, useEffect, useRef, useState } from 'react'
import { KeyRound, LogOut, MessageCircle, X } from 'lucide-react'
import { authProblem } from '@/lib/authErrors'
import { APP_VOICE_SCRIPTS, depositFor, foodTotal, makeOrderId, mask, orderTotal, type Network } from '@/lib/data'
import type { DepositProof } from '@/lib/remote'
import { activeCodes, findCustomer, useStore } from '@/lib/store'
import { customerDb, signOutFully } from '@/lib/supabase'
import { Avatar, BigButton, feedback } from '@/lib/ui'
import OrderScreen, { type Draft } from './OrderScreen'
import { ChooseNetwork, EnterNumber, HowToPay, PaymentFailed, Waiting } from './PayFlow'
import Receipt from './Receipt'
import SignIn from './SignIn'
import Status, { Track } from './Status'
import VoiceReview, { OrderSent, type Take } from './VoiceReview'
import { Dots } from './shared'

/** Lets a signed-in customer change their password. */
/**
 * Change password: the one place that asks for email confirmation. A code is emailed first,
 * and the new password is only saved with that code, so a phone left signed in is not enough.
 */
function SetPassword() {
  const [step, setStep] = useState<'closed' | 'form' | 'code'>('closed')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [resendIn, setResendIn] = useState(0)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const mismatch = repeat.length > 0 && repeat !== password && (repeat.length >= password.length || !password.startsWith(repeat))
  const canSend = password.length >= 6 && password === repeat && !busy

  useEffect(() => {
    if (resendIn <= 0) return
    const t = window.setTimeout(() => setResendIn((n) => n - 1), 1000)
    return () => window.clearTimeout(t)
  }, [resendIn])

  const close = () => { setStep('closed'); setPassword(''); setRepeat(''); setCode(''); setNote(null) }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setNote(null)
    try { await fn() } catch (e) { feedback('error'); setNote({ ok: false, text: authProblem(e).message }) } finally { setBusy(false) }
  }

  // Step 1: email a code to the account's own address.
  const sendCode = () => run(async () => {
    const { error } = await customerDb.auth.reauthenticate()
    if (error) throw error
    setCode('')
    setResendIn(60)
    setStep('code')
  })

  // Step 2: save the new password together with the code.
  const save = () => run(async () => {
    const { error } = await customerDb.auth.updateUser({ password, nonce: code.trim() })
    if (error) { setCode(''); throw error }
    feedback('ok')
    close()
    setNote({ ok: true, text: 'Password changed. Use your new password next time you sign in.' })
  })

  if (step === 'closed') {
    return (
      <div className="mt-3">
        <button type="button" onClick={() => { setStep('form'); setNote(null) }} className="flex min-h-14 w-full items-center gap-3 rounded-[20px] bg-white px-4 text-[16px] font-semibold">
          <KeyRound size={22} /> Change password
        </button>
        {note && <p role="status" className={`mt-2 px-1 text-[14px] font-semibold ${note.ok ? 'text-leaf' : 'text-alarm'}`}>{note.text}</p>}
      </div>
    )
  }

  if (step === 'code') {
    return (
      <form className="mt-3 flex flex-col gap-2 rounded-[20px] bg-white p-3" onSubmit={(e) => { e.preventDefault(); if (code.trim().length >= 6 && !busy) save() }}>
        <p className="px-1 text-[15px] font-semibold text-ink-2">We emailed you a code to confirm it is really you. Check your inbox and spam folder.</p>
        <label htmlFor="password-code" className="px-1 text-[15px] font-bold text-ink-2">Code from the email</label>
        <input id="password-code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} onChange={(e) => setCode(e.target.value.replace(/D/g, ''))} className="min-h-14 rounded-[16px] bg-cream px-4 text-center font-display text-[24px] font-extrabold tracking-[0.25em] tabular-nums outline-none ring-2 ring-terra" />
        {resendIn > 0 ? (
          <span className="px-1 text-[14px] font-semibold text-ink-3">Send again in {resendIn}s</span>
        ) : (
          <button type="button" onClick={sendCode} disabled={busy} className="min-h-10 self-start px-1 text-[15px] font-bold text-terra underline underline-offset-4">Send the code again</button>
        )}
        {note && <p role="alert" className="px-1 text-[14px] font-semibold text-alarm">{note.text}</p>}
        <div className="grid grid-cols-2 gap-2">
          <BigButton tone="light" onClick={close}>Cancel</BigButton>
          <BigButton tone="terra" type="submit" disabled={code.trim().length < 6 || busy}>{busy ? 'Saving…' : 'Save'}</BigButton>
        </div>
      </form>
    )
  }

  return (
    <form className="mt-3 flex flex-col gap-2 rounded-[20px] bg-white p-3" onSubmit={(e) => { e.preventDefault(); if (canSend) sendCode() }}>
      <label htmlFor="new-password" className="px-1 text-[15px] font-bold text-ink-2">New password (at least 6 characters)</label>
      <input id="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-14 rounded-[16px] bg-cream px-4 text-[18px] font-bold outline-none ring-2 ring-terra" />
      <label htmlFor="repeat-password" className="px-1 text-[15px] font-bold text-ink-2">Confirm new password</label>
      <input id="repeat-password" type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} aria-invalid={mismatch || undefined} aria-describedby={mismatch ? 'repeat-password-error' : undefined} className={`min-h-14 rounded-[16px] bg-cream px-4 text-[18px] font-bold outline-none ring-2 ${mismatch ? 'ring-alarm' : 'ring-terra'}`} />
      {mismatch && <p id="repeat-password-error" className="px-1 text-[14px] font-bold text-alarm">Passwords don't match.</p>}
      {note && <p role="alert" className="px-1 text-[14px] font-semibold text-alarm">{note.text}</p>}
      <div className="grid grid-cols-2 gap-2">
        <BigButton tone="light" onClick={close}>Cancel</BigButton>
        <BigButton tone="terra" type="submit" disabled={!canSend}>{busy ? 'Sending code…' : 'Next'}</BigButton>
      </div>
    </form>
  )
}

type Screen = 'order' | 'review' | 'sent' | 'pay' | 'network' | 'number' | 'waiting' | 'failed' | 'receipt' | 'status' | 'track'

export default function CustomerApp({ onSeller }: { onSeller?: () => void } = {}) {
  const { state, dispatch } = useStore()
  const [customerId, setCustomerId] = useState<string | null>(null)
  const [screen, setScreen] = useState<Screen>('order')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [orderId, setOrderId] = useState<string | null>(null)
  const [payFor, setPayFor] = useState<'full' | 'deposit'>('full')
  const [network, setNetwork] = useState<Network>('mtn')
  const [sheet, setSheet] = useState(false)
  const [confirmOut, setConfirmOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [outFailed, setOutFailed] = useState(false)
  // Back to the sign-in page only once the sign-out has finished, or it would let them straight back in.
  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    setOutFailed(false)
    const ok = await signOutFully()
    setSigningOut(false)
    if (!ok) { feedback('error'); setOutFailed(true); return }
    setConfirmOut(false); setSheet(false); setCustomerId(null); setOrderId(null); setDraft(null)
  }
  const closeOut = () => { if (!signingOut) { setConfirmOut(false); setOutFailed(false) } }
  const [receiptFresh, setReceiptFresh] = useState(false)
  const goReceipt = (fresh: boolean) => { setReceiptFresh(fresh); setScreen('receipt') }
  const [banner, setBanner] = useState<{ title: string; body: string; key: number } | null>(null)
  const seen = useRef(state.messages.length)
  const receiptsSent = useRef(new Set<string>())
  const voiceCount = useRef(0)
  const [take, setTake] = useState<(Take & { script: number }) | null>(null)

  const notify = useCallback((title: string, body: string) => {
    feedback('tap')
    setBanner({ title, body, key: Date.now() })
  }, [])
  useEffect(() => {
    if (!banner) return
    const t = window.setTimeout(() => setBanner(null), 5000)
    return () => window.clearTimeout(t)
  }, [banner])

  // WhatsApp messages from Auntie arrive as banners; confirmations and READY open the status screen.
  useEffect(() => {
    const fresh = state.messages.slice(seen.current)
    seen.current = state.messages.length
    const mine = fresh.filter((m) => m.customerId === customerId)
    if (mine.length === 0) return
    const last = mine[mine.length - 1]
    notify('WhatsApp • Auntie', last.text)
    if ((last.kind === 'ready' || last.kind === 'confirm') && ['order', 'status', 'track'].includes(screen)) {
      const target = [...state.orders].reverse().find((o) => o.customerId === customerId && (last.kind === 'ready' ? o.status === 'ready' : o.status === 'cooking'))
      if (target) { if (last.kind === 'ready') feedback('ready'); setOrderId(target.id); setScreen('status') }
    }
  }, [state.messages, state.orders, customerId, notify, screen])

  const customer = customerId ? findCustomer(state, customerId) : undefined
  const order = orderId ? state.orders.find((o) => o.id === orderId) : undefined

  // The same receipt goes to WhatsApp automatically the first time it is shown.
  useEffect(() => {
    if (screen === 'receipt' && order && !receiptsSent.current.has(order.id)) {
      receiptsSent.current.add(order.id)
      dispatch({ type: 'sendReceipt', id: order.id })
    }
  }, [screen, order, dispatch])

  const activeOrder = customer ? [...state.orders].reverse().find((o) => o.customerId === customer.id && ['new', 'cooking', 'ready'].includes(o.status)) : undefined

  const bannerEl = banner && (
    <div key={banner.key} className="animate-slide-up absolute inset-x-3 top-2 z-40 flex items-start gap-3 rounded-[20px] bg-white/95 p-3 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.35)] backdrop-blur">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#25d366] text-white"><MessageCircle size={22} fill="currentColor" strokeWidth={0} /></span>
      <div className="flex min-w-0 flex-col">
        <span className="text-[13px] font-bold text-ink-2">{banner.title}</span>
        <span className="line-clamp-3 text-[15px] font-semibold leading-snug">{banner.body}</span>
      </div>
    </div>
  )

  if (!customer) {
    return (
      <div className="relative h-full bg-cream">
        {bannerEl}
        <SignIn onSeller={onSeller} onDone={(id) => { setCustomerId(id); setScreen('order') }} />
      </div>
    )
  }

  const packsInPlay = draft?.packs ?? order?.packs ?? []
  const amount = draft ? orderTotal(draft) : order ? orderTotal(order) : 0
  const food = foodTotal({ packs: packsInPlay })
  const fulfil = draft?.fulfil ?? order?.fulfil ?? 'pickup'
  const deposit = depositFor(food, state.settings)
  const chargeAmount = payFor === 'deposit' ? deposit : amount

  /**
   * Tap or usual route: the order is created once the customer chooses how to pay.
   * Pay-when-you-collect orders are only created after the deposit succeeds, carrying its proof.
   */
  const place = (method: 'momo' | 'collect', proof?: DepositProof) => {
    if (!draft) return
    const { id, code } = makeOrderId(customer.name, activeCodes(state))
    dispatch({ type: 'placeOrder', customerId: customer.id, packs: draft.packs, pickup: draft.pickup, fulfil: draft.fulfil, address: draft.address, method, id, code, deposit: proof ? deposit : 0, depositProof: proof })
    setOrderId(id)
    setDraft(null)
    return id
  }

  const content = (() => {
    switch (screen) {
      case 'order':
        return (
          <OrderScreen
            customer={customer}
            activeOrder={activeOrder}
            onDraft={(d) => { setDraft(d); setOrderId(null); setPayFor('full'); setScreen('pay') }}
            onVoice={(secs, url) => {
              const script = voiceCount.current++ % APP_VOICE_SCRIPTS.length
              setTake({ secs, url, transcript: APP_VOICE_SCRIPTS[script].transcript, packs: APP_VOICE_SCRIPTS[script].packs, script })
              setScreen('review')
            }}
            onTrack={() => setScreen('track')}
            onAccount={() => setSheet(true)}
            onStatus={() => { if (activeOrder) { setOrderId(activeOrder.id); setScreen('status') } }}
          />
        )
      case 'review':
        return take ? (
          <VoiceReview
            take={take}
            customer={customer}
            onCancel={() => { if (take.url) URL.revokeObjectURL(take.url); setTake(null); setScreen('order') }}
            onRerecord={(secs, url) => {
              if (take.url) URL.revokeObjectURL(take.url)
              const script = voiceCount.current++ % APP_VOICE_SCRIPTS.length
              setTake({ secs, url, transcript: APP_VOICE_SCRIPTS[script].transcript, packs: APP_VOICE_SCRIPTS[script].packs, script })
            }}
            onSend={(choice) => {
              const { id, code } = makeOrderId(customer.name, activeCodes(state))
              dispatch({
                type: 'voiceOrder', customerId: customer.id, script: APP_VOICE_SCRIPTS[take.script], voiceSecs: take.secs, audioUrl: take.url ?? undefined,
                id, code, pickup: choice.time, fulfil: choice.fulfil, address: choice.fulfil === 'delivery' ? choice.address.trim() : undefined,
              })
              feedback('ok')
              setTake(null)
              setDraft(null)
              setOrderId(id)
              setScreen('sent')
            }}
          />
        ) : null
      case 'sent':
        return order ? <OrderSent order={order} onDone={() => setScreen('status')} /> : null
      case 'pay':
        return (
          <HowToPay
            amount={amount}
            food={food}
            fulfil={fulfil}
            customer={customer}
            onBack={() => setScreen(draft ? 'order' : 'status')}
            onMomo={() => { setPayFor('full'); setScreen('network') }}
            onCollect={() => { setPayFor('deposit'); setScreen('network') }}
          />
        )
      case 'network':
        return <ChooseNetwork onBack={() => setScreen(!draft && order?.payChosen ? 'failed' : 'pay')} onPick={(n) => { setNetwork(n); setScreen('number') }} />
      case 'number':
        return (
          <EnterNumber
            amount={chargeAmount}
            phone={customer.phone}
            network={network}
            onBack={() => setScreen('network')}
            onSend={() => {
              feedback('tap')
              setScreen('waiting')
              // A deposit sends nothing to Auntie until it succeeds.
              if (payFor === 'deposit') return
              let id = order?.id
              if (draft) id = place('momo')
              else if (order && (!order.payChosen || order.method !== 'momo')) dispatch({ type: 'choosePay', id: order.id, method: 'momo', deposit: 0 })
              if (id) dispatch({ type: 'paymentPending', id })
            }}
          />
        )
      case 'waiting':
        return (
          <Waiting
            amount={chargeAmount}
            label={payFor === 'deposit' ? 'deposit' : undefined}
            network={network}
            onResult={(ok, ref) => {
              feedback(ok ? 'ready' : 'error')
              if (payFor === 'deposit') {
                if (!ok || !ref) { setScreen('failed'); return }
                const proof: DepositProof = { network, reference: ref }
                if (draft) place('collect', proof)
                else if (order) dispatch({ type: 'choosePay', id: order.id, method: 'collect', deposit, depositProof: proof })
                goReceipt(true)
                return
              }
              if (order) dispatch({ type: 'paymentResult', id: order.id, ok, network, ref })
              if (ok) goReceipt(true)
              else setScreen('failed')
            }}
            onCancel={() => {
              if (payFor === 'full' && order) dispatch({ type: 'paymentResult', id: order.id, ok: false, network })
              feedback('error')
              setScreen('failed')
            }}
          />
        )
      case 'failed':
        return (
          <PaymentFailed
            kind={payFor}
            fulfil={fulfil}
            customer={customer}
            orderSent={!draft && !!order}
            food={food}
            onRetry={() => setScreen('number')}
            onCollect={() => { setPayFor('deposit'); setScreen('network') }}
            onMomoFull={() => { setPayFor('full'); setScreen('network') }}
            onBack={() => setScreen(draft ? 'pay' : 'order')}
          />
        )
      case 'receipt':
        return order ? <Receipt order={order} fresh={receiptFresh} onDone={() => setScreen('status')} /> : null
      case 'status':
        return order ? (
          <Status
            order={order}
            customer={customer}
            onHome={() => setScreen('order')}
            onAgain={() => setScreen('order')}
            onPay={() => { setDraft(null); setPayFor('full'); setScreen('pay') }}
            onReceipt={() => goReceipt(false)}
          />
        ) : null
      case 'track':
        return <Track customer={customer} onBack={() => setScreen('order')} onFound={(id) => { setOrderId(id); setScreen('status') }} />
    }
  })()

  return (
    <div className="relative h-full bg-cream">
      {bannerEl}
      {content}
      {sheet && (
        <div className="absolute inset-0 z-30 flex flex-col justify-end bg-ink/40" onClick={() => setSheet(false)}>
          <div className="animate-slide-up rounded-t-[28px] bg-cream p-5 pb-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-4">
              <Avatar customer={customer} size={64} />
              <div className="flex flex-1 flex-col">
                <span className="text-[22px] font-bold">{customer.name || 'No name'}</span>
                <span className="text-[16px] font-semibold text-ink-3 tabular-nums">{mask(customer.phone)}</span>
              </div>
              <button type="button" onClick={() => setSheet(false)} aria-label="Close" className="flex h-14 w-14 items-center justify-center rounded-full bg-white"><X size={26} /></button>
            </div>
            <div className="mt-5 flex items-center justify-between rounded-[20px] bg-white p-4">
              <span className="text-[16px] font-semibold">Paid orders</span>
              <Dots filled={Math.min(customer.momoCount, state.settings.unlockAfter)} total={state.settings.unlockAfter} />
            </div>
            <SetPassword />
            <BigButton tone="light" className="mt-3 w-full" onClick={() => setConfirmOut(true)}>
              <LogOut size={22} /> Sign out
            </BigButton>
          </div>
        </div>
      )}
      {confirmOut && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-ink/50 p-6" onClick={closeOut}>
          <div role="dialog" aria-modal="true" aria-labelledby="sign-out-title" className="animate-slide-up w-full rounded-[24px] bg-cream p-5" onClick={(e) => e.stopPropagation()}>
            <h2 id="sign-out-title" className="text-[22px] font-bold">Sign out?</h2>
            <p className="mt-1 text-[16px] text-ink-3">You will need your email and password to sign back in.</p>
            {outFailed && <p role="alert" className="mt-3 text-[15px] font-semibold text-alarm">Could not sign out. Check your internet and try again.</p>}
            <div className="mt-5 flex gap-3">
              <BigButton tone="light" className="flex-1" onClick={closeOut} disabled={signingOut}>
                Cancel
              </BigButton>
              <BigButton className="flex-1" onClick={signOut} disabled={signingOut}>
                <LogOut size={22} /> {signingOut ? 'Signing out…' : 'Sign out'}
              </BigButton>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

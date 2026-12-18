import { useCallback, useEffect, useState } from 'react'
import { Ban, Grid3x3, ListChecks, LogIn, Mic, Settings, Sunrise } from 'lucide-react'
import { ITEMS, fmtTime } from '@/lib/data'
import { authProblem } from '@/lib/authErrors'
import { isSeller } from '@/lib/remote'
import { useStore } from '@/lib/store'
import { auntieDb, signOutFully } from '@/lib/supabase'
import { BigButton, UndoChip, feedback } from '@/lib/ui'
import Collection from './Collection'
import Finished from './Finished'
import Items from './Items'
import Money from './Money'
import NewOrders from './NewOrders'
import Packing from './Packing'
import Queue from './Queue'

type Tab = 'orders' | 'mic' | 'finished' | 'money'
type Undo = { label: string; undo: () => void; key: number }

/** Auntie signs in with her Supabase email and password; only seller accounts get in. */
function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const admit = async (userId: string) => {
    if (await isSeller(userId)) { feedback('ok'); onUnlock(); return }
    await auntieDb.auth.signOut()
    throw new Error('This account is not set up as a seller.')
  }

  // Stay signed in on this phone between visits.
  useEffect(() => {
    auntieDb.auth.getSession().then(async ({ data }) => {
      try { if (data.session) await admit(data.session.user.id) } catch (e) { setError(authProblem(e).message) }
      setChecking(false)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const signIn = async () => {
    setBusy(true)
    setError('')
    try {
      const { data, error } = await auntieDb.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw error
      await admit(data.user.id)
    } catch (e) {
      feedback('error')
      setError(authProblem(e).message)
    } finally {
      setBusy(false)
    }
  }

  const field = 'min-h-16 rounded-[20px] bg-white px-5 text-[20px] font-bold text-ink outline-none placeholder:text-ink-3'
  return (
    <form className="flex h-full flex-col overflow-y-auto bg-terra px-6 pt-14 pb-6 text-white" onSubmit={(e) => { e.preventDefault(); if (!busy) signIn() }}>
      <div className="flex flex-col items-center gap-2">
        <span className="flex h-20 w-20 items-center justify-center rounded-[26px] bg-cream font-display text-[44px] font-extrabold text-terra">A</span>
        <span className="font-display text-[28px] font-extrabold">Waakye Orders</span>
      </div>
      {checking ? (
        <p className="mt-10 text-center text-[18px] font-semibold">Loading…</p>
      ) : (
        <>
          <div className="mt-10 flex flex-col gap-3">
            <input type="email" autoComplete="username" aria-label="Email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
            <input type="password" autoComplete="current-password" aria-label="Password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
          </div>
          {error && <p role="alert" className="mt-3 rounded-[16px] bg-ink/25 px-4 py-3 text-[15px] font-semibold">{error}</p>}
          <button type="submit" disabled={busy || !email.trim() || !password} className="mt-auto flex min-h-16 items-center justify-center gap-3 rounded-[20px] bg-cream text-[20px] font-bold text-terra active:scale-[0.98] disabled:opacity-60">
            <LogIn size={24} /> {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </>
      )}
    </form>
  )
}

/** Shown after her start time: which finished items came back on for today. Stays until she taps OK. */
function ReopenedBanner() {
  const { state, dispatch } = useStore()
  const names = state.reopened.map((i) => ITEMS[i].name)
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  return (
    <div role="status" className="m-3 mb-0 flex items-start gap-3 rounded-[20px] bg-leaf-soft p-4 text-leaf-deep shadow-card">
      <Sunrise size={26} className="mt-0.5 shrink-0" aria-hidden />
      <div className="flex-1">
        <p className="text-[17px] font-extrabold">Back on for today</p>
        <p className="mt-0.5 text-[16px] font-semibold">
          {list} {names.length > 1 ? 'were' : 'was'} finished yesterday and {names.length > 1 ? 'are' : 'is'} back on since {fmtTime(state.resetAt)}. If any is still finished, mark it on the Finished tab.
        </p>
      </div>
      <button type="button" onClick={() => dispatch({ type: 'acceptReopened' })} className="min-h-12 shrink-0 rounded-full bg-leaf px-5 text-[16px] font-bold text-white">OK</button>
    </div>
  )
}

/** signedIn + onSignOut: the real app has already signed her in on the shared sign-in page. */
export default function AuntieApp({ signedIn = false, onSignOut }: { signedIn?: boolean; onSignOut?: () => Promise<boolean> } = {}) {
  const { state, dispatch } = useStore()
  const [locked, setLocked] = useState(!signedIn)
  const [confirmOut, setConfirmOut] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [outFailed, setOutFailed] = useState(false)
  // One tap is enough: the dialog stays open, with the buttons off, until the sign-out has finished.
  const signOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    setOutFailed(false)
    const ok = onSignOut ? await onSignOut() : await signOutFully(auntieDb)
    setSigningOut(false)
    if (!ok) { feedback('error'); setOutFailed(true); return }
    setConfirmOut(false)
    if (!onSignOut) setLocked(true)
  }
  const closeOut = () => { if (!signingOut) { setConfirmOut(false); setOutFailed(false) } }
  const [tab, setTab] = useState<Tab>('orders')
  const [packing, setPacking] = useState<string | null>(null)
  const [collect, setCollect] = useState<{ code?: string } | null>(null)
  const [items, setItems] = useState(false)
  const [undo, setUndoState] = useState<Undo | null>(null)

  const setUndo = useCallback((u: { label: string; undo: () => void } | null) => setUndoState(u ? { ...u, key: Date.now() } : null), [])
  const clearUndo = useCallback(() => setUndoState(null), [])
  const newCount = state.orders.filter((o) => o.status === 'new').length
  const finishedCount = Object.values(state.finished).filter(Boolean).length

  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />

  const tabs: { id: Tab; icon: typeof Mic; label: string; badge?: number; alarm?: boolean }[] = [
    { id: 'orders', icon: ListChecks, label: 'Orders' },
    { id: 'mic', icon: Mic, label: 'New', badge: newCount },
    { id: 'finished', icon: Ban, label: 'Finished', badge: finishedCount, alarm: true },
    { id: 'money', icon: Settings, label: 'Settings' },
  ]

  return (
    <div className="relative flex h-full flex-col bg-cream">
      {state.reopened.length > 0 && <ReopenedBanner />}
      <div className="flex-1 overflow-y-auto">
        {tab === 'orders' && <Queue onPack={setPacking} onCollect={(code) => setCollect({ code })} onOpenNew={() => setTab('mic')} setUndo={setUndo} />}
        {tab === 'mic' && <NewOrders setUndo={setUndo} />}
        {tab === 'finished' && <Finished setUndo={setUndo} />}
        {tab === 'money' && <Money onLock={() => setConfirmOut(true)} onItems={() => setItems(true)} />}
      </div>

      {undo && (
        <div className="pointer-events-none absolute inset-x-3 bottom-[172px] z-10 [&>*]:pointer-events-auto">
          <UndoChip key={undo.key} label={undo.label} onUndo={() => { undo.undo(); clearUndo() }} onDone={clearUndo} />
        </div>
      )}

      {tab === 'orders' && (
        <div className="px-4 pt-2 pb-2">
          <button type="button" onClick={() => setCollect({})} className="flex min-h-16 w-full items-center justify-center gap-3 rounded-[20px] bg-ink text-cream shadow-card active:scale-[0.98]">
            <Grid3x3 size={28} strokeWidth={2.5} />
            <span className="text-[20px] font-bold">Pickup code</span>
          </button>
        </div>
      )}

      <nav className="grid grid-cols-4 border-t border-cream-2 bg-white px-1.5 pt-1 pb-3">
        {tabs.map(({ id, icon: Icon, label, badge, alarm }) => (
          <button key={id} type="button" onClick={() => { feedback('tap'); setTab(id) }} aria-current={tab === id} className={`relative flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-2xl ${tab === id ? 'text-terra' : 'text-ink-3'}`}>
            <span className={`flex h-9 w-14 items-center justify-center rounded-full ${tab === id ? 'bg-terra-soft' : ''}`}><Icon size={28} strokeWidth={2.5} /></span>
            <span className="text-[14px] font-bold leading-tight">{label}</span>
            {!!badge && (
              <span className={`absolute top-1 right-[12%] flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 font-display text-[15px] font-extrabold text-white ring-2 ring-white ${alarm ? 'bg-alarm' : 'bg-terra'}`}>{badge}</span>
            )}
          </button>
        ))}
      </nav>

      {items && <Items onBack={() => setItems(false)} />}
      {packing && (
        <Packing
          id={packing}
          onClose={() => setPacking(null)}
          onReady={(code) => {
            const prev = state.orders.find((x) => x.id === packing)
            if (prev) setUndo({ label: `Ready • ${code}`, undo: () => dispatch({ type: 'restore', order: prev }) })
          }}
        />
      )}
      {collect && <Collection initialCode={collect.code} onClose={() => setCollect(null)} onPack={(id) => { setCollect(null); setPacking(id) }} setUndo={setUndo} />}
      {confirmOut && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-ink/50 p-6" onClick={closeOut}>
          <div role="dialog" aria-modal="true" aria-labelledby="auntie-sign-out-title" className="animate-slide-up w-full rounded-[24px] bg-cream p-5" onClick={(e) => e.stopPropagation()}>
            <h2 id="auntie-sign-out-title" className="text-[22px] font-bold">Sign out?</h2>
            <p className="mt-1 text-[16px] text-ink-3">New orders will not reach this phone until you sign in again.</p>
            {outFailed && <p role="alert" className="mt-3 text-[15px] font-semibold text-alarm">Could not sign out. Check your internet and try again.</p>}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <BigButton tone="light" onClick={closeOut} disabled={signingOut}>Cancel</BigButton>
              <BigButton onClick={signOut} disabled={signingOut}>{signingOut ? 'Signing out…' : 'Sign out'}</BigButton>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

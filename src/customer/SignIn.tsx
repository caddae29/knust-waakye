import { useEffect, useState, type ReactNode } from 'react'
import { authProblem, isSendFailure, type AuthProblem } from '@/lib/authErrors'
import { isSeller, loadOwnCustomer, saveCustomer } from '@/lib/remote'
import { useStore } from '@/lib/store'
import { authRedirectUrl, clearAuthLanding, customerDb, takeAuthLanding } from '@/lib/supabase'
import { BigButton, feedback } from '@/lib/ui'
import type { Customer } from '@/lib/data'
// ?inline puts the photo inside the app's code, so the sign-in page never waits on a separate image download.
import waakyeImg from '@/assets/brand/waakye-plate.jpg?inline'
import { GhanaFlag } from './shared'

const fmtPhone = (d: string) => [d.slice(0, 2), d.slice(2, 5), d.slice(5, 9)].filter(Boolean).join(' ')
const PASSWORD_MIN = 6
const RESEND_WAIT = 60

/**
 * password: the main form (sign in / create account), never sends email on its own.
 * confirm: "check your email" after sign-up, or when signing in before confirming.
 * forgot: asks for an email and sends a reset link. reset: opened from that link.
 */
type Step = 'checking' | 'password' | 'confirm' | 'forgot' | 'reset' | 'changed' | 'created' | 'details'
const CHANGED_PAUSE_MS = 4000
/** How long "Account created" shows before the Sign in page comes back by itself. */
const CREATED_PAUSE_MS = 3000
type Mode = 'signin' | 'signup'
type ConfirmReason = 'signup' | 'unconfirmed' | 'expired'

/** Flag a mismatch once the second box is as long as the first, or as soon as it goes wrong. */
const showMismatch = (first: string, repeat: string) => repeat.length > 0 && first !== repeat && (repeat.length >= first.length || !first.startsWith(repeat))

const fieldClass ='min-h-[64px] rounded-[20px] bg-white px-5 text-[20px] font-bold shadow-card ring-2 ring-terra outline-none placeholder:text-ink-3'
const linkClass = 'min-h-10 font-bold text-terra underline underline-offset-4'

function PasswordField({ id, label, value, onChange, autoComplete, invalid, describedBy }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid?: boolean; describedBy?: string }) {
  const [show, setShow] = useState(false)
  return (
    <>
      <label htmlFor={id} className="mt-3 text-[15px] font-bold text-ink-2">{label}</label>
      <div className={`mt-1.5 flex min-h-[64px] items-center rounded-[20px] bg-white pr-2 pl-5 shadow-card ring-2 ${invalid ? 'ring-alarm' : 'ring-terra'}`}>
        <input
          id={id}
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className="min-w-0 flex-1 bg-transparent text-[20px] font-bold outline-none"
        />
        <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show} aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`} className="min-h-11 rounded-full px-3 text-[15px] font-bold text-terra">
          {show ? 'Hide' : 'Show'}
        </button>
      </div>
    </>
  )
}

/** onSeller: set in the real app, where this one page also signs Auntie in and sends her to her own screens. */
export default function SignIn({ onDone, onSeller }: { onDone: (customerId: string) => void; onSeller?: () => void }) {
  const { dispatch } = useStore()
  const [step, setStep] = useState<Step>('checking')
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [digits, setDigits] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<AuthProblem | null>(null)
  const [resendIn, setResendIn] = useState(0)
  const [confirmReason, setConfirmReason] = useState<ConfirmReason>('signup')
  const [sent, setSent] = useState(false)
  const [resetUser, setResetUser] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [repeatPassword, setRepeatPassword] = useState('')
  /** Just created an account: show the success note on the Sign in form. */
  const [created, setCreated] = useState(false)

  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim())

  const finish = (c: Customer) => {
    dispatch({ type: 'sync', orders: [], customers: [c] })
    feedback('ok')
    onDone(c.id)
  }

  /** Signed in: go straight in if the customer row is complete, otherwise ask for name and phone. */
  const enter = async (userId: string) => {
    // Auntie's account goes to her screens; if the check itself fails, carry on as a customer.
    if (onSeller && (await isSeller(userId).catch(() => false))) { feedback('ok'); onSeller(); return }
    const c = await loadOwnCustomer(userId)
    if (c && c.name && c.phone) return finish(c)
    if (c) { setName(c.name); setDigits(c.phone.replace(/\D/g, '').slice(-9)) }
    setStep('details')
  }

  // On load: handle an email link (confirm or reset), or keep a customer who signed in before.
  useEffect(() => {
    const landing = takeAuthLanding()
    customerDb.auth.getSession().then(async ({ data }) => {
      // A sign-in saved on this phone can outlive its account (deleted in Supabase); ask the server before trusting it.
      if (data.session && !landing.kind) {
        const { error } = await customerDb.auth.getUser()
        if (error && (error.status === 401 || error.status === 403 || error.code === 'user_not_found')) {
          await customerDb.auth.signOut({ scope: 'local' })
          setStep('password')
          return
        }
      }
      // The client has read any token by now, so the address bar can be cleaned.
      if (landing.kind) clearAuthLanding()
      const session = data.session
      if (landing.kind === 'reset') {
        if (session && !landing.failed) { setResetUser(session.user.id); setStep('reset'); return }
        setProblem(authProblem({ code: 'otp_expired' }))
        setStep('forgot')
        return
      }
      if (landing.kind === 'confirm' && landing.failed && !session) {
        setConfirmReason('expired')
        setStep('confirm')
        return
      }
      if (session) enter(session.user.id).catch((e) => { setProblem(authProblem(e)); setStep('password') })
      else setStep('password')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (resendIn <= 0) return
    const t = window.setTimeout(() => setResendIn((n) => n - 1), 1000)
    return () => window.clearTimeout(t)
  }, [resendIn])

  const go = (next: Step) => { setProblem(null); setSent(false); setStep(next) }

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setProblem(null)
    setCreated(false)
    try { await fn() } catch (e) { feedback('error'); setProblem(authProblem(e)) } finally { setBusy(false) }
  }

  /** Emails the person a "you just signed in" notice. In the background: a failed email never blocks signing in. */
  const notifySignIn = () => {
    customerDb.functions.invoke('notify-sign-in', { body: {} }).then(({ error }) => {
      if (error && import.meta.env.DEV) console.warn('[sign-in notice] not sent:', error)
    }).catch(() => {})
  }

  // The main form only ever calls signInWithPassword or signUp, and never falls back to another email.
  const passwordSubmit = () => run(async () => {
    if (mode === 'signin') {
      const { data, error } = await customerDb.auth.signInWithPassword({ email: email.trim(), password })
      if (error) throw error
      notifySignIn()
      await enter(data.user.id)
      return
    }
    const { data, error } = await customerDb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: authRedirectUrl('confirm') } })
    if (error) throw error
    // No email confirmation: the account is ready. Show "created" and bring them back to Sign in,
    // so they sign in with the new password (which also sends the sign-in notice).
    if (data.session) await customerDb.auth.signOut({ scope: 'local' })
    setMode('signin')
    setPassword('')
    setRepeatPassword('')
    setCreated(true)
    feedback('ok')
    setStep('created')
  })

  /** "Send me an email" actions: the same answer whether or not the email has an account. */
  const sendEmail = (send: () => Promise<{ error: unknown }>) => run(async () => {
    const { error } = await send()
    // The screen never says why (so nobody can probe which emails have accounts), but the developer console does.
    if (error && import.meta.env.DEV) console.warn('[auth email] Supabase refused the send:', error)
    if (error && isSendFailure(error)) throw error
    setSent(true)
    setResendIn(RESEND_WAIT)
  })

  const resendConfirmation = () => sendEmail(() => customerDb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: authRedirectUrl('confirm') } }))
  const sendResetLink = () => sendEmail(() => customerDb.auth.resetPasswordForEmail(email.trim(), { redirectTo: authRedirectUrl('reset') }))

  const saveNewPassword = () => run(async () => {
    const { error } = await customerDb.auth.updateUser({ password: newPassword })
    if (error) throw error
    setNewPassword('')
    setRepeatPassword('')
    feedback('ok')
    setStep('changed')
  })

  const continueAfterChange = () => run(async () => {
    // Leaving the screen first cancels the timer, so Continue and the timer never both sign in.
    setStep('checking')
    try {
      if (resetUser) await enter(resetUser)
      else go('password')
    } catch (e) {
      // Could not load their profile: show the problem on the sign-in form rather than a stuck "Loading…".
      setStep('password')
      throw e
    }
  })

  // The "Password changed" screen moves on by itself after a short pause, or straight away on Continue.
  useEffect(() => {
    if (step !== 'changed') return
    const t = window.setTimeout(continueAfterChange, CHANGED_PAUSE_MS)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // "Account created" moves on to the Sign in page by itself after a short pause.
  useEffect(() => {
    if (step !== 'created') return
    const t = window.setTimeout(() => setStep('password'), CREATED_PAUSE_MS)
    return () => window.clearTimeout(t)
  }, [step])

  /** The account behind this phone's sign-in no longer exists: forget the sign-in and start again. */
  const accountGone = async () => {
    await customerDb.auth.signOut({ scope: 'local' })
    setMode('signin')
    setPassword('')
    setStep('password')
    setProblem(authProblem({ code: '23503', message: 'customers_id_fkey' }))
  }

  const save = () => run(async () => {
    try {
      finish(await saveCustomer(name.trim(), `0${digits}`))
    } catch (e) {
      if (authProblem(e).kind === 'account-gone') return accountGone()
      throw e
    }
  })

  const problemEl = problem && (
    <div role="alert" className="mt-3 rounded-[16px] bg-alarm/10 px-4 py-3 text-[15px] font-semibold text-alarm">
      <p>{problem.message}</p>
      {problem.kind === 'wrong-password' && step === 'password' && (
        <p className="mt-1 font-medium text-ink-2">Forgot your password? Use the link under the password box.</p>
      )}
      {problem.kind === 'already-exists' && mode === 'signup' && (
        <button type="button" onClick={() => { setMode('signin'); setProblem(null) }} className={`mt-2 ${linkClass}`}>Sign in instead</button>
      )}
      {problem.kind === 'link-expired' && step === 'reset' && (
        <button type="button" onClick={() => go('forgot')} className={`mt-2 ${linkClass}`}>Send a new link</button>
      )}
    </div>
  )

  const emailField = (id: string) => (
    <input id={id} type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className={fieldClass} />
  )

  const header = (title: ReactNode) => (
    <div className="flex flex-col items-center text-center">
      <img src={waakyeImg} alt="A plate of waakye" className="h-24 w-24 rounded-[24px] object-cover shadow-card" draggable={false} />
      <h1 className="mt-4 font-display text-[32px] font-extrabold leading-[1.05]">{title}</h1>
    </div>
  )

  const backToSignIn = (
    <button type="button" onClick={() => { setMode('signin'); go('password') }} className="self-start text-[16px] font-semibold text-terra">← Back to sign in</button>
  )

  const sentNote = (text: string) => sent && !problem && (
    <p role="status" className="mt-3 rounded-[16px] bg-white px-4 py-3 text-[15px] font-semibold text-ink-2 shadow-card">{text}</p>
  )

  if (step === 'checking') {
    return <div className="flex h-full items-center justify-center text-[18px] font-semibold text-ink-3">Loading…</div>
  }

  if (step === 'password') {
    const signup = mode === 'signup'
    const mismatch = signup && showMismatch(password, repeatPassword)
    const canSubmit = emailOk && !busy && (signup ? password.length >= PASSWORD_MIN && password === repeatPassword : password.length > 0)
    return (
      <form className="flex h-full flex-col overflow-y-auto px-5 pt-8 pb-5" onSubmit={(e) => { e.preventDefault(); if (canSubmit) passwordSubmit() }}>
        {header('KNUST WAAKYE')}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-full bg-white p-1 shadow-card" role="group" aria-label="Sign in or create account">
          {(['signin', 'signup'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setRepeatPassword(''); setProblem(null); setCreated(false) }} className={`min-h-11 rounded-full text-[16px] font-bold ${mode === m ? 'bg-terra text-white' : 'text-ink-2'}`}>
              {m === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
        <label htmlFor="signin-email" className="mt-4 text-[15px] font-bold text-ink-2">Email</label>
        <div className="mt-1.5 flex flex-col">{emailField('signin-email')}</div>
        <PasswordField id="signin-password" label="Password" value={password} onChange={setPassword} autoComplete={signup ? 'new-password' : 'current-password'} describedBy={signup ? 'signup-password-hint' : undefined} />
        {signup ? (
          <>
            <p id="signup-password-hint" className={`mt-1.5 text-[14px] font-semibold ${password && password.length < PASSWORD_MIN ? 'text-alarm' : 'text-ink-3'}`}>At least {PASSWORD_MIN} characters.</p>
            <PasswordField id="signup-repeat" label="Confirm password" value={repeatPassword} onChange={setRepeatPassword} autoComplete="new-password" invalid={mismatch} describedBy={mismatch ? 'signup-repeat-error' : undefined} />
            {mismatch && <p id="signup-repeat-error" className="mt-1.5 text-[14px] font-bold text-alarm">Passwords don't match.</p>}
          </>
        ) : (
          <button type="button" onClick={() => go('forgot')} className="mt-1 min-h-10 self-start text-left text-[14px] font-semibold text-ink-3 underline underline-offset-4">
            Forgot password?
          </button>
        )}
        {created && (
          <p role="status" className="mt-3 rounded-[16px] bg-leaf/10 px-4 py-3 text-[15px] font-semibold text-leaf">
            Account created successfully. Sign in with your email and password.
          </p>
        )}
        {problemEl}
        <div className="mt-auto pt-4">
          <BigButton tone="terra" type="submit" className="w-full text-[20px]" disabled={!canSubmit}>
            {busy ? (mode === 'signin' ? 'SIGNING IN…' : 'CREATING…') : mode === 'signin' ? 'SIGN IN' : 'CREATE ACCOUNT'}
          </BigButton>
        </div>
      </form>
    )
  }

  if (step === 'confirm') {
    const title = confirmReason === 'signup' ? 'Check your email to confirm your account' : confirmReason === 'unconfirmed' ? 'Please confirm your email first' : 'This confirmation link has expired'
    const askEmail = confirmReason === 'expired' || !emailOk
    return (
      <div className="flex h-full flex-col overflow-y-auto px-5 pt-8 pb-5">
        {header(title)}
        {askEmail ? (
          <>
            <p className="mt-4 text-[17px] leading-snug text-ink-2">It may have been used already. Enter your email and we will send a new link.</p>
            <label htmlFor="confirm-email" className="mt-4 text-[15px] font-bold text-ink-2">Email</label>
            <div className="mt-1.5 flex flex-col">{emailField('confirm-email')}</div>
          </>
        ) : (
          <p className="mt-4 text-[17px] leading-snug text-ink-2">
            {confirmReason === 'signup' ? 'We sent a link to ' : 'Your account is not confirmed yet. Tap the link we sent to '}
            <strong className="text-ink">{email.trim()}</strong>
            {confirmReason === 'signup' ? '. Tap it to finish, then come back here.' : ' when you signed up, or send a new one below.'} Check your spam folder too.
          </p>
        )}
        {confirmReason === 'signup' && (
          <p className="mt-3 text-[15px] font-semibold text-ink-3">
            Already have an account? Sign in, or{' '}
            <button type="button" onClick={() => go('forgot')} className="font-bold text-terra underline underline-offset-4">reset your password</button>.
          </p>
        )}
        <div className="mt-4 flex flex-col items-start">
          {resendIn > 0 ? (
            <span className="min-h-12 py-3 text-[16px] font-semibold text-ink-3">Send again in {resendIn}s</span>
          ) : (
            <button type="button" onClick={resendConfirmation} disabled={busy || !emailOk} className={`min-h-12 text-[17px] ${linkClass} disabled:text-ink-3`}>
              {busy ? 'Sending…' : 'Resend confirmation email'}
            </button>
          )}
        </div>
        {sentNote('Sent. If this email needs confirming, a new link is on its way. Check your inbox.')}
        {problemEl}
        <BigButton tone="terra" className="mt-auto w-full text-[20px]" onClick={() => { setMode('signin'); setPassword(''); go('password') }}>
          {"I'VE CONFIRMED – SIGN IN"}
        </BigButton>
      </div>
    )
  }

  if (step === 'forgot') {
    return (
      <form className="flex h-full flex-col overflow-y-auto px-5 pt-8 pb-5" onSubmit={(e) => { e.preventDefault(); if (emailOk && !busy && resendIn <= 0) sendResetLink() }}>
        {backToSignIn}
        <h1 className="mt-3 font-display text-[32px] font-extrabold leading-[1.05]">Forgot password?</h1>
        <p className="mt-3 text-[16px] leading-snug text-ink-2">Enter your email and we will send you a link to set a new password.</p>
        <label htmlFor="forgot-email" className="mt-5 text-[15px] font-bold text-ink-2">Email</label>
        <div className="mt-1.5 flex flex-col">{emailField('forgot-email')}</div>
        {sentNote("If that email is registered, we've sent a link. Check your inbox and spam folder.")}
        {problemEl}
        <BigButton tone="terra" type="submit" className="mt-auto w-full text-[20px]" disabled={!emailOk || busy || resendIn > 0}>
          {busy ? 'SENDING…' : resendIn > 0 ? `SEND AGAIN IN ${resendIn}s` : sent ? 'SEND AGAIN' : 'SEND RESET LINK'}
        </BigButton>
      </form>
    )
  }

  if (step === 'reset') {
    const longEnough = newPassword.length >= PASSWORD_MIN
    const mismatch = showMismatch(newPassword, repeatPassword)
    const ok = longEnough && newPassword === repeatPassword && !busy
    return (
      <form className="flex h-full flex-col overflow-y-auto px-5 pt-8 pb-5" onSubmit={(e) => { e.preventDefault(); if (ok) saveNewPassword() }}>
        {header('Set a new password')}
        <PasswordField id="reset-password" label="New password" value={newPassword} onChange={setNewPassword} autoComplete="new-password" describedBy="reset-password-hint" />
        <p id="reset-password-hint" className={`mt-1.5 text-[14px] font-semibold ${newPassword && !longEnough ? 'text-alarm' : 'text-ink-3'}`}>At least {PASSWORD_MIN} characters.</p>
        <PasswordField id="reset-repeat" label="Confirm new password" value={repeatPassword} onChange={setRepeatPassword} autoComplete="new-password" invalid={mismatch} describedBy={mismatch ? 'reset-repeat-error' : undefined} />
        {mismatch && <p id="reset-repeat-error" className="mt-1.5 text-[14px] font-bold text-alarm">Passwords don't match.</p>}
        {problemEl}
        <BigButton tone="terra" type="submit" className="mt-auto w-full text-[20px]" disabled={!ok}>{busy ? 'SAVING…' : 'SAVE NEW PASSWORD'}</BigButton>
      </form>
    )
  }

  if (step === 'created') {
    return (
      <div className="flex h-full flex-col overflow-y-auto px-5 pt-8 pb-5">
        {header('Account created')}
        <p role="status" className="mt-4 rounded-[16px] bg-leaf/10 px-4 py-3 text-center text-[17px] font-semibold leading-snug text-leaf">
          Your account was created successfully. Taking you to Sign in…
        </p>
        <BigButton tone="terra" className="mt-auto w-full text-[20px]" onClick={() => setStep('password')}>
          SIGN IN NOW
        </BigButton>
      </div>
    )
  }

  if (step === 'changed') {
    return (
      <div className="flex h-full flex-col overflow-y-auto px-5 pt-8 pb-5">
        {header('Password changed')}
        <p role="status" className="mt-4 text-[17px] leading-snug text-ink-2">
          Your password is updated. We've emailed you a notice. Use your new password next time you sign in.
        </p>
        {problemEl}
        <BigButton tone="terra" className="mt-auto w-full text-[20px]" disabled={busy} onClick={continueAfterChange}>
          {busy ? 'SIGNING IN…' : 'CONTINUE'}
        </BigButton>
      </div>
    )
  }

  return (
    <form className="flex h-full flex-col overflow-y-auto px-5 pt-10 pb-5" onSubmit={(e) => { e.preventDefault(); if (name.trim() && digits.length === 9 && !busy) save() }}>
      <h1 className="font-display text-[32px] font-extrabold leading-[1.05]">What should Auntie call you?</h1>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Your name"
        aria-label="Your name"
        autoComplete="name"
        className={`mt-6 ${fieldClass} text-[24px]`}
      />
      <label htmlFor="signin-phone" className="mt-5 text-[16px] font-bold text-ink-2">MoMo number</label>
      <div className="mt-2 flex min-h-[68px] items-center gap-3 rounded-[20px] bg-white px-4 shadow-card ring-2 ring-terra">
        <GhanaFlag />
        <span className="text-[22px] font-bold text-ink-2">+233</span>
        <input
          id="signin-phone"
          inputMode="numeric"
          autoComplete="tel-national"
          value={fmtPhone(digits)}
          onChange={(e) => setDigits(e.target.value.replace(/\D/g, '').replace(/^0/, '').slice(0, 9))}
          placeholder="24 455 9012"
          className="min-w-0 flex-1 bg-transparent font-display text-[26px] font-bold tabular-nums outline-none placeholder:text-ink-3"
        />
      </div>
      {problemEl}
      <BigButton tone="terra" type="submit" className="mt-auto w-full text-[20px]" disabled={!name.trim() || digits.length !== 9 || busy}>
        {busy ? 'SAVING…' : 'SAVE'}
      </BigButton>
    </form>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { BatteryFull, Clock3, FastForward, Mic, RotateCcw, Signal, Smartphone, Store, Wifi } from 'lucide-react'
import AuntieApp from '@/auntie/AuntieApp'
import CustomerApp from '@/customer/CustomerApp'
import ErrorBoundary from '@/lib/ErrorBoundary'
import { fmtTime } from '@/lib/data'
import { StoreProvider, isOpen, useStore } from '@/lib/store'
import { DEMO, signOutFully } from '@/lib/supabase'

const PHONE_W = 390
const PHONE_H = 844

function useScale(reserved: number) {
  const calc = () => Math.min(1, Math.max(0.55, (window.innerHeight - reserved) / (PHONE_H + 24)))
  const [scale, setScale] = useState(calc)
  useEffect(() => {
    const on = () => setScale(calc())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reserved])
  return scale
}

function Phone({ children, scale, label, icon }: { children: ReactNode; scale: number; label: string; icon: ReactNode }) {
  const { state } = useStore()
  const h = Math.floor(state.now / 60)
  return (
    <figure className="flex flex-col items-center gap-3">
      <figcaption className="flex items-center gap-2 text-[14px] font-bold tracking-[0.1em] text-ink-2 uppercase">{icon}{label}</figcaption>
      <div style={{ width: (PHONE_W + 24) * scale, height: (PHONE_H + 24) * scale }}>
        <div className="origin-top-left rounded-[58px] bg-ink p-3 shadow-[0_40px_80px_-30px_rgb(60_30_10/0.55)]" style={{ width: PHONE_W + 24, height: PHONE_H + 24, transform: `scale(${scale})` }}>
          <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[46px] bg-cream">
            <div className="relative z-50 flex h-11 shrink-0 items-center justify-between px-8 text-[15px] font-bold text-ink">
              <span className="tabular-nums">{h > 12 ? h - 12 : h}:{String(state.now % 60).padStart(2, '0')}</span>
              <span className="absolute top-2 left-1/2 h-7 w-28 -translate-x-1/2 rounded-full bg-ink" />
              <span className="flex items-center gap-1.5"><Signal size={16} strokeWidth={2.75} /><Wifi size={16} strokeWidth={2.75} /><BatteryFull size={20} strokeWidth={2.25} /></span>
            </div>
            <div className="relative min-h-0 flex-1">{children}</div>
          </div>
        </div>
      </div>
    </figure>
  )
}

function DemoPanel() {
  const { state, dispatch } = useStore()
  const chip = 'flex min-h-10 items-center gap-2 rounded-full px-4 text-[14px] font-bold transition-colors'
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <span className={`${chip} bg-white text-ink`}>
        <Clock3 size={16} /> <span className="tabular-nums">{fmtTime(state.now)}</span>
      </span>
      <button type="button" onClick={() => dispatch({ type: 'advance', mins: 15 })} className={`${chip} bg-ink text-cream hover:bg-black`}>
        <FastForward size={16} /> +15 min
      </button>
      <button type="button" disabled={!isOpen(state)} onClick={() => dispatch({ type: 'walkIn' })} className={`${chip} bg-terra text-white hover:bg-terra-deep disabled:opacity-40`}>
        <Mic size={16} /> Incoming voice note
      </button>
      <div className={`${chip} bg-white p-1! pl-4!`}>
        <span className="text-ink-2">Next MoMo</span>
        {(['success', 'fail'] as const).map((v) => (
          <button key={v} type="button" aria-pressed={state.nextMomo === v} onClick={() => dispatch({ type: 'setNextMomo', value: v })} className={`min-h-8 rounded-full px-3 capitalize ${state.nextMomo === v ? (v === 'success' ? 'bg-leaf text-white' : 'bg-amber text-ink') : 'text-ink-2'}`}>
            {v}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => dispatch({ type: 'reset' })} className={`${chip} bg-white/60 text-ink-2 hover:bg-white`}>
        <RotateCcw size={16} /> Reset
      </button>
    </div>
  )
}

function RemoteError() {
  const { state, dispatch } = useStore()
  if (!state.remoteError) return null
  return (
    <div role="alert" className="flex max-w-[640px] items-start gap-3 rounded-[16px] bg-white px-4 py-3 text-left text-[14px] font-semibold text-alarm shadow-card">
      <span className="flex-1">{DEMO ? 'Could not reach Supabase: ' : ''}{state.remoteError}</span>
      <button type="button" onClick={() => dispatch({ type: 'remoteError', message: null })} className="font-bold text-ink-2 underline">Dismiss</button>
    </div>
  )
}

function Stage() {
  const [wide, setWide] = useState(() => window.innerWidth >= 900)
  const [view, setView] = useState<'auntie' | 'customer'>('auntie')
  const scale = useScale(wide ? 190 : 210)
  useEffect(() => {
    const on = () => setWide(window.innerWidth >= 900)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  const auntie = <Phone scale={scale} label="Auntie's phone" icon={<Store size={16} />}><ErrorBoundary label="Auntie's phone"><AuntieApp /></ErrorBoundary></Phone>
  const customer = <Phone scale={scale} label="Customer's phone" icon={<Smartphone size={16} />}><ErrorBoundary label="customer's phone"><CustomerApp /></ErrorBoundary></Phone>

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,#f6ead6_0%,#e9dcc6_55%,#dfcdb0_100%)] px-4 pt-5 pb-8">
      <header className="mx-auto flex max-w-[1100px] flex-col items-center gap-3 text-center">
        <div className="flex items-baseline gap-3">
          <h1 className="font-display text-[30px] font-extrabold tracking-tight text-ink">Waakye Orders</h1>
          <span className="text-[15px] font-semibold text-ink-2">KNUST Waakye, Ayeduase gate</span>
        </div>
        <DemoPanel />
        <p className="text-[13px] font-medium text-ink-3">Test layout: both phones side by side. Orders are saved in Supabase.</p>
        <RemoteError />
      </header>

      {!wide && (
        <div className="mx-auto mt-4 grid max-w-[360px] grid-cols-2 gap-1 rounded-full bg-white/70 p-1">
          {(['auntie', 'customer'] as const).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} className={`min-h-11 rounded-full text-[15px] font-bold ${view === v ? 'bg-ink text-cream' : 'text-ink-2'}`}>
              {v === 'auntie' ? 'Auntie' : 'Customer'}
            </button>
          ))}
        </div>
      )}

      <main className="mt-5 flex items-start justify-center gap-14">
        <div className={wide || view === 'auntie' ? '' : 'hidden'}>{auntie}</div>
        <div className={wide || view === 'customer' ? '' : 'hidden'}>{customer}</div>
      </main>
    </div>
  )
}

/** Minutes after midnight, Ghana time (UTC all year). */
const realMinutes = () => {
  const d = new Date()
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

/** The real app runs on the real time of day; only the demo moves its clock by hand. */
function useRealClock() {
  const { dispatch } = useStore()
  useEffect(() => {
    const tick = () => dispatch({ type: 'setClock', now: realMinutes() })
    tick()
    const t = window.setInterval(tick, 20_000)
    return () => window.clearInterval(t)
  }, [dispatch])
}

/**
 * The real app: one full screen and one sign-in page for everyone.
 * A seller account goes to Auntie's screens; any other account to the customer's.
 */
function RealApp() {
  useRealClock()
  const [role, setRole] = useState<'customer' | 'seller'>('customer')
  // Remounting the customer side after Auntie signs out starts it again at a clean sign-in page.
  const [session, setSession] = useState(0)
  // Leave Auntie's screens only once the sign-out has finished, or the sign-in page lets her straight back in.
  const signOutSeller = async () => {
    if (!(await signOutFully())) return false
    setRole('customer')
    setSession((n) => n + 1)
    return true
  }
  return (
    <div className="flex h-dvh justify-center bg-cream-2">
      <div className="relative flex h-full w-full max-w-[480px] flex-col overflow-hidden bg-cream pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-card">
        <div className="px-3 empty:hidden [&>*]:mt-2"><RemoteError /></div>
        <div className="relative min-h-0 flex-1">
          {role === 'seller' ? (
            <ErrorBoundary label="Auntie's screens"><AuntieApp signedIn onSignOut={signOutSeller} /></ErrorBoundary>
          ) : (
            <ErrorBoundary label="customer screens"><CustomerApp key={session} onSeller={() => setRole('seller')} /></ErrorBoundary>
          )}
        </div>
      </div>
    </div>
  )
}

export default function App() {
  return <StoreProvider>{DEMO ? <Stage /> : <RealApp />}</StoreProvider>
}

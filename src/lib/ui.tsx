import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Clock, Coins, Lock, LockOpen, Minus, Plus, Undo2, Check } from 'lucide-react'
import { START_SETTINGS, avatarColor, initial, type Customer, type PayState } from './data'

// ---------- Feedback: sound + vibration instead of dialogs ----------

let audioCtx: AudioContext | null = null
export function feedback(kind: 'ok' | 'ready' | 'error' | 'tap' = 'ok') {
  // Browsers block sound and vibration until the first tap on the page; skip them until then.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  try {
    navigator.vibrate?.(kind === 'error' ? [80, 60, 80] : kind === 'ready' ? [60, 40, 120] : 30)
  } catch {}
  try {
    audioCtx ??= new AudioContext()
    const ctx = audioCtx
    const notes = kind === 'ready' ? [660, 880, 1100] : kind === 'error' ? [240, 180] : kind === 'tap' ? [520] : [620, 880]
    notes.forEach((f, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = kind === 'error' ? 'square' : 'sine'
      o.frequency.value = f
      const t = ctx.currentTime + i * 0.11
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
      o.connect(g).connect(ctx.destination)
      o.start(t)
      o.stop(t + 0.18)
    })
  } catch {}
}

/** 'system' = the app's calm readback voice; 'person' = playback of a customer's own recording. */
export function speak(text: string, onEnd?: () => void, style: 'system' | 'person' = 'system') {
  try {
    const synth = window.speechSynthesis
    if (!synth) return onEnd?.()
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    const voices = synth.getVoices().filter((v) => v.lang.startsWith('en'))
    if (voices.length > 1) u.voice = style === 'system' ? voices[0] : voices[voices.length - 1]
    u.rate = style === 'system' ? 0.85 : 1.02
    u.pitch = style === 'system' ? 0.9 : 1.2
    u.onend = () => onEnd?.()
    u.onerror = () => onEnd?.()
    synth.speak(u)
  } catch {
    onEnd?.()
  }
}

export function useSpeaking() {
  const [speaking, setSpeaking] = useState(false)
  const say = (text: string) => {
    setSpeaking(true)
    speak(text, () => setSpeaking(false))
    window.setTimeout(() => setSpeaking(false), Math.max(2500, text.length * 85))
  }
  return { speaking, say }
}

export function useLongPress(cb: () => void, ms = 650) {
  const t = useRef<number | null>(null)
  const fired = useRef(false)
  const start = () => {
    fired.current = false
    t.current = window.setTimeout(() => {
      fired.current = true
      cb()
    }, ms)
  }
  const stop = () => {
    if (t.current) window.clearTimeout(t.current)
    t.current = null
  }
  return {
    onPointerDown: start,
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    fired,
  }
}

// ---------- Avatar ----------

/** `unlockAfter`: paid orders needed before pay-when-you-collect opens (from shop settings). */
export function Avatar({ customer, size = 56, onHold, showTrust = false, unlockAfter = START_SETTINGS.unlockAfter }: { customer: Customer | undefined; size?: number; onHold?: () => void; showTrust?: boolean; unlockAfter?: number }) {
  const press = useLongPress(() => onHold?.(), 700)
  const [held, setHeld] = useState(false)
  if (!customer) return null
  const color = avatarColor(customer.phone)
  const unlocked = customer.override === 'unlock' || (customer.override !== 'lock' && customer.momoCount >= unlockAfter)
  return (
    <span
      className="relative inline-flex shrink-0 select-none"
      style={{ width: size, height: size }}
      {...(onHold
        ? {
            onPointerDown: () => { setHeld(true); press.onPointerDown() },
            onPointerUp: () => { setHeld(false); press.onPointerUp() },
            onPointerLeave: () => { setHeld(false); press.onPointerLeave() },
            onContextMenu: press.onContextMenu,
            role: 'button',
            'aria-label': `Hold to ${unlocked ? 'lock' : 'unlock'} pay on collection`,
          }
        : {})}
    >
      <span
        className={`flex h-full w-full items-center justify-center rounded-full font-display font-extrabold text-white ring-4 ring-white transition-transform ${held ? 'scale-90' : ''}`}
        style={{ background: color, fontSize: size * 0.46 }}
      >
        {initial(customer.name || 'G')}
      </span>
      {customer.dots > 0 && (
        <span className="absolute -top-0.5 -left-0.5 flex gap-0.5 rounded-full bg-white p-0.5">
          {Array.from({ length: Math.min(customer.dots, 2) }).map((_, i) => (
            <span key={i} className="h-2.5 w-2.5 rounded-full bg-ink-3" />
          ))}
        </span>
      )}
      {showTrust && (
        <span className={`absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full ring-2 ring-white ${unlocked ? 'bg-leaf text-white' : 'bg-cream-2 text-ink-2'}`}>
          {unlocked ? <LockOpen size={13} strokeWidth={2.75} /> : <Lock size={13} strokeWidth={2.75} />}
        </span>
      )}
    </span>
  )
}

// ---------- Payment badge: colour + icon + shape ----------

export function PayBadge({ state, size = 48, label = false }: { state: PayState; size?: number; label?: boolean }) {
  const icon = Math.round(size * 0.5)
  const coin =
    state === 'paid' ? (
      <span className="flex items-center justify-center rounded-full bg-leaf text-white" style={{ width: size, height: size }}>
        <Coins size={icon} strokeWidth={2.5} />
      </span>
    ) : state === 'pending' ? (
      <span className="relative flex items-center justify-center rounded-full bg-amber text-ink" style={{ width: size, height: size }}>
        <Coins size={icon} strokeWidth={2.5} />
        <span className="absolute -right-1 -bottom-1 flex items-center justify-center rounded-full bg-ink text-amber ring-2 ring-white" style={{ width: size * 0.48, height: size * 0.48 }}>
          <Clock size={size * 0.32} strokeWidth={3} />
        </span>
      </span>
    ) : (
      <span className="flex items-center justify-center rounded-full border-[3px] border-dashed border-alarm bg-white text-alarm" style={{ width: size, height: size }}>
        <Coins size={icon} strokeWidth={2.5} />
      </span>
    )
  if (!label) return coin
  const text = state === 'paid' ? 'Paid' : state === 'pending' ? 'Pending' : 'Not paid'
  return (
    <span className="flex items-center gap-2">
      {coin}
      <span className="text-[17px] font-bold leading-tight">{text}</span>
    </span>
  )
}

// ---------- Food photo ----------

export function FoodPhoto({ src, size = 56, refused = false, ticked, onTick, alt, rounded = 'rounded-2xl' }: { src: string; size?: number; refused?: boolean; ticked?: boolean; onTick?: () => void; alt: string; rounded?: string }) {
  const inner = (
    <span className={`relative block shrink-0 overflow-hidden ${rounded} ${refused ? 'opacity-45 grayscale' : ''}`} style={{ width: size, height: size }}>
      <img src={src} alt={alt} className="h-full w-full object-cover" draggable={false} />
      {refused && (
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <line x1="8" y1="92" x2="92" y2="8" stroke="#c4261d" strokeWidth="9" strokeLinecap="round" />
        </svg>
      )}
    </span>
  )
  if (ticked === undefined) return <span title={refused ? `No ${alt}` : alt}>{inner}</span>
  return (
    <button type="button" onClick={onTick} aria-pressed={ticked} aria-label={alt} className="relative block shrink-0 active:scale-95 transition-transform">
      {inner}
      <span className={`absolute -right-2 -bottom-2 flex h-11 w-11 items-center justify-center rounded-full border-4 border-white transition-colors ${ticked ? 'bg-leaf text-white' : 'bg-white/90 text-transparent ring-2 ring-inset ring-ink-3'}`}>
        <Check size={26} strokeWidth={3.5} />
      </span>
    </button>
  )
}

// ---------- Stepper ----------

export function Stepper({ value, onChange, min = 1, max = 12, size = 'lg' }: { value: number; onChange: (n: number) => void; min?: number; max?: number; size?: 'lg' | 'md' }) {
  const btn = size === 'lg' ? 'h-16 w-16' : 'h-14 w-14'
  return (
    <div className="flex items-center gap-3">
      <button type="button" aria-label="Fewer" disabled={value <= min} onClick={() => { feedback('tap'); onChange(value - 1) }} className={`${btn} flex items-center justify-center rounded-full bg-cream-2 text-ink active:scale-95 disabled:opacity-35`}>
        <Minus size={30} strokeWidth={3} />
      </button>
      <span className={`min-w-[2ch] text-center font-display font-extrabold tabular-nums ${size === 'lg' ? 'text-[56px]' : 'text-[44px]'} leading-none`}>{value}</span>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => { feedback('tap'); onChange(value + 1) }} className={`${btn} flex items-center justify-center rounded-full bg-ink text-cream active:scale-95 disabled:opacity-35`}>
        <Plus size={30} strokeWidth={3} />
      </button>
    </div>
  )
}

// ---------- Buttons ----------

const TONES = {
  green: 'bg-leaf text-white active:bg-leaf-deep',
  terra: 'bg-terra text-white active:bg-terra-deep',
  ink: 'bg-ink text-cream active:bg-black',
  red: 'bg-alarm text-white',
  plum: 'bg-plum text-white',
  light: 'bg-white text-ink ring-2 ring-inset ring-cream-2',
  amber: 'bg-amber text-ink',
}

export function BigButton({ tone = 'green', children, onClick, disabled, className = '', type = 'button', ...rest }: { tone?: keyof typeof TONES; children: ReactNode; onClick?: () => void; disabled?: boolean; className?: string; type?: 'button' | 'submit' } & React.AriaAttributes) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`flex min-h-16 items-center justify-center gap-3 rounded-[20px] px-5 font-bold transition-transform active:scale-[0.98] disabled:bg-cream-2 disabled:text-ink-3 disabled:active:scale-100 ${TONES[tone]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}

// ---------- Undo chip ----------

export function UndoChip({ label, onUndo, onDone }: { label: ReactNode; onUndo: () => void; onDone: () => void }) {
  const [left, setLeft] = useState(30)
  useEffect(() => {
    const t = window.setInterval(() => setLeft((n) => n - 1), 1000)
    return () => window.clearInterval(t)
  }, [])
  useEffect(() => {
    if (left <= 0) onDone()
  }, [left, onDone])
  return (
    <div className="animate-slide-up flex items-center gap-3 rounded-full bg-ink py-2 pr-2 pl-5 text-cream shadow-card">
      <span className="flex-1 font-semibold">{label}</span>
      <button type="button" onClick={() => { feedback('tap'); onUndo() }} className="flex min-h-14 items-center gap-2 rounded-full bg-cream px-5 font-bold text-ink">
        <Undo2 size={22} strokeWidth={2.75} />
        <span className="text-[18px]">Undo</span>
        <span className="ml-1 tabular-nums text-[15px] text-ink-2">{left}</span>
      </button>
    </div>
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="text-[13px] font-bold tracking-[0.12em] text-ink-3 uppercase">{children}</div>
}

/** Shito marker: solid red chilli = HOT, outlined = MILD. No shito shows nothing. */
export function Chilli({ heat, size = 28 }: { heat: 'hot' | 'mild'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-label={`${heat} shito`} role="img">
      <path d="M20 6c1.5-2 3.5-2.5 5-2" fill="none" stroke="#17603a" strokeWidth="2.5" strokeLinecap="round" />
      <path
        d="M19.5 7.5c3.8.4 6 3.6 4.6 8.2C22.3 21.8 15 27.5 6 28c-1.2 0-1.6-1.3-.6-2C11 22 14 17.5 15 11.5c.4-2.6 2.1-4.2 4.5-4z"
        fill={heat === 'hot' ? '#c4261d' : '#fff'}
        stroke="#c4261d"
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Cedi amount stepper for items sold "going". At its minimum, minus removes the item when allowZero. */
export function CediStepper({ value, min, step, onChange, allowZero = true, prefix = '¢' }: { value: number; min: number; step: number; onChange: (n: number) => void; allowZero?: boolean; prefix?: string }) {
  if (value === 0)
    return (
      <button type="button" aria-label="Add" onClick={() => { feedback('tap'); onChange(min) }} className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-ink text-cream active:scale-95">
        <Plus size={30} strokeWidth={3} />
      </button>
    )
  const canDown = value - step >= min || allowZero
  return (
    <div className="flex shrink-0 items-center">
      <button type="button" aria-label="Less" disabled={!canDown} onClick={() => { feedback('tap'); onChange(value - step >= min ? value - step : 0) }} className="flex h-16 w-14 items-center justify-center rounded-l-2xl bg-cream-2 active:bg-ink/15 disabled:opacity-35">
        <Minus size={26} strokeWidth={3} />
      </button>
      <span className="flex h-16 min-w-[56px] items-center justify-center bg-white px-1 font-display text-[22px] font-extrabold tabular-nums ring-2 ring-inset ring-cream-2">{prefix}{value}</span>
      <button type="button" aria-label="More" onClick={() => { feedback('tap'); onChange(value + step) }} className="flex h-16 w-14 items-center justify-center rounded-r-2xl bg-ink text-cream active:bg-black">
        <Plus size={26} strokeWidth={3} />
      </button>
    </div>
  )
}

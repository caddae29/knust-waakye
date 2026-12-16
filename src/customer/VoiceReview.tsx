import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Check, Pause, Play, RotateCcw, Send } from 'lucide-react'
import { ITEMS, belowMinimum, fmtTime, packLines, type Customer, type Order, type Pack } from '@/lib/data'
import { useStore } from '@/lib/store'
import { BigButton, FoodPhoto, feedback, speak } from '@/lib/ui'
import FulfilPicker, { fulfilReady, type FulfilChoice } from './FulfilPicker'
import RecordButton from './RecordButton'
import { CopyId, TopBar } from './shared'

export interface Take {
  secs: number
  url: string | null
  transcript: string
  /** What the system drafted from the recording. */
  packs: Pack[]
}

/** Listen back, record again if needed, choose pickup or delivery and a time, then send. */
export default function VoiceReview({ take, customer, onRerecord, onSend, onCancel }: {
  take: Take
  customer: Customer
  onRerecord: (secs: number, url: string | null) => void
  onSend: (choice: FulfilChoice) => void
  onCancel: () => void
}) {
  const { state } = useStore()
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [heard, setHeard] = useState(false)
  const [redo, setRedo] = useState(false)
  const [choice, setChoice] = useState<FulfilChoice>({ fulfil: customer.address ? 'delivery' : 'pickup', address: customer.address ?? '', time: 720 })
  const [failed, setFailed] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const problems = belowMinimum(take.packs, state.prices)
  const timer = useRef<number | null>(null)

  const stopPlayback = () => {
    if (timer.current) window.clearInterval(timer.current)
    audio.current?.pause()
    window.speechSynthesis?.cancel()
    setPlaying(false)
    setPos(0)
  }
  useEffect(() => () => stopPlayback(), [])
  useEffect(() => { stopPlayback(); setHeard(false); setFailed(false) }, [take])

  const send = () => {
    stopPlayback()
    if (problems.length) {
      // Never send an order below Auntie's minimum price.
      feedback('error')
      setFailed(true)
      return
    }
    onSend(choice)
  }

  const play = () => {
    if (playing) return stopPlayback()
    setPlaying(true)
    setHeard(true)
    const startedAt = Date.now()
    if (take.url) {
      const a = new Audio(take.url)
      audio.current = a
      a.onended = stopPlayback
      void a.play().catch(stopPlayback)
    } else {
      // No microphone access in this preview: play the simulated take.
      speak(take.transcript, undefined, 'person')
    }
    timer.current = window.setInterval(() => {
      const d = audio.current && take.url && Number.isFinite(audio.current.duration) ? audio.current.duration : take.secs
      const t = audio.current && take.url ? audio.current.currentTime : (Date.now() - startedAt) / 1000
      if (t >= d) stopPlayback()
      else setPos(t / d)
    }, 80)
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <TopBar onBack={() => { stopPlayback(); onCancel() }} title="Your voice order" />
      <div className="flex-1 overflow-y-auto px-5 pb-5">
        <div className="rounded-[24px] bg-white p-4 shadow-card">
          <div className="flex items-center gap-4">
            <button type="button" onClick={play} aria-label={playing ? 'Stop' : 'Listen to your recording'} className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-terra text-white shadow-card active:scale-95">
              {playing ? <Pause size={38} fill="currentColor" strokeWidth={0} /> : <Play size={38} fill="currentColor" strokeWidth={0} className="translate-x-0.5" />}
            </button>
            <div className="flex flex-1 items-center gap-[3px]" aria-hidden>
              {Array.from({ length: 22 }).map((_, i) => (
                <span key={i} className={`w-[4px] rounded-full ${i / 22 < pos ? 'bg-terra' : 'bg-ink/20'}`} style={{ height: 10 + Math.abs(Math.sin(i * 1.7 + take.secs)) * 30 }} />
              ))}
            </div>
            <span className="font-display text-[20px] font-bold tabular-nums text-ink-2">0:{String(take.secs).padStart(2, '0')}</span>
          </div>
          <p className="mt-3 text-[16px] font-semibold text-ink-2">{heard ? 'Is that right?' : 'Listen to check what you said.'}</p>
        </div>

        {/* What the system heard, so the customer can check it before sending */}
        <div className={`mt-4 rounded-[24px] bg-white p-4 shadow-card ${failed ? 'animate-shake ring-[3px] ring-alarm' : problems.length ? 'ring-2 ring-alarm/50' : ''}`}>
          <span className="text-[13px] font-bold tracking-[0.12em] text-ink-3 uppercase">What we heard</span>
          <div className="mt-2 flex flex-col gap-3">
            {take.packs.map((p, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                {take.packs.length > 1 && <span className="text-[14px] font-extrabold text-ink-2">Pack {i + 1}</span>}
                {packLines(p).map((l) => {
                  const bad = problems.find((x) => x.pack === i && x.id === l.id)
                  return (
                    <div key={l.id} className={`flex items-center gap-3 rounded-xl ${bad ? 'bg-alarm-soft p-1.5' : ''}`}>
                      <FoodPhoto src={ITEMS[l.id].img} alt="" size={34} rounded="rounded-lg" />
                      <span className={`flex-1 text-[17px] font-semibold ${bad ? 'text-alarm' : ''}`}>{l.name}</span>
                      <span className={`text-right font-display text-[19px] font-bold tabular-nums ${bad ? 'text-alarm line-through decoration-2' : ''}`}>{l.free ? 'free' : `GH¢${l.amount}`}</span>
                      {bad && <span className="font-display text-[19px] font-extrabold text-leaf tabular-nums">GH¢{bad.min}+</span>}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </div>

        {problems.length > 0 && (
          <div role="alert" className={`mt-3 flex gap-3 rounded-[20px] p-4 ${failed ? 'bg-alarm text-white' : 'bg-alarm-soft text-alarm'}`}>
            <AlertTriangle size={28} className="shrink-0" />
            <div className="flex flex-col gap-1">
              <span className="text-[18px] font-extrabold">{failed ? 'Order not sent' : 'Amount too small'}</span>
              {problems.map((x) => (
                <span key={`${x.pack}-${x.id}`} className="text-[16px] font-semibold">
                  You said GH¢{x.said} {ITEMS[x.id].name.toLowerCase()}{take.packs.length > 1 ? ` (pack ${x.pack + 1})` : ''}. The least is GH¢{x.min}.
                </span>
              ))}
              <span className="text-[16px] font-semibold">Record again and say GH¢{problems[0].min} or more.</span>
            </div>
          </div>
        )}

        {redo ? (
          <div className="mt-4 flex flex-col items-center gap-2 rounded-[24px] bg-white p-5 shadow-card">
            <RecordButton size={112} hint="Hold to record again" onDone={(secs, url) => { setRedo(false); onRerecord(secs, url) }} />
            <button type="button" onClick={() => setRedo(false)} className="min-h-12 text-[16px] font-bold text-ink-2">Keep the first one</button>
          </div>
        ) : (
          <button type="button" onClick={() => { stopPlayback(); feedback('tap'); setRedo(true) }} className="mt-3 flex min-h-16 w-full items-center justify-center gap-2 rounded-[20px] bg-white text-[18px] font-bold shadow-card ring-2 ring-inset ring-ink/10">
            <RotateCcw size={22} /> Record again
          </button>
        )}

        <div className="mt-6">
          <FulfilPicker value={choice} onChange={setChoice} fee={state.prices.delivery} />
        </div>
      </div>
      <div className="border-t border-cream-2 px-5 pt-3 pb-4">
        <BigButton tone="green" className="min-h-20 w-full text-[20px]" disabled={!fulfilReady(choice) || redo} onClick={send}>
          <Send size={24} /> {fulfilReady(choice) ? 'Send to Auntie' : 'Where will you be?'}
        </BigButton>
      </div>
    </div>
  )
}

/** Shown the moment a voice order reaches Auntie, so the customer knows it went through. */
export function OrderSent({ order, onDone }: { order: Order; onDone: () => void }) {
  return (
    <div className="flex h-full flex-col overflow-y-auto items-center bg-leaf px-6 pt-14 pb-6 text-center text-white">
      <span className="animate-pop flex h-28 w-28 items-center justify-center rounded-full bg-white text-leaf"><Check size={72} strokeWidth={3.5} /></span>
      <span className="mt-6 font-display text-[38px] font-extrabold leading-tight">Order sent</span>
      <span className="mt-2 text-[18px] font-semibold opacity-90">Your order was made successfully.</span>
      <div className="mt-8"><CopyId id={order.id} tone="light" /></div>
      <span className="mt-4 text-[17px] font-semibold opacity-90">
        {order.fulfil === 'delivery' ? `Delivery to ${order.address}` : 'Pickup at the stall'} • {fmtTime(order.pickup)}
      </span>
      <span className="mt-6 rounded-2xl bg-white/15 px-4 py-3 text-[16px] font-semibold">Auntie will check it and send you the total.</span>
      <BigButton tone="light" className="mt-auto w-full text-[20px] text-leaf!" onClick={onDone}>See my order</BigButton>
    </div>
  )
}

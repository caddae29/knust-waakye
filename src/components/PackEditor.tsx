import type { ReactNode } from 'react'
import { Check, Mic } from 'lucide-react'
import { GOING, ITEMS, ITEM_IDS, STEP, packHas, type GoingId, type ItemId, type Pack, type Prices } from '@/lib/data'
import { useStore } from '@/lib/store'
import { CediStepper, Chilli, FoodPhoto, feedback } from '@/lib/ui'

type Mode = 'customer' | 'auntie'

const label = (id: ItemId, p: Prices, mode: Mode): [string, string?] => {
  if (mode === 'auntie') {
    if (id === 'waakye' || GOING.includes(id as GoingId)) return [`¢${p[id as 'waakye']}+`]
    if (id === 'egg') return [`¢${p.egg}`]
    if (id === 'sausage') return [`¢${p.sausageSmall} / ¢${p.sausageBig}`]
    return ['Free']
  }
  if (id === 'waakye' || GOING.includes(id as GoingId)) return [`from GH¢${p[id as 'waakye']}`, 'say how much you want']
  if (id === 'egg') return [`GH¢${p.egg} each`]
  if (id === 'sausage') return [`small GH¢${p.sausageSmall}`, `big GH¢${p.sausageBig}`]
  return ['free', 'hot or mild']
}

/** Editing an item settles any voice doubt about it. */
const touch = (pk: Pack, id: ItemId): Pack =>
  pk.voice ? { ...pk, voice: { ...pk.voice, unclear: pk.voice.unclear.filter((x) => x !== id), refused: pk.voice.refused.filter((x) => x !== id), finished: pk.voice.finished } } : pk

export const subtotal = (pk: Pack, id: ItemId) => {
  if (id === 'waakye') return pk.waakye
  if (id === 'egg') return pk.eggs * pk.eggPrice
  if (id === 'sausage') return pk.sausage ? pk.sausage.qty * pk.sausagePrice[pk.sausage.size] : 0
  if (id === 'shito') return 0
  return pk.going[id] ?? 0
}

function Pill({ on, onClick, children, tone = 'ink' }: { on: boolean; onClick: () => void; children: ReactNode; tone?: 'ink' | 'red' }) {
  return (
    <button type="button" aria-pressed={on} onClick={() => { feedback('tap'); onClick() }} className={`flex min-h-16 flex-1 items-center justify-center gap-2 rounded-2xl px-3 text-[17px] font-extrabold ${on ? (tone === 'red' ? 'bg-alarm text-white' : 'bg-ink text-cream') : 'bg-white text-ink ring-2 ring-inset ring-cream-2'}`}>
      {children}
    </button>
  )
}

export function shitoMissing(packs: Pack[]) {
  return packs.some((p) => p.shito === 'unset')
}

export default function PackEditor({ pack, onChange, mode }: { pack: Pack; onChange: (p: Pack) => void; mode: Mode }) {
  const { state } = useStore()
  const { prices, finished } = state
  const set = (id: ItemId, patch: Partial<Pack>) => onChange(touch({ ...pack, ...patch }, id))
  const v = pack.voice

  return (
    <div className="flex flex-col gap-2">
      {ITEM_IDS.map((id) => {
        const isFinished = finished[id]
        const selected = packHas(pack, id)
        const heard = !!v?.heard.includes(id) && selected
        const refused = !!v?.refused.includes(id) && !selected
        const unclear = !!v?.unclear.includes(id)
        const wantedFinished = !!v?.finished.includes(id)
        const [l1, l2] = label(id, prices, mode)
        const sub = subtotal(pack, id)

        let control: ReactNode = null
        let extra: ReactNode = null
        if (!isFinished) {
          if (id === 'waakye') control = <CediStepper value={pack.waakye} min={prices.waakye} step={STEP.waakye} allowZero={false} onChange={(n) => set(id, { waakye: n })} />
          else if (GOING.includes(id as GoingId)) {
            const g = id as GoingId
            control = <CediStepper value={pack.going[g] ?? 0} min={prices[g]} step={STEP[g]} onChange={(n) => set(id, { going: { ...pack.going, [g]: n } })} />
          } else if (id === 'egg') control = <CediStepper prefix="×" value={pack.eggs} min={1} step={1} onChange={(n) => set(id, { eggs: n, eggPrice: pack.eggs === 0 ? prices.egg : pack.eggPrice })} />
          else if (id === 'sausage') {
            const s = pack.sausage
            const sp = s ? pack.sausagePrice : { small: prices.sausageSmall, big: prices.sausageBig }
            if (s) control = <CediStepper prefix="×" value={s.qty} min={1} step={1} onChange={(n) => set(id, { sausage: n === 0 ? null : { ...s, qty: n } })} />
            extra = (
              <div className="flex gap-2">
                {(['small', 'big'] as const).map((size) => (
                  <Pill key={size} on={s?.size === size} onClick={() => set(id, { sausage: { size, qty: s?.qty ?? 1 }, sausagePrice: sp })}>
                    {size.toUpperCase()} <span className="font-display tabular-nums">¢{sp[size]}</span>
                  </Pill>
                ))}
              </div>
            )
          } else if (id === 'shito') {
            control = (
              <button type="button" role="checkbox" aria-checked={pack.shito !== null} aria-label="Shito" onClick={() => { feedback('tap'); set(id, { shito: pack.shito === null ? 'unset' : null }) }} className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-[3px] ${pack.shito !== null ? 'border-leaf bg-leaf text-white' : 'border-ink-3 bg-white text-transparent'}`}>
                <Check size={36} strokeWidth={3.5} />
              </button>
            )
            if (pack.shito !== null)
              extra = (
                <div className={`flex gap-2 rounded-2xl ${pack.shito === 'unset' ? 'bg-amber-soft p-1.5 ring-2 ring-amber' : ''}`}>
                  <Pill tone="red" on={pack.shito === 'hot'} onClick={() => set(id, { shito: 'hot' })}><Chilli heat="hot" size={26} /> HOT</Pill>
                  <Pill on={pack.shito === 'mild'} onClick={() => set(id, { shito: 'mild' })}><Chilli heat="mild" size={26} /> MILD</Pill>
                </div>
              )
          }
        }

        return (
          <div
            key={id}
            className={`flex flex-col gap-2 rounded-[20px] p-2.5 transition-colors ${
              isFinished ? 'bg-ink/[0.05] opacity-70' : unclear ? 'bg-amber-soft ring-2 ring-amber' : selected ? 'bg-white shadow-card ring-2 ring-leaf' : 'bg-ink/[0.045]'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="relative shrink-0">
                <FoodPhoto src={ITEMS[id].img} alt={ITEMS[id].name} size={52} rounded="rounded-xl" refused={refused || wantedFinished || isFinished} />
                {!selected && !refused && !isFinished && !unclear && <span className="absolute inset-0 rounded-xl bg-cream/45" aria-hidden />}
                {heard && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-terra text-white ring-2 ring-white" aria-label="From the recording">
                    <Mic size={13} strokeWidth={3} />
                  </span>
                )}
                {unclear && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-amber font-display text-[18px] font-extrabold text-ink ring-2 ring-white" aria-label="Not clear, play the recording">?</span>
                )}
              </span>
              <div className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="flex items-baseline gap-1.5">
                  <span className={`truncate text-[18px] font-bold ${refused || wantedFinished ? 'text-alarm line-through decoration-2' : ''}`}>{ITEMS[id].name}</span>
                </span>
                {isFinished ? (
                  <span className="mt-0.5 text-[14px] font-extrabold tracking-wide text-ink">FINISHED</span>
                ) : refused ? (
                  <span className="mt-0.5 text-[14px] font-extrabold text-alarm">No</span>
                ) : selected && id !== 'shito' ? (
                  <span className="mt-0.5 font-display text-[18px] font-extrabold text-leaf tabular-nums">= ¢{sub}</span>
                ) : (
                  <>
                    <span className="mt-0.5 text-[14px] font-bold text-ink-2">{l1}</span>
                    {l2 && mode === 'customer' && <span className="text-[12px] font-medium text-ink-3">{l2}</span>}
                  </>
                )}
              </div>
              {control}
            </div>
            {extra}
          </div>
        )
      })}
    </div>
  )
}

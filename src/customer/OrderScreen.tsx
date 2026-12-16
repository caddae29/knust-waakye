import { useEffect, useState } from 'react'
import { AlertTriangle, ChevronRight, Moon, Plus, Repeat, Search, X } from 'lucide-react'
import { ITEMS, ITEM_IDS, cedi, firstName, newPack, orderTotal, packHas, packLines, repricePack, type Customer, type Fulfil, type GoingId, type ItemId, type Order, type Pack } from '@/lib/data'
import FulfilPicker, { fulfilReady, type FulfilChoice } from './FulfilPicker'
import RecordButton from './RecordButton'
import PackEditor, { shitoMissing } from '@/components/PackEditor'
import { isOpen, useStore } from '@/lib/store'
import { Avatar, BigButton, FoodPhoto, feedback, speak } from '@/lib/ui'

export const TIME_DEFAULT = 720

export interface Draft {
  packs: Pack[]
  pickup: number
  fulfil: Fulfil
  address?: string
  deliveryFee: number
}

const withoutItems = (p: Pack, ids: ItemId[]): Pack => {
  const next: Pack = { ...p, going: { ...p.going } }
  for (const id of ids) {
    if (id === 'egg') next.eggs = 0
    else if (id === 'sausage') next.sausage = null
    else if (id === 'shito') next.shito = null
    else delete next.going[id as GoingId]
  }
  return next
}

export default function OrderScreen({ customer, activeOrder, onDraft, onVoice, onTrack, onAccount, onStatus }: {
  customer: Customer
  activeOrder: Order | undefined
  onDraft: (d: Draft) => void
  onVoice: (secs: number, url: string | null) => void
  onTrack: () => void
  onAccount: () => void
  onStatus: () => void
}) {
  const { state } = useStore()
  const [packs, setPacks] = useState<Pack[]>(() => [newPack(state.prices)])
  const [active, setActive] = useState(0)
  const [choice, setChoice] = useState<FulfilChoice>({ fulfil: 'pickup', address: customer.address ?? '', time: TIME_DEFAULT })
  const open = isOpen(state)
  const a = Math.min(active, packs.length - 1)
  const fee = choice.fulfil === 'delivery' ? state.prices.delivery : 0
  const draftOf = (ps: Pack[]): Draft => ({ packs: ps, pickup: choice.time, fulfil: choice.fulfil, address: choice.fulfil === 'delivery' ? choice.address.trim() : undefined, deliveryFee: fee })

  useEffect(() => {
    if (!open) speak('Auntie is full today. Thank you. Come again tomorrow.')
  }, [open])


  // Saved usual, re-priced to today's list; finished items are named, never dropped silently.
  const usual = customer.usual?.map((p) => repricePack(p, state.prices))
  const usualGone = usual ? ITEM_IDS.filter((i) => i !== 'waakye' && state.finished[i] && usual.some((p) => packHas(p, i))) : []
  const usualReady = usual?.map((p) => withoutItems(p, usualGone))
  const total = orderTotal({ packs, deliveryFee: fee })
  const canGo = !shitoMissing(packs) && fulfilReady(choice)

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      <div className="flex items-center justify-between px-4 pt-3">
        <button type="button" onClick={onAccount} aria-label="Account" className="rounded-full"><Avatar customer={customer} size={48} /></button>
        <button type="button" onClick={onTrack} className="flex min-h-12 items-center gap-2 rounded-full bg-white px-4 text-[15px] font-bold shadow-card">
          <Search size={18} strokeWidth={2.75} /> TRACK MY ORDER
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-5">
        <h1 className="font-display text-[28px] font-extrabold leading-tight">Hello{customer.name ? `, ${firstName(customer.name)}` : ''}</h1>

        {activeOrder && (
          <button type="button" onClick={onStatus} className={`mt-4 flex w-full items-center gap-3 rounded-[20px] p-4 text-left shadow-card ${activeOrder.status === 'ready' ? 'bg-leaf text-white' : activeOrder.status === 'cooking' ? 'bg-amber-soft' : 'bg-white'}`}>
            <span className="font-display text-[40px] font-extrabold leading-none tabular-nums">{activeOrder.code}</span>
            <span className="text-[20px] font-bold">{activeOrder.status === 'ready' ? 'Ready, come now' : activeOrder.status === 'cooking' ? (activeOrder.payChosen ? 'Packing' : 'Confirmed, pay now') : 'Sent to Auntie'}</span>
            <ChevronRight size={28} className="ml-auto" />
          </button>
        )}

        {!open ? (
          <div className="mt-6 flex flex-col items-center gap-3 rounded-[24px] bg-ink p-8 text-center text-cream">
            <Moon size={48} className="text-amber" />
            <span className="font-display text-[28px] font-extrabold">Auntie is full today</span>
            <span className="text-[16px] text-cream/70">Come again tomorrow</span>
          </div>
        ) : (
          <>
            {usual && usualReady && (
              <div className="mt-4 overflow-hidden rounded-[24px] bg-terra text-white shadow-card">
                <button type="button" disabled={usualGone.length > 0} onClick={() => { feedback('ok'); onDraft(draftOf(usualReady)) }} className="flex w-full items-center gap-3 p-3 pr-4 text-left active:bg-terra-deep disabled:cursor-default">
                  <FoodPhoto src={ITEMS.waakye.img} alt="Waakye" size={72} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex items-center gap-2 text-[19px] font-extrabold"><Repeat size={20} strokeWidth={3} /> ORDER MY USUAL</span>
                    <span className="text-[14px] font-semibold text-white/85">
                      {usual.length} pack{usual.length > 1 ? 's' : ''} • {packLines(usual[0]).slice(1).map((l) => l.name.toLowerCase()).join(', ') || 'plain'}
                    </span>
                  </div>
                  <span className="font-display text-[24px] font-extrabold tabular-nums">{cedi(orderTotal({ packs: usualReady }))}</span>
                </button>
                {usualGone.length > 0 && (
                  <div className="flex flex-col gap-2 bg-amber-soft p-3 text-ink">
                    <span className="flex items-center gap-2 text-[17px] font-bold"><AlertTriangle size={22} /> {usualGone.map((i) => ITEMS[i].name).join(', ')} finished today</span>
                    <BigButton tone="ink" className="w-full" onClick={() => onDraft(draftOf(usualReady))}>
                      Continue without {usualGone.map((i) => ITEMS[i].name.toLowerCase()).join(', ')}
                    </BigButton>
                  </div>
                )}
              </div>
            )}

            {/* Speak the order: the main route */}
            <div className="mt-6 flex flex-col items-center gap-3">
              <RecordButton onDone={onVoice} />
              <p className="max-w-[300px] text-center text-[18px] font-semibold leading-snug">Say how many packs, and how many cedis of each thing.</p>
            </div>

            {/* Every price, visible by scrolling; the same rows are the tap controls */}
            <div className="mt-6 flex items-center gap-2">
              {packs.map((_, i) => (
                <button key={i} type="button" aria-pressed={i === a} onClick={() => setActive(i)} className={`flex min-h-14 items-center gap-1 rounded-2xl pr-2 pl-4 text-[16px] font-extrabold ${i === a ? 'bg-ink text-cream' : 'bg-white text-ink shadow-card'}`}>
                  Pack {i + 1}
                  {packs.length > 1 && i === a ? (
                    <span role="button" tabIndex={0} aria-label={`Remove pack ${i + 1}`} onClick={(e) => { e.stopPropagation(); setPacks((ps) => ps.filter((_, j) => j !== i)); setActive(0) }} className="flex h-10 w-10 items-center justify-center"><X size={18} /></span>
                  ) : <span className="w-2" />}
                </button>
              ))}
              <button type="button" aria-label="Add a pack" onClick={() => { feedback('tap'); setPacks((ps) => [...ps, newPack(state.prices)]); setActive(packs.length) }} className="flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-dashed border-ink/25">
                <Plus size={24} />
              </button>
            </div>
            <div className="mt-3">
              <PackEditor mode="customer" pack={packs[a]} onChange={(np) => setPacks((ps) => ps.map((x, j) => (j === a ? np : x)))} />
            </div>

            <div className="mt-5">
              <FulfilPicker value={choice} onChange={setChoice} fee={state.prices.delivery} />
            </div>
          </>
        )}
      </div>

      {open && (
        <div className="border-t border-cream-2 bg-cream px-4 pt-2 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex flex-col">
              <span className="text-[14px] font-bold text-ink-3">Total{packs.length > 1 ? ` • ${packs.length} packs` : ''}{fee ? ' • delivery' : ''}</span>
              <span className="font-display text-[44px] font-extrabold leading-none tabular-nums">{cedi(total)}</span>
            </div>
            <BigButton tone="ink" className="ml-auto flex-1 text-[19px]" disabled={!canGo} onClick={() => onDraft(draftOf(packs))}>
              {shitoMissing(packs) ? 'Hot or mild?' : !fulfilReady(choice) ? 'Where to?' : 'Continue'}
            </BigButton>
          </div>
        </div>
      )}
    </div>
  )
}

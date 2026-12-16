import { useState } from 'react'
import { ArrowLeft, Bike, Camera, Minus, Plus, Trash2, X } from 'lucide-react'
import { ITEMS, ITEM_IDS, STEP, type ItemId, type Prices } from '@/lib/data'
import { shrinkImage } from '@/lib/images'
import { removeItemPhoto, renameItem, uploadItemPhoto } from '@/lib/remote'
import { useStore } from '@/lib/store'
import { BigButton, FoodPhoto, feedback } from '@/lib/ui'

const NAME_MAX = 40

/** Plain words for upload and save failures. */
function photoError(e: unknown) {
  const text = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : ''
  const lower = text.toLowerCase()
  if (lower.includes('row-level security') || lower.includes('unauthorized') || lower.includes('403')) return "Only Auntie's account can change items. Sign in again on Auntie's phone."
  if (lower.includes('bucket not found')) return 'Photo storage is not set up yet. Run 003_item_photos.sql in Supabase.'
  if (lower.includes('exceeded the maximum') || lower.includes('too large')) return 'That photo is too big. Choose a smaller one.'
  if (lower.includes('failed to fetch') || lower.includes('network')) return 'No connection. Check the internet and try again.'
  return text || 'Something went wrong. Try again.'
}

/** Change an item's photo or name. Removing the photo brings back the built-in picture. */
function ItemSheet({ id, onClose }: { id: ItemId; onClose: () => void }) {
  const { dispatch } = useStore()
  const item = ITEMS[id]
  const [name, setName] = useState(item.name)
  const [busy, setBusy] = useState<null | 'photo' | 'remove' | 'name'>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  const act = async (kind: 'photo' | 'remove' | 'name', fn: () => Promise<void>, done: string) => {
    setBusy(kind)
    setNote(null)
    try {
      await fn()
      dispatch({ type: 'menu' })
      feedback('ok')
      setNote({ ok: true, text: done })
    } catch (e) {
      feedback('error')
      setNote({ ok: false, text: photoError(e) })
    } finally {
      setBusy(null)
    }
  }

  const pick = (file: File | undefined) => {
    if (!file) return
    void act('photo', async () => uploadItemPhoto(id, await shrinkImage(file)), 'Photo saved. Customers see it now.')
  }

  const cleanName = name.trim()
  const nameChanged = cleanName !== item.name && cleanName.length > 0

  return (
    <div className="absolute inset-0 z-30 flex flex-col justify-end bg-ink/40" onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="item-sheet-title" className="animate-slide-up max-h-full overflow-y-auto rounded-t-[28px] bg-cream p-5 pb-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <h2 id="item-sheet-title" className="flex-1 font-display text-[26px] font-extrabold">{item.name}</h2>
          <button type="button" onClick={onClose} disabled={!!busy} aria-label="Close" className="flex h-14 w-14 items-center justify-center rounded-full bg-white"><X size={26} /></button>
        </div>

        <div className="mt-4 flex items-center gap-4">
          <FoodPhoto src={item.img} alt={item.name} size={120} rounded="rounded-[22px]" />
          <span className="text-[15px] font-semibold text-ink-3">{item.photo ? 'Your photo' : 'Built-in picture'}</span>
        </div>

        <label className={`mt-4 flex min-h-16 w-full cursor-pointer items-center justify-center gap-3 rounded-[20px] bg-terra px-5 text-[18px] font-bold text-white ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          <Camera size={24} /> {busy === 'photo' ? 'Uploading…' : item.photo ? 'Change photo' : 'Take or choose photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/*" className="sr-only" disabled={!!busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
        </label>

        {item.photo && !confirmRemove && (
          <button type="button" disabled={!!busy} onClick={() => setConfirmRemove(true)} className="mt-2 flex min-h-14 w-full items-center justify-center gap-2 rounded-[20px] bg-white text-[17px] font-bold text-alarm">
            <Trash2 size={22} /> Remove photo
          </button>
        )}
        {item.photo && confirmRemove && (
          <div role="alertdialog" aria-labelledby="remove-photo-q" className="mt-2 rounded-[20px] bg-white p-4">
            <p id="remove-photo-q" className="text-[17px] font-bold">Remove this photo?</p>
            <p className="mt-1 text-[15px] text-ink-2">The built-in picture will show instead.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <BigButton tone="light" disabled={!!busy} onClick={() => setConfirmRemove(false)}>Cancel</BigButton>
              <BigButton tone="terra" disabled={!!busy} onClick={() => void act('remove', () => removeItemPhoto(id), 'Photo removed.').then(() => setConfirmRemove(false))}>
                {busy === 'remove' ? 'Removing…' : 'Remove'}
              </BigButton>
            </div>
          </div>
        )}

        <form className="mt-5 flex flex-col" onSubmit={(e) => { e.preventDefault(); if (nameChanged && !busy) void act('name', () => renameItem(id, cleanName), 'Name saved.') }}>
          <label htmlFor="item-name" className="text-[15px] font-bold text-ink-2">Name</label>
          <div className="mt-1.5 flex gap-2">
            <input id="item-name" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} className="min-h-14 min-w-0 flex-1 rounded-[16px] bg-white px-4 text-[18px] font-bold outline-none ring-2 ring-terra" />
            <BigButton tone="terra" type="submit" disabled={!nameChanged || !!busy}>{busy === 'name' ? 'Saving…' : 'Save'}</BigButton>
          </div>
        </form>

        {note && <p role={note.ok ? 'status' : 'alert'} className={`mt-3 px-1 text-[15px] font-semibold ${note.ok ? 'text-leaf' : 'text-alarm'}`}>{note.text}</p>}
      </div>
    </div>
  )
}

function PriceStepper({ k, label }: { k: keyof Prices; label?: string }) {
  const { state, dispatch } = useStore()
  const v = state.prices[k]
  // Waakye, Beef and Wele are sold in ¢5 steps, so their lowest price moves in ¢5 too (the database needs multiples of 5).
  const step = (STEP as Record<string, number>)[k] ?? 1
  const down = Math.ceil(v / step) * step - step
  const up = Math.floor(v / step) * step + step
  return (
    <div className="flex items-center">
      {label && <span className="mr-1.5 w-11 text-[14px] font-extrabold text-ink-2 uppercase">{label}</span>}
      <button type="button" aria-label={`Lower price by ¢${step}`} disabled={down < step} onClick={() => { feedback('tap'); dispatch({ type: 'setPrice', key: k, value: down }) }} className="flex h-16 w-14 items-center justify-center rounded-l-2xl bg-cream-2 disabled:opacity-35"><Minus size={24} strokeWidth={3} /></button>
      <span className="flex h-16 w-[58px] items-center justify-center bg-white font-display text-[22px] font-extrabold tabular-nums ring-2 ring-inset ring-cream-2">¢{v}</span>
      <button type="button" aria-label={`Raise price by ¢${step}`} onClick={() => { feedback('tap'); dispatch({ type: 'setPrice', key: k, value: up }) }} className="flex h-16 w-14 items-center justify-center rounded-r-2xl bg-ink text-cream"><Plus size={24} strokeWidth={3} /></button>
    </div>
  )
}

export function FinishedToggle({ id }: { id: ItemId }) {
  const { state, dispatch } = useStore()
  const on = state.finished[id]
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={`${ITEMS[id].name} finished`} onClick={() => { feedback(on ? 'ok' : 'error'); dispatch({ type: 'toggleFinished', id }) }} className={`flex h-16 w-[84px] shrink-0 items-center justify-center rounded-2xl text-[13px] font-extrabold tracking-wide ${on ? 'bg-alarm text-white' : 'bg-white text-ink-3 ring-2 ring-inset ring-cream-2'}`}>
      FINISHED
    </button>
  )
}

/** One row per item: photo (tap to change photo or name), price stepper, FINISHED toggle. Prices apply to new orders only. */
export default function Items({ onBack }: { onBack: () => void }) {
  const { state } = useStore()
  const [editing, setEditing] = useState<ItemId | null>(null)
  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-cream">
      <div className="flex items-center gap-3 px-4 pt-3 pb-2">
        <button type="button" onClick={onBack} aria-label="Back" className="flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-card"><ArrowLeft size={30} strokeWidth={2.5} /></button>
        <span className="font-display text-[28px] font-extrabold">Items</span>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-6">
        <div className="flex flex-col gap-2">
          {ITEM_IDS.map((id) => {
            const fin = state.finished[id]
            return (
              <div key={id} className={`flex flex-col gap-2 rounded-[20px] bg-white p-3 shadow-card ${id === 'waakye' ? 'ring-2 ring-terra' : ''}`}>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => setEditing(id)} aria-label={`Change photo or name of ${ITEMS[id].name}`} className="relative shrink-0 rounded-xl">
                    <FoodPhoto src={ITEMS[id].img} alt={ITEMS[id].name} size={52} rounded="rounded-xl" refused={fin} />
                    <span className="absolute -right-1.5 -bottom-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-cream ring-2 ring-white"><Camera size={13} /></span>
                  </button>
                  <span className="flex-1 text-[19px] font-bold">{ITEMS[id].name}</span>
                  <FinishedToggle id={id} />
                </div>
                <div className="flex justify-end">
                  {id === 'sausage' ? (
                    <div className="flex flex-col items-end gap-2">
                      <PriceStepper k="sausageSmall" label="Small" />
                      <PriceStepper k="sausageBig" label="Big" />
                    </div>
                  ) : id === 'shito' ? (
                    <span className="flex h-16 items-center pr-2 text-[19px] font-bold text-ink-2">Free</span>
                  ) : (
                    <PriceStepper k={id} />
                  )}
                </div>
              </div>
            )
          })}
          <div className="flex items-center gap-3 rounded-[20px] bg-white p-3 shadow-card">
            <span className="flex h-[52px] w-[52px] items-center justify-center rounded-xl bg-terra-soft text-terra-deep"><Bike size={28} /></span>
            <span className="flex-1 text-[19px] font-bold">Delivery</span>
            <PriceStepper k="delivery" />
          </div>
        </div>
      </div>
      {editing && <ItemSheet key={editing} id={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

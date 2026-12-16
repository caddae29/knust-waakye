import { Bike, Store } from 'lucide-react'
import { PLACES, TIME_SLOTS, fmtTime, type Fulfil } from '@/lib/data'
import { feedback } from '@/lib/ui'

export interface FulfilChoice {
  fulfil: Fulfil
  address: string
  time: number
}

export const fulfilReady = (c: FulfilChoice) => c.fulfil === 'pickup' || c.address.trim().length >= 3

/** Pickup at the stall or delivery to where the customer will be, plus the time for either. */
export default function FulfilPicker({ value, onChange, fee }: { value: FulfilChoice; onChange: (v: FulfilChoice) => void; fee: number }) {
  const set = (patch: Partial<FulfilChoice>) => onChange({ ...value, ...patch })
  const delivery = value.fulfil === 'delivery'
  const tile = (on: boolean) => `flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-[20px] font-bold transition-colors ${on ? 'bg-ink text-cream' : 'bg-white text-ink shadow-card'}`

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={!delivery} onClick={() => { feedback('tap'); set({ fulfil: 'pickup' }) }} className={tile(!delivery)}>
          <span className="flex items-center gap-2 text-[19px]"><Store size={24} /> Pickup</span>
          <span className="text-[13px] font-semibold opacity-75">At the stall</span>
        </button>
        <button type="button" aria-pressed={delivery} onClick={() => { feedback('tap'); set({ fulfil: 'delivery' }) }} className={tile(delivery)}>
          <span className="flex items-center gap-2 text-[19px]"><Bike size={24} /> Delivery</span>
          <span className="text-[13px] font-semibold opacity-75">+GH¢{fee}</span>
        </button>
      </div>

      {delivery && (
        <div className="flex flex-col gap-2 rounded-[20px] bg-white p-3 shadow-card">
          <label htmlFor="delivery-address" className="text-[15px] font-bold text-ink-2">Where will you be?</label>
          <input
            id="delivery-address"
            value={value.address}
            onChange={(e) => set({ address: e.target.value })}
            placeholder="Hostel, room or landmark"
            className="min-h-16 rounded-2xl bg-cream px-4 text-[19px] font-semibold outline-none ring-2 ring-transparent focus:ring-terra placeholder:text-ink-3"
          />
          <div className="flex flex-wrap gap-2">
            {PLACES.map((p) => {
              const on = value.address.startsWith(p)
              return (
                <button key={p} type="button" aria-pressed={on} onClick={() => { feedback('tap'); set({ address: on ? value.address : `${p}, ` }) }} className={`min-h-12 rounded-full px-4 text-[15px] font-bold ${on ? 'bg-terra text-white' : 'bg-cream-2 text-ink'}`}>
                  {p}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <span className="mt-1 text-[15px] font-bold text-ink-2">{delivery ? 'Delivery time' : 'Pickup time'}</span>
      <div className="grid grid-cols-5 gap-1.5">
        {TIME_SLOTS.map((t) => (
          <button key={t} type="button" aria-pressed={value.time === t} onClick={() => { feedback('tap'); set({ time: t }) }} className={`min-h-16 rounded-2xl font-display text-[18px] font-extrabold tabular-nums ${value.time === t ? 'bg-ink text-cream' : 'bg-white shadow-card'}`}>
            {fmtTime(t)}
          </button>
        ))}
      </div>
    </div>
  )
}

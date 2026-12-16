import { Bike } from 'lucide-react'
import { ITEMS, packLines, packTotal, type Pack } from '@/lib/data'
import { FoodPhoto } from '@/lib/ui'

/** Customer receipt lines: photo, name, price right-aligned so figures read straight down. */
export default function ReceiptLines({ packs, deliveryFee = 0 }: { packs: Pack[]; deliveryFee?: number }) {
  const multi = packs.length > 1
  return (
    <div className="flex flex-col gap-4">
      {packs.map((p, i) => (
        <div key={i} className="flex flex-col gap-2">
          {multi && (
            <div className="flex items-baseline justify-between border-b-2 border-ink/10 pb-1">
              <span className="text-[14px] font-extrabold tracking-[0.12em] text-ink-2 uppercase">Pack {i + 1}</span>
              <span className="font-display text-[17px] font-extrabold tabular-nums text-ink-2">GH¢{packTotal(p)}</span>
            </div>
          )}
          {packLines(p).map((l) => (
            <div key={l.id} className="flex items-center gap-3">
              <FoodPhoto src={ITEMS[l.id].img} alt="" size={36} rounded="rounded-lg" />
              <span className="flex-1 text-[17px] font-semibold">{l.name}</span>
              <span className="w-[76px] text-right font-display text-[19px] font-bold tabular-nums">{l.free ? 'free' : `GH¢${l.amount}`}</span>
            </div>
          ))}
        </div>
      ))}
      {deliveryFee > 0 && (
        <div className="flex items-center gap-3 border-t-2 border-ink/10 pt-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-cream-2"><Bike size={20} /></span>
          <span className="flex-1 text-[17px] font-semibold">Delivery</span>
          <span className="w-[76px] text-right font-display text-[19px] font-bold tabular-nums">GH¢{deliveryFee}</span>
        </div>
      )}
    </div>
  )
}

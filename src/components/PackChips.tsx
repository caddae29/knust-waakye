import { ITEMS, packLines, type Pack } from '@/lib/data'
import { Chilli, FoodPhoto } from '@/lib/ui'

/** Auntie's format: photos with cedi amounts in large digits; refused and finished items struck in red. */
export default function PackChips({ pack, photo = 44, big = false }: { pack: Pack; photo?: number; big?: boolean }) {
  const lines = packLines(pack)
  const struck = [...(pack.voice?.refused ?? []), ...(pack.voice?.finished ?? [])]
  const num = big ? 'text-[28px]' : 'text-[22px]'
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      {lines.map((l) =>
        l.id === 'shito' ? (
          <span key={l.id} className="flex items-center">
            <Chilli heat={pack.shito as 'hot' | 'mild'} size={big ? 40 : 34} />
          </span>
        ) : (
          <span key={l.id} className="flex items-center gap-1.5">
            <FoodPhoto src={ITEMS[l.id].img} alt={ITEMS[l.id].name} size={l.id === 'waakye' ? photo + 8 : photo} rounded="rounded-xl" />
            <span className={`font-display font-extrabold leading-none tabular-nums ${num}`}>{l.tag ?? `¢${l.amount}`}</span>
          </span>
        ),
      )}
      {struck.map((id) => (
        <span key={`x-${id}`} className="flex items-center gap-1">
          <FoodPhoto src={ITEMS[id].img} alt={`No ${ITEMS[id].name}`} size={Math.round(photo * 0.8)} refused rounded="rounded-xl" />
          {pack.voice?.finished.includes(id) && <span className="text-[11px] font-extrabold text-alarm">FINISHED</span>}
        </span>
      ))}
    </div>
  )
}

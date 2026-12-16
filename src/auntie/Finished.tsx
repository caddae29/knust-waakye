import { Minus, Plus, Sunrise } from 'lucide-react'
import { ITEMS, ITEM_IDS, fmtTime } from '@/lib/data'
import { useStore } from '@/lib/store'
import { feedback } from '@/lib/ui'

/** Full-screen grid: one tap greys a tile and writes FINISHED across it; one tap brings it back. */
export default function Finished({ setUndo }: { setUndo: (u: { label: string; undo: () => void } | null) => void }) {
  const { state, dispatch } = useStore()
  return (
    <div className="flex flex-col gap-4 px-4 pt-3 pb-6">
      <div className="flex items-center justify-between">
        <span className="font-display text-[30px] font-extrabold">Finished</span>
        <div className="flex items-center gap-1 rounded-full bg-white p-1 shadow-card">
          <Sunrise size={22} className="ml-2 text-amber" aria-label="Back each morning at" />
          <button type="button" aria-label="Earlier" onClick={() => dispatch({ type: 'setResetAt', value: state.resetAt - 30 })} className="flex h-14 w-12 items-center justify-center rounded-full"><Minus size={20} strokeWidth={3} /></button>
          <span className="font-display text-[20px] font-extrabold tabular-nums">{fmtTime(state.resetAt)}</span>
          <button type="button" aria-label="Later" onClick={() => dispatch({ type: 'setResetAt', value: state.resetAt + 30 })} className="flex h-14 w-12 items-center justify-center rounded-full"><Plus size={20} strokeWidth={3} /></button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {ITEM_IDS.map((id) => {
          const on = state.finished[id]
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                const prev = state.finished
                feedback(on ? 'ok' : 'error')
                dispatch({ type: 'toggleFinished', id })
                setUndo({ label: `${ITEMS[id].name} ${on ? 'back' : 'finished'}`, undo: () => dispatch({ type: 'restore', finished: prev }) })
              }}
              className={`relative flex flex-col overflow-hidden rounded-[22px] bg-white text-left shadow-card transition-transform active:scale-[0.97] ${id === 'waakye' ? 'col-span-2' : ''} ${on ? 'ring-4 ring-alarm' : ''}`}
            >
              <img src={ITEMS[id].img} alt="" className={`w-full object-cover transition ${id === 'waakye' ? 'h-36' : 'h-28'} ${on ? 'opacity-40 grayscale' : ''}`} draggable={false} />
              <span className={`px-3 py-3 text-[20px] font-bold ${on ? 'text-ink-3' : ''}`}>{ITEMS[id].name}</span>
              {on && (
                <span className="pointer-events-none absolute inset-x-0 top-[38%] -rotate-12 bg-alarm py-1.5 text-center font-display text-[22px] font-extrabold tracking-[0.1em] text-white shadow">FINISHED</span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}

import { useApp } from '../lib/store'
import { addDays, toDateInput } from '../lib/util'

export interface Range { from: string; to: string; preset: string; reps: string[] }
const presets: [string, string, () => [Date, Date]][] = [
  ['month', 'החודש', () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), 1), n] }],
  ['prev', 'חודש קודם', () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth() - 1, 1), new Date(n.getFullYear(), n.getMonth(), 0)] }],
  ['30', '30 יום', () => [addDays(new Date(), -29), new Date()]],
  ['90', '90 יום', () => [addDays(new Date(), -89), new Date()]],
  ['year', 'השנה', () => [new Date(new Date().getFullYear(), 0, 1), new Date()]],
]
export const initialRange = (preset = 'month'): Range => {
  const [f, t] = presets.find((p) => p[0] === preset)![2]()
  return { from: toDateInput(f), to: toDateInput(t), preset, reps: [] }
}
export const rangeIso = (r: Range) => ({ from: new Date(r.from + 'T00:00:00').toISOString(), to: new Date(r.to + 'T23:59:59.999').toISOString() })

/** מסנן תקופה + נציגים (אחד, כמה, כולם) */
export default function RangeBar({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const { lookups, isManager } = useApp()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="seg">
        {presets.map(([k, l, fn]) => <button key={k} data-on={value.preset === k} onClick={() => { const [f, t] = fn(); onChange({ ...value, preset: k, from: toDateInput(f), to: toDateInput(t) }) }}>{l}</button>)}
      </div>
      <input type="date" aria-label="מתאריך" className="field !w-auto !py-1.5 text-xs" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value, preset: '' })} />
      <input type="date" aria-label="עד תאריך" className="field !w-auto !py-1.5 text-xs" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value, preset: '' })} />
      {isManager && (
        <div className="flex flex-wrap items-center gap-1">
          <button onClick={() => onChange({ ...value, reps: [] })} className={`rounded-full border px-2.5 py-1 text-xs ${value.reps.length === 0 ? 'border-ink bg-ink text-white' : 'border-line bg-white text-slate-600'}`}>כל הנציגים</button>
          {lookups.users.filter((u) => u.is_active).map((u) => {
            const on = value.reps.includes(u.id)
            return <button key={u.id} onClick={() => onChange({ ...value, reps: on ? value.reps.filter((x) => x !== u.id) : [...value.reps, u.id] })}
              className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand-soft font-medium text-brand' : 'border-line bg-white text-slate-600'}`}>{u.full_name}</button>
          })}
        </div>
      )}
    </div>
  )
}

import { tx } from '../lib/i18n'
import { useApp } from '../lib/store'
import { addDays, toDateInput } from '../lib/util'

export interface Range { from: string; to: string; preset: string; reps: string[] }
const presets: [string, string, () => [Date, Date]][] = [
  ['month', tx('החודש'), () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth(), 1), n] }],
  ['prev', tx('חודש קודם'), () => { const n = new Date(); return [new Date(n.getFullYear(), n.getMonth() - 1, 1), new Date(n.getFullYear(), n.getMonth(), 0)] }],
  ['30', tx('30 יום'), () => [addDays(new Date(), -29), new Date()]],
  ['90', tx('90 יום'), () => [addDays(new Date(), -89), new Date()]],
  ['quarter', tx('רבעון נוכחי'), () => { const n = new Date(); return [new Date(n.getFullYear(), Math.floor(n.getMonth() / 3) * 3, 1), n] }],
  ['pquarter', tx('רבעון קודם'), () => { const n = new Date(); const q = Math.floor(n.getMonth() / 3) * 3; return [new Date(n.getFullYear(), q - 3, 1), new Date(n.getFullYear(), q, 0)] }],
  ['year', tx('השנה'), () => [new Date(new Date().getFullYear(), 0, 1), new Date()]],
  ['all', tx('כל הזמן'), () => [new Date(2015, 0, 1), new Date()]],
  ['pyear', tx('שנה קודמת'), () => { const y = new Date().getFullYear() - 1; return [new Date(y, 0, 1), new Date(y, 11, 31)] }],
]
export const initialRange = (preset = 'month'): Range => {
  const [f, t] = presets.find((p) => p[0] === preset)![2]()
  return { from: toDateInput(f), to: toDateInput(t), preset, reps: [] }
}
export const rangeIso = (r: Range) => ({ from: new Date(r.from + 'T00:00:00').toISOString(), to: new Date(r.to + 'T23:59:59.999').toISOString() })

/** מסנן תקופה + נציגים (אחד, כמה, כולם) */
export default function RangeBar({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const { lookups, isManager } = useApp()
  // כמו ב-Bmby: בחירת תקופה ברשימה, תאריכים, ועיגולי נציגים עם ראשי תיבות
  const initials = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('')
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={tx('תקופה')} className="field !w-auto min-w-36 !py-1.5" value={value.preset} onChange={(e) => { const p = presets.find((x) => x[0] === e.target.value); if (!p) return; const [f, t] = p[2](); onChange({ ...value, preset: p[0], from: toDateInput(f), to: toDateInput(t) }) }}>
        {value.preset === '' && <option value="">{tx('טווח מותאם')}</option>}
        {presets.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      <input type="date" aria-label={tx('מתאריך')} className="field !w-auto !py-1.5 text-xs" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value, preset: '' })} />
      <input type="date" aria-label={tx('עד תאריך')} className="field !w-auto !py-1.5 text-xs" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value, preset: '' })} />
      {isManager && (
        <div className="flex flex-wrap items-center gap-1">
          <button onClick={() => onChange({ ...value, reps: [] })} title={tx('כל הנציגים')} aria-pressed={value.reps.length === 0}
            className={`h-8 rounded-full border px-3 text-xs font-semibold ${value.reps.length === 0 ? 'border-brand bg-brand text-white' : 'border-[#c9d1da] bg-white text-[#5b6770]'}`}>{tx('הכל')}</button>
          {lookups.users.filter((u) => u.is_active).map((u) => {
            const on = value.reps.includes(u.id)
            return <button key={u.id} title={u.full_name} aria-label={u.full_name} aria-pressed={on} onClick={() => onChange({ ...value, reps: on ? value.reps.filter((x) => x !== u.id) : [...value.reps, u.id] })}
              className={`flex h-8 w-8 items-center justify-center rounded-full border text-[0.85rem] font-semibold ${on ? 'border-brand bg-brand text-white' : 'border-[#c9d1da] bg-white text-[#5b6770] hover:border-brand'}`}>{initials(u.full_name)}</button>
          })}
        </div>
      )}
    </div>
  )
}

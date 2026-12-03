import { tx } from '../lib/i18n'
import { useMemo } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useApp } from '../lib/store'
import type { CalcLine, CalcModel, Project } from '../lib/types'
import { quote, resolveCalc } from '../lib/quote'
import { eur } from './charts'

/** הפרמטרים שחלים על פרויקט: של הפרויקט אם הוגדרו, אחרת של החברה */
export function useCalc(project?: Pick<Project, 'calc'> | null): CalcModel {
  const { account } = useApp()
  const a = account.settings?.calc, p = project?.calc
  return useMemo(() => resolveCalc(a, p), [a, p])
}

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))

/** עורך הפרמטרים: עלויות רכישה, הוצאות השכרה קצרה וארוכה. כל שורה אפשר לכבות, לשנות או למחוק, ואפשר להוסיף שורות.
 *  למטה דוגמה חיה על דירה לדוגמה, כדי שיהיה ברור מה המספרים עושים. */
export default function CalcModelEditor({ value, onChange, disabled }: { value: CalcModel; onChange: (m: CalcModel) => void; disabled?: boolean }) {
  const v = value
  const sample = quote({ list_price: 150000, sqm: 50, rent: { mode: 'short', short: { mid: { night: 70, occ: 80 } }, long: { monthly: 700 } } }, v)
  const mid = sample.scenarios[0]
  return (
    <fieldset disabled={disabled} className="space-y-6">
      <Section title={tx('עלויות רכישה')} about={tx('משולמות בקנייה. אחוז מחושב משווי הנכס נטו; אפשר גם סכום קבוע או סכום למ"ר ברוטו.')}>
        <Lines lines={v.purchase} set={(purchase) => onChange({ ...v, purchase })} vat kinds={[['pct', tx('% משווי הנכס')], ['fixed', tx('סכום קבוע (€)')], ['per_sqm', tx('€ למ"ר ברוטו')]]} add={tx('הוספת עלות רכישה')} />
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-700">
          <label className="flex items-center gap-2">{tx('מע"מ')}<Num value={v.vat_pct} onChange={(x) => onChange({ ...v, vat_pct: x })} suffix="%" /></label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={v.price_includes_costs} onChange={(e) => onChange({ ...v, price_includes_costs: e.target.checked })} />{tx('המחיר במלאי הוא מחיר סופי שכולל את עלויות הרכישה')}</label>
        </div>
      </Section>

      <Section title={tx('השכרה לטווח קצר')} about={tx('הוצאות שיורדות מההכנסה השנתית: אחוז מההכנסה ברוטו או סכום קבוע לשנה. בלי ניהול? מכבים את השורה.')}>
        <Lines lines={v.short.lines} set={(lines) => onChange({ ...v, short: { ...v.short, lines } })} kinds={[['pct', tx('% מההכנסה')], ['fixed', tx('€ לשנה')]]} add={tx('הוספת הוצאה')} />
        <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">{tx('ימי פעילות בשנה')}<Num value={v.short.days} onChange={(x) => onChange({ ...v, short: { ...v.short, days: x } })} /></label>
      </Section>

      <Section title={tx('השכרה לטווח ארוך')} about={tx('הוצאות שיורדות משכר הדירה השנתי.')}>
        <Lines lines={v.long.lines} set={(lines) => onChange({ ...v, long: { lines } })} kinds={[['pct', tx('% מההכנסה')], ['fixed', tx('€ לשנה')]]} add={tx('הוספת הוצאה')} />
      </Section>

      <div className="rounded-xl bg-[#f4f7f9] p-4">
        <div className="text-sm font-semibold text-ink">{tx('דוגמה: דירה של 50 מ"ר במחיר €150,000')}</div>
        <div className="mt-0.5 text-xs text-slate-500">{tx('טווח קצר: €70 ללילה ב-80% תפוסה. טווח ארוך: €700 לחודש.')}</div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([[tx('שווי הנכס נטו'), eur(Math.round(sample.net))], [tx('עלויות רכישה'), eur(Math.round(sample.costs + sample.furnish))], [tx('תשואה נטו, קצר'), mid ? `${mid.netYield}%` : '—'], [tx('תשואה נטו, ארוך'), sample.long ? `${sample.long.netYield}%` : '—']] as [string, string][]).map(([k, x]) => (
            <div key={k}><dt className="text-[11px] text-slate-500">{k}</dt><dd className="num text-lg font-bold text-ink">{x}</dd></div>
          ))}
        </dl>
      </div>
    </fieldset>
  )
}

function Section({ title, about, children }: { title: string; about: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-[15px] font-bold text-ink">{title}</h3>
      <p className="mb-2 text-xs text-slate-500">{about}</p>
      {children}
    </section>
  )
}

function Num({ value, onChange, suffix }: { value: number; onChange: (n: number) => void; suffix?: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <input className="field num !w-20 text-center" inputMode="decimal" value={Number.isFinite(value) ? String(value) : ''} onChange={(e) => onChange(Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} />
      {suffix && <span className="w-3 text-xs text-slate-400">{suffix}</span>}
    </span>
  )
}

function Lines({ lines, set, kinds, vat, add }: { lines: CalcLine[]; set: (l: CalcLine[]) => void; kinds: [CalcLine['kind'], string][]; vat?: boolean; add: string }) {
  const up = (i: number, p: Partial<CalcLine>) => set(lines.map((l, j) => (j === i ? { ...l, ...p } : l)))
  return (
    <div className="rounded-xl border border-line">
      <ul className="divide-y divide-line">
        {lines.map((l, i) => {
          const on = l.on !== false
          return (
            <li key={l.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <button type="button" role="switch" aria-checked={on} aria-label={on ? tx('כיבוי') : tx('הפעלה')} onClick={() => up(i, { on: !on })}
                className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? 'justify-end bg-brand' : 'justify-start bg-slate-300'}`}>
                <span className="h-4 w-4 rounded-full bg-white shadow" />
              </button>
              <input className={`field min-w-0 flex-1 basis-36 ${on ? '' : 'text-slate-400'}`} value={l.label} placeholder={tx('שם')} onChange={(e) => up(i, { label: e.target.value })} />
              <div className={`flex items-center gap-2 ${on ? '' : 'opacity-50'}`}>
                {kinds.length > 1 && <select className="field !w-auto" value={l.kind} onChange={(e) => up(i, { kind: e.target.value as CalcLine['kind'] })}>{kinds.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>}
                <Num value={l.value} onChange={(x) => up(i, { value: x })} suffix={l.kind === 'pct' ? '%' : '€'} />
                {vat && <label className="flex items-center gap-1 whitespace-nowrap text-xs text-slate-600"><input type="checkbox" checked={!!l.vat} onChange={(e) => up(i, { vat: e.target.checked })} />{tx('+ מע"מ')}</label>}
              </div>
              <button type="button" onClick={() => set(lines.filter((_, j) => j !== i))} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-[#e11d48]" aria-label={tx('מחיקה')}><Trash2 size={15} /></button>
            </li>
          )
        })}
        {!lines.length && <li className="px-3 py-3 text-sm text-slate-400">{tx('אין שורות. מוסיפים לפי הצורך.')}</li>}
      </ul>
      <button type="button" onClick={() => set([...lines, { id: uid(), label: '', kind: kinds[0][0], value: 0 }])} className="flex w-full items-center gap-1.5 border-t border-line px-3 py-2 text-sm text-brand hover:bg-brand-soft">
        <Plus size={15} />{add}
      </button>
    </div>
  )
}

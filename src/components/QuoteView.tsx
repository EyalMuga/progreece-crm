import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { FileText, Printer, X } from 'lucide-react'
import { useApp } from '../lib/store'
import type { Project, Unit } from '../lib/types'
import { quote, withDefaults, type CostLine, type ScenarioResult } from '../lib/quote'
import { Btn } from './ui'

const money = (n: number) => `€${Math.round(n).toLocaleString('en-US')}`
const pct = (n: number) => `${n.toFixed(2)}%`
const isPdf = (url?: string | null) => !!url && /\.pdf($|\?)/i.test(url)
const lineLabel: Record<CostLine['key'], string> = { net: tx('שווי הנכס (נטו)'), tax: tx('מס רכישה'), lawyer: tx('עורך דין'), notary: tx('נוטריון'), broker: tx('תיווך'), furnish: tx('ריהוט') }
const tone = {
  low: { name: tx('תרחיש שמרני'), border: '#c2410c', head: '#fff4ea', text: '#c2410c' },
  mid: { name: tx('תרחיש ריאלי'), border: '#1d4ed8', head: '#eef4ff', text: '#1d4ed8' },
  high: { name: tx('תרחיש אופטימי'), border: '#15803d', head: '#eefbf1', text: '#15803d' },
}

/** הצעת מחיר למשקיע, כמו קובץ ה-PDF: עמוד חישוב, עמוד תרחישים ועמוד תוכנית לכל דירה.
 *  במסך עוברים בין הדירות; בהדפסה (או שמירה כ-PDF) יוצאות כל הדירות שנבחרו, אחת אחרי השנייה. */
export default function QuoteView({ project, units, onClose }: { project: Project; units: Unit[]; onClose: () => void }) {
  const { account } = useApp()
  const [active, setActive] = useState(units[0]?.id ?? '')
  const [client, setClient] = useState('')
  const sorted = [...units].sort((a, b) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true }))
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    const prev = document.title
    document.title = `${account.name} - ${project.name} - ${tx('הצעת מחיר')}`
    return () => { window.removeEventListener('keydown', h); document.title = prev; document.documentElement.classList.remove('quote-printing') }
  }, [onClose, account.name, project.name])
  const print = () => {
    document.documentElement.classList.add('quote-printing')
    const done = () => { document.documentElement.classList.remove('quote-printing'); window.removeEventListener('afterprint', done) }
    window.addEventListener('afterprint', done)
    setTimeout(() => window.print(), 50)
  }
  return createPortal(
    <div className="quote-root fixed inset-0 z-[60] flex flex-col bg-[#e9edf2]" dir="rtl">
      <div className="quote-toolbar flex flex-wrap items-center gap-2 border-b border-line bg-white px-4 py-2.5 shadow-sm">
        <FileText size={18} className="text-brand" />
        <b className="text-ink">{tx('הצעת מחיר · {0}', project.name)}</b>
        <div className="flex flex-wrap gap-1.5 ps-2">
          {sorted.map((u) => <button key={u.id} onClick={() => setActive(u.id)} className={`rounded-full border px-3 py-1 text-sm ${active === u.id ? 'border-brand bg-brand text-white' : 'border-line bg-white text-ink hover:border-brand'}`}>{tx('דירה {0}', u.unit_number)}</button>)}
        </div>
        <input className="field ms-auto !h-9 !w-48" placeholder={tx('עבור (שם המשקיע, לא חובה)')} value={client} onChange={(e) => setClient(e.target.value)} />
        <Btn variant="primary" onClick={print}><Printer size={15} />{sorted.length > 1 ? tx('הדפסה / PDF ({0} דירות)', sorted.length) : tx('הדפסה / PDF')}</Btn>
        <button onClick={onClose} className="rounded-md p-2 text-slate-500 hover:bg-sand" aria-label={tx('סגירה')}><X size={18} /></button>
      </div>
      <div className="quote-scroll flex-1 overflow-y-auto py-6">
        {sorted.map((u) => <UnitQuote key={u.id} u={u} project={project} client={client} logo={account.logo_url} company={account.name} hidden={u.id !== active} />)}
      </div>
    </div>,
    document.body,
  )
}

function UnitQuote({ u, project, client, logo, company, hidden }: { u: Unit; project: Project; client: string; logo?: string | null; company: string; hidden: boolean }) {
  const c = withDefaults(project.calc)
  const q = quote(u, project.calc)
  const long = u.rent?.mode === 'long'
  const today = new Date().toLocaleDateString('he-IL')
  const head = (
    <div className="mb-6 text-center">
      {logo ? <img src={logo} alt={company} className="mx-auto mb-4 h-14 object-contain" /> : <div className="mb-4 text-xl font-bold text-ink">{company}</div>}
      <h1 className="text-[20px] font-bold text-ink">{client ? tx('תחשיב לדירה משוריינת עבור {0} - דירה {1} בפרויקט {2}', client, u.unit_number, project.name) : tx('תחשיב לדירה {0} בפרויקט {1}', u.unit_number, project.name)}</h1>
      <p className="mt-1 text-[13px] text-slate-500">{long ? tx('השכרה לטווח ארוך') : tx('ניהול טווח קצר')} | {tx('דמי ניהול {0}%', c.mgmt_pct)}</p>
    </div>
  )
  const foot = <p className="mt-6 text-center text-[11px] text-slate-400">{company} | {tx('תאריך: {0}', today)}</p>
  return (
    <div className={`quote-unit ${hidden ? 'quote-hidden' : ''}`}>
      <section className="q-page">
        {head}
        <div className="mb-4 flex flex-wrap justify-center gap-x-8 gap-y-1 rounded-2xl border border-line bg-[#f8fafc] px-5 py-3 text-[13px] text-slate-600">
          <span>{tx('שווי הנכס:')} <b className="text-ink">{money(q.total)}</b></span>
          {u.sqm ? <span>{tx('גודל ברוטו:')} <b className="text-ink">{tx('{0} מ"ר', u.sqm)}</b></span> : null}
          {u.net_sqm ? <span>{tx('גודל נטו:')} <b className="text-ink">{tx('{0} מ"ר', u.net_sqm)}</b></span> : null}
          {u.balcony_sqm ? <span>{tx('מרפסת:')} <b className="text-ink">{tx('{0} מ"ר', u.balcony_sqm)}</b></span> : null}
          {u.floor != null ? <span>{tx('קומה:')} <b className="text-ink">{u.floor}</b></span> : null}
        </div>
        <div className="overflow-hidden rounded-2xl border border-line">
          <div className="bg-[#f8fafc] px-5 py-3 text-[14px] font-bold text-ink">{tx('פירוט הוצאות רכישה - כלול בעלות העסקה הכוללת')}</div>
          {c.price_includes_costs && <div className="bg-[#ecfdf3] px-5 py-2.5 text-[12.5px] font-semibold text-[#166534]">{tx('המחיר המוצג הוא מחיר סופי – הוצאות הרכישה והריהוט מגולמים בתוכו ומוצגים להלן לפי שווי')}</div>}
          <table className="w-full text-[13px]">
            <thead><tr className="text-[12px] text-slate-500"><th className="px-5 py-2 text-start font-normal" /><th className="py-2 font-normal">{tx('אחוז')}</th><th className="py-2 font-normal">{tx('מע"מ')}</th><th className="px-5 py-2 text-end font-normal">{tx('סכום')}</th></tr></thead>
            <tbody>
              {q.lines.map((l) => (
                <tr key={l.key} className="border-t border-line/70">
                  <td className="px-5 py-2.5 font-medium text-ink">{l.key === 'furnish' ? tx('ריהוט (€{0} למ"ר ברוטו × {1} מ"ר)', c.furnish_per_sqm, u.sqm ?? 0) : lineLabel[l.key]}</td>
                  <td className="text-center text-slate-600">{l.pct == null ? '—' : pct(l.pct).replace('.00', '')}</td>
                  <td className="text-center text-slate-600">{l.vat == null ? '—' : `${l.vat}%`}</td>
                  <td className="num px-5 text-end font-semibold text-ink">{money(l.amount)}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-line bg-[#f8fafc] font-bold text-ink">
                <td className="px-5 py-2.5">{tx('סה"כ הוצאות רכישה ({0})', `${q.costsPct.toFixed(1)}%`)}</td><td /><td /><td className="num px-5 text-end">{money(q.costs)}</td>
              </tr>
            </tbody>
          </table>
          <div className="flex items-end justify-between gap-4 bg-[#eef4ff] px-5 py-4">
            <div>
              <div className="text-[15px] font-bold text-ink">{tx('עלות עסקה כוללת (כולל הוצאות רכישה וריהוט)')}</div>
              <div className="mt-1 text-[12.5px] text-slate-600">{tx('מחיר הנכס (ללא הוצאות רכישה וריהוט)')} <span className="num ms-2">{money(q.net)}</span></div>
              <div className="mt-1 text-[11px] text-slate-400">{tx('* התשואה מחושבת מעלות העסקה הכוללת')}</div>
            </div>
            <div className="num text-[30px] font-bold text-[#1d4ed8]">{money(q.total)}</div>
          </div>
        </div>
        {foot}
      </section>

      <section className="q-page">
        {head}
        {long ? (
          q.long ? (
            <div className="mx-auto max-w-md overflow-hidden rounded-2xl border-2 border-[#1d4ed8]">
              <div className="bg-[#eef4ff] py-2.5 text-center font-bold text-[#1d4ed8]">{tx('השכרה לטווח ארוך')}</div>
              <Rows rows={[[tx('שכר דירה חודשי'), money(q.long.monthly)], [tx('הכנסה שנתית ברוטו'), money(q.long.yearly)], [tx('דמי ניהול ({0}%)', c.mgmt_pct), `-${money(q.long.mgmt)}`, true], [tx('הכנסה שנתית נטו'), money(q.long.net), false, true], [tx('הכנסה חודשית נטו'), money(q.long.net / 12)]]} />
              <Yields gross={q.long.grossYield} net={q.long.netYield} color="#1d4ed8" />
            </div>
          ) : <p className="text-center text-slate-400">{tx('לא הוזן שכר דירה לדירה הזו')}</p>
        ) : q.scenarios.length ? (
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${q.scenarios.length}, minmax(0, 1fr))` }}>
            {[...q.scenarios].reverse().map((s) => <ScenarioCard key={s.key} s={s} mgmt={c.mgmt_pct} extra={c.extra_pct} />)}
          </div>
        ) : <p className="text-center text-slate-400">{tx('לא הוזן צפי שכירות לדירה הזו')}</p>}
        {foot}
      </section>

      {u.plan_url && (
        <section className="q-page">
          {isPdf(u.plan_url)
            ? <div className="flex h-[700px] flex-col items-center justify-center gap-3 text-slate-500"><FileText size={40} /><a className="text-brand underline" href={u.plan_url} target="_blank" rel="noreferrer">{tx('תוכנית הדירה (PDF)')}</a><span className="text-xs">{tx('תוכנית בפורמט PDF מצורפת בקישור. לתצוגה בתוך ההצעה מעלים תמונה.')}</span></div>
            : <img src={u.plan_url} alt={tx('תוכנית הדירה')} className="mx-auto max-h-[860px] w-full object-contain" />}
          <div dir="ltr" className="mt-6 flex items-end justify-between border-t border-line pt-4">
            <div className="text-[13px] uppercase tracking-wide text-slate-600">{project.name}<br />{tx('דירה {0}', u.unit_number)}{u.floor != null ? ` · ${tx('קומה {0}', u.floor)}` : ''}</div>
            {logo ? <img src={logo} alt={company} className="h-10 object-contain" /> : <b className="text-ink">{company}</b>}
          </div>
        </section>
      )}
    </div>
  )
}

function Rows({ rows }: { rows: [string, string, boolean?, boolean?][] }) {
  return (
    <div className="space-y-0 px-3 py-2">
      {rows.map(([k, v, neg, bold]) => <div key={k} className={`flex justify-between border-b border-line/60 py-1.5 text-[12.5px] last:border-0 ${bold ? 'font-bold text-ink' : 'text-slate-700'}`}><span>{k}</span><span dir="ltr" className={`num shrink-0 whitespace-nowrap ps-2 ${neg ? 'text-[#e11d48]' : ''}`}>{v}</span></div>)}
    </div>
  )
}
function Yields({ gross, net, color }: { gross: number; net: number; color: string }) {
  return (
    <div className="border-t border-line/60 py-4 text-center">
      <div className="text-[12px] text-slate-500">{tx('תשואה ברוטו')}</div><div className="num text-[26px] font-bold" style={{ color }}>{pct(gross)}</div>
      <div className="mt-2 text-[12px] text-slate-500">{tx('תשואה נטו')}</div><div className="num text-[26px] font-bold" style={{ color }}>{pct(net)}</div>
    </div>
  )
}
function ScenarioCard({ s, mgmt, extra }: { s: ScenarioResult; mgmt: number; extra: number }) {
  const t = tone[s.key]
  return (
    <div className="overflow-hidden rounded-2xl border-2" style={{ borderColor: t.border }}>
      <div className="py-2.5 text-center font-bold" style={{ background: t.head, color: t.text }}>{t.name}</div>
      <Rows rows={[[tx('מחיר ללילה'), money(s.night)], [tx('ימי פעילות בשנה'), String(s.days)], [tx('אחוז תפוסה'), `${s.occ}%`], [tx('לילות מאוכלסים'), String(s.nights)],
        [tx('הכנסה שנתית ברוטו'), money(s.gross)], [tx('דמי ניהול ({0}%)', mgmt), `-${money(s.mgmt)}`, true], [tx('הוצאה נוספת: חשבונות חשמל מים ועוד ({0}%)', extra), `-${money(s.extra)}`, true],
        [tx('הכנסה שנתית נטו'), money(s.net), false, true], [tx('הכנסה חודשית נטו'), money(s.monthly)]]} />
      <Yields gross={s.grossYield} net={s.netYield} color={t.text} />
    </div>
  )
}

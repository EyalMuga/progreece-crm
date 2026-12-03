import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, FileText, Link2, Printer, RotateCcw, SlidersHorizontal, UserRound, X } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import ClientPicker from './ClientPicker'
import { logQuote, type ClientRef } from '../lib/dealActions'
import { useApp } from '../lib/store'
import type { CalcModel, Project, ShareLink, Unit } from '../lib/types'
import { sendShareLink, shareUrl } from './ShareLinks'
import { lineValue, quote, type LineResult, type ScenarioResult } from '../lib/quote'
import { Btn, ErrorNote, Modal } from './ui'
import CalcModelEditor from './CalcModelEditor'

const money = (n: number) => `€${Math.round(n).toLocaleString('en-US')}`
const pct = (n: number) => `${n.toFixed(2)}%`
const isPdf = (url?: string | null) => !!url && /\.pdf($|\?)/i.test(url)
const tone = {
  low: { name: tx('תרחיש שמרני'), border: '#c2410c', head: '#fff4ea', text: '#c2410c' },
  mid: { name: tx('תרחיש ריאלי'), border: '#1d4ed8', head: '#eef4ff', text: '#1d4ed8' },
  high: { name: tx('תרחיש אופטימי'), border: '#15803d', head: '#eefbf1', text: '#15803d' },
}

/** הצעת מחיר למשקיע, כמו קובץ ה-PDF: עמוד חישוב, עמוד תרחישים ועמוד תוכנית לכל דירה.
 *  במסך עוברים בין הדירות; בהדפסה (או שמירה כ-PDF) יוצאות כל הדירות שנבחרו, אחת אחרי השנייה. */
export default function QuoteView({ project, units, calc, overrides, customCalc, client: initClient, onClient, onClose }: {
  project: Project; units: Unit[]; calc: CalcModel; overrides?: ShareLink['overrides']; customCalc?: CalcModel | null; client?: ClientRef | null; onClient?: (c: ClientRef) => void; onClose: () => void
}) {
  const { account, lookups, user } = useApp()
  const qc = useQueryClient()
  // כרטיס הלקוח שההצעה נרשמת אצלו (הזדמנות בשלב "הצעת מחיר" + הערה עם הדירות והמספרים)
  const [card, setCard] = useState<ClientRef | null>(initClient ?? null)
  const [picking, setPicking] = useState<{ then?: (c: ClientRef) => void } | null>(null)
  const [ready, setReady] = useState<{ url: string; wa: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [logged, setLogged] = useState(false)
  // אפשר להתאים את הפרמטרים ללקוח (למשל מס רכישה אחר) רק בהצעה הזו
  const [model, setModel] = useState<CalcModel>(calc)
  const [custom, setCustom] = useState(false)
  const [draft, setDraft] = useState<CalcModel | null>(null)
  const [active, setActive] = useState(units[0]?.id ?? '')
  const [client, setClient] = useState(initClient?.name ?? '')
  const sorted = [...units].sort((a, b) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true }))
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.quote-root [role=dialog][aria-modal=true]') && onClose()
    window.addEventListener('keydown', h)
    const prev = document.title
    document.title = `${account.name} - ${project.name} - ${tx('הצעת מחיר')}`
    return () => { window.removeEventListener('keydown', h); document.title = prev; document.documentElement.classList.remove('quote-printing') }
  }, [onClose, account.name, project.name])
  const log = useMutation({
    mutationFn: (c: ClientRef) => logQuote({ client: c, units: sorted, project, calc: model, stages: lookups.stages, userId: user.id }),
    onSuccess: () => { setLogged(true); for (const k of ['opportunities', 'activities', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  // שליחה כקישור: דף אישי ללקוח עם הדירות שבהצעה והמחירים שסוכמו. נוח יותר מ-PDF בטלפון, ורואים מתי פתח
  const asLink = useMutation({
    mutationFn: async (c: ClientRef) => {
      if (!logged) await logQuote({ client: c, units: sorted, project, calc: model, stages: lookups.stages, userId: user.id })
      const l = await api.createShareLink({ project_id: project.id, contact_id: c.id, show_prices: true, unit_ids: sorted.map((u) => u.id), overrides: overrides ?? {}, calc: custom ? model : customCalc ?? null })
      return { url: shareUrl(l.token), wa: await sendShareLink({ ...l, contact_name: c.name }, project.name) }
    },
    onSuccess: (r) => { setLogged(true); setReady(r); for (const k of ['opportunities', 'activities', 'contacts', 'summary', 'share_links']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const pickClient = (c: ClientRef) => { setCard(c); onClient?.(c); if (!client) setClient(c.name) }
  const print = async () => {
    // הפקת ההצעה ללקוח שנבחר נרשמת בכרטיס שלו (פעם אחת)
    if (card && !logged) { try { await log.mutateAsync(card) } catch { return } }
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
        {card
          ? <span className="flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft py-1 pe-1.5 ps-3 text-sm text-ink">
              <UserRound size={14} className="text-brand" /><b className="font-semibold">{card.name}</b>
              {logged ? <span className="flex items-center gap-0.5 text-xs text-[#4f8212]"><Check size={13} />{tx('נשמרה בכרטיס')}</span>
                : <button type="button" disabled={log.isPending} onClick={() => log.mutate(card)} className="rounded-full bg-brand px-2 py-0.5 text-xs text-white hover:bg-ink-2">{log.isPending ? tx('שומר…') : tx('שמירה בכרטיס')}</button>}
              {!logged && <button type="button" onClick={() => setCard(null)} className="rounded p-0.5 text-slate-500 hover:text-ink" aria-label={tx('הסרת הלקוח')}><X size={13} /></button>}
            </span>
          : <Btn onClick={() => setPicking({})}><UserRound size={15} />{tx('שיוך לכרטיס לקוח')}</Btn>}
        <Btn disabled={asLink.isPending} onClick={() => (card ? asLink.mutate(card) : setPicking({ then: (c) => asLink.mutate(c) }))}><Link2 size={15} />{asLink.isPending ? tx('יוצר…') : tx('שליחה כקישור')}</Btn>
        <Btn onClick={() => setDraft(model)} className={custom ? '!border-[#f5d9a8] !bg-[#fff7e6] !text-[#9a5b00]' : ''}><SlidersHorizontal size={15} />{custom ? tx('חישוב מותאם ללקוח') : tx('פרמטרי חישוב')}</Btn>
        <Btn variant="primary" disabled={log.isPending} onClick={() => void print()}><Printer size={15} />{sorted.length > 1 ? tx('הדפסה / PDF ({0} דירות)', sorted.length) : tx('הדפסה / PDF')}</Btn>
        <button onClick={onClose} className="rounded-md p-2 text-slate-500 hover:bg-sand" aria-label={tx('סגירה')}><X size={18} /></button>
      </div>
      <div className="quote-scroll flex-1 overflow-y-auto py-6">
        {sorted.map((u) => <UnitQuote key={u.id} u={u} c={model} project={project} client={client} logo={account.logo_url} company={account.name} hidden={u.id !== active} />)}
      </div>
      {(log.error ?? asLink.error) != null && <div className="mx-auto mt-2 w-full max-w-xl"><ErrorNote error={log.error ?? asLink.error} /></div>}
      {ready && (
        <Modal title={tx('הקישור מוכן')} onClose={() => setReady(null)}>
          <p className="mb-3 text-sm text-slate-600">{tx('דף אישי ל{0} עם הדירות שבהצעה והמחירים שסוכמו. ההצעה נרשמה בכרטיס, וכל פתיחה של הדף תירשם שם ותופיע לך בהתראות.', card?.name ?? '')}</p>
          <div dir="ltr" className="mb-3 truncate rounded-lg bg-sand px-3 py-2 text-xs text-slate-600">{ready.url}</div>
          <div className="flex flex-wrap gap-2">
            <a href={ready.wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1ebe5a]">{tx('שליחה בוואטסאפ')}</a>
            <Btn onClick={() => { void navigator.clipboard.writeText(ready.url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) }) }}>{copied ? <><Check size={14} />{tx('הועתק')}</> : tx('העתקת הקישור')}</Btn>
            <a href={ready.url} target="_blank" rel="noreferrer" className="inline-flex items-center px-2 text-sm text-brand hover:underline">{tx('תצוגה')}</a>
          </div>
        </Modal>
      )}
      {picking && (
        <Modal title={tx('שיוך לכרטיס לקוח')} onClose={() => setPicking(null)}>
          <p className="mb-3 text-sm text-slate-600">{tx('ההצעה תירשם בכרטיס הלקוח: הזדמנות מכירה בשלב "הצעת מחיר" עם הדירות, והערה עם המחירים והתשואות. הדירות לא משוריינות.')}</p>
          <ClientPicker autoFocus onPick={(c) => { pickClient(c); const t = picking.then; setPicking(null); t?.(c) }} />
          <div className="h-56" />
        </Modal>
      )}
      {draft && (
        <Modal wide title={tx('פרמטרי חישוב להצעה הזו')} onClose={() => setDraft(null)}
          footer={<>{custom && <Btn className="me-auto" onClick={() => { setModel(calc); setCustom(false); setDraft(null) }}><RotateCcw size={14} />{tx('חזרה לפרמטרי החברה')}</Btn>}<Btn onClick={() => setDraft(null)}>{tx('ביטול')}</Btn><Btn variant="primary" onClick={() => { setModel(draft); setCustom(true); setDraft(null) }}>{tx('החלה בהצעה')}</Btn></>}>
          <div className="calc-editor">
            <p className="mb-4 rounded-lg bg-[#f4f7f9] px-3 py-2 text-xs text-slate-600">{tx('השינויים חלים רק על הצעת המחיר הזו. הפרמטרים של החברה לא משתנים.')}</p>
            <CalcModelEditor value={draft} onChange={setDraft} />
          </div>
        </Modal>
      )}
    </div>,
    document.body,
  )
}

function UnitQuote({ u, c, project, client, logo, company, hidden }: { u: Unit; c: CalcModel; project: Project; client: string; logo?: string | null; company: string; hidden: boolean }) {
  const q = quote(u, c)
  const long = u.rent?.mode === 'long'
  const mgmt = (long ? c.long.lines : c.short.lines).find((l) => l.id === 'mgmt')
  const hasMgmt = mgmt && mgmt.on !== false && Number(mgmt.value)
  const today = new Date().toLocaleDateString('he-IL')
  const head = (
    <div className="mb-6 text-center">
      {logo ? <img src={logo} alt={company} className="mx-auto mb-4 h-14 object-contain" /> : <div className="mb-4 text-xl font-bold text-ink">{company}</div>}
      <h1 className="text-[20px] font-bold text-ink">{client ? tx('תחשיב לדירה משוריינת עבור {0} - דירה {1} בפרויקט {2}', client, u.unit_number, project.name) : tx('תחשיב לדירה {0} בפרויקט {1}', u.unit_number, project.name)}</h1>
      <p className="mt-1 text-[13px] text-slate-500">{long ? tx('השכרה לטווח ארוך') : tx('ניהול טווח קצר')}{hasMgmt ? ` | ${mgmt.label} ${lineValue(mgmt, true)}` : ''}</p>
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
                <tr key={l.id} className="border-t border-line/70">
                  <td className="px-5 py-2.5 font-medium text-ink">{l.kind === 'per_sqm' ? tx('{0} (€{1} למ"ר ברוטו × {2} מ"ר)', l.label, l.value, u.sqm ?? 0) : l.label}</td>
                  <td className="text-center text-slate-600">{l.id === 'net' || l.kind !== 'pct' ? '—' : pct(l.value).replace('.00', '')}</td>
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
              <Rows rows={[[tx('שכר דירה חודשי'), money(q.long.monthly)], [tx('הכנסה שנתית ברוטו'), money(q.long.yearly)], ...expRows(q.long.expenses), [tx('הכנסה שנתית נטו'), money(q.long.net), false, true], [tx('הכנסה חודשית נטו'), money(q.long.net / 12)]]} />
              <Yields gross={q.long.grossYield} net={q.long.netYield} color="#1d4ed8" />
            </div>
          ) : <p className="text-center text-slate-400">{tx('לא הוזן שכר דירה לדירה הזו')}</p>
        ) : q.scenarios.length ? (
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${q.scenarios.length}, minmax(0, 1fr))` }}>
            {[...q.scenarios].reverse().map((s) => <ScenarioCard key={s.key} s={s} />)}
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

/** שורות ההוצאות של ההשכרה: "דמי ניהול (25%)" / "ביטוח (€200 לשנה)" */
const expRows = (ex: LineResult[]): [string, string, boolean][] => ex.map((l) => [`${l.label} (${lineValue(l, true)})`, `-${money(l.amount)}`, true])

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
function ScenarioCard({ s }: { s: ScenarioResult }) {
  const t = tone[s.key]
  return (
    <div className="overflow-hidden rounded-2xl border-2" style={{ borderColor: t.border }}>
      <div className="py-2.5 text-center font-bold" style={{ background: t.head, color: t.text }}>{t.name}</div>
      <Rows rows={[[tx('מחיר ללילה'), money(s.night)], [tx('ימי פעילות בשנה'), String(s.days)], [tx('אחוז תפוסה'), `${s.occ}%`], [tx('לילות מאוכלסים'), String(s.nights)],
        [tx('הכנסה שנתית ברוטו'), money(s.gross)], ...expRows(s.expenses),
        [tx('הכנסה שנתית נטו'), money(s.net), false, true], [tx('הכנסה חודשית נטו'), money(s.monthly)]]} />
      <Yields gross={s.grossYield} net={s.netYield} color={t.text} />
    </div>
  )
}

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { api } from '../lib/api'
import type { Opportunity, ReportDim, ReportRow } from '../lib/types'
import { useApp } from '../lib/store'
import { downloadCsv, leadStatusLabel } from '../lib/util'
import RangeBar, { initialRange, rangeIso } from '../components/RangeBar'
import { Columns, HBars, Lines, eur } from '../components/charts'
import { fmtDateTime } from '../lib/util'
import { Btn, Empty, ErrorNote, Spinner } from '../components/ui'
import { DealsDialog, MeetingsDialog, moneyAll, sumByCur } from '../components/DealsDialog'
import { useNavigate } from 'react-router-dom'
import { Drill, MonthlyReport, Num, ReportBuilder, type DrillMetric } from '../components/ReportBuilder'
import type { Activity } from '../lib/types'
import SegmentExport from '../components/SegmentExport'

// כל דוח = קיבוץ של הלידים לפי ממד אחד. שמות הדוחות כמו ב-Bmby.
const reports: { id: string; name: string; dim: ReportDim; about: string; cost?: boolean }[] = [
  { id: 'marketing', name: 'סיכום שיווקי', dim: 'media', about: 'לידים, פגישות ומכירות לפי מקור הגעה.' },
  { id: 'ads', name: 'פרסום', dim: 'media', about: 'עלות מול לידים לפי מדיה. העלות מחושבת מהעלות החודשית שהוגדרה למקור.', cost: true },
  { id: 'campaign', name: 'קמפיינים', dim: 'campaign', about: 'ביצועים לפי קמפיין.' },
  { id: 'reps', name: 'פעילות נציגים', dim: 'rep', about: 'טיפול בלידים, פגישות ומכירות לכל נציג.' },
  { id: 'conversion', name: 'יחסי המרה', dim: 'media', about: 'מליד לפגישה ומפגישה לסגירה, לפי מקור.' },
  { id: 'pipeline', name: 'פייפליין', dim: 'stage', about: 'לידים לפי תחנת פייפליין.' },
  { id: 'status', name: 'סטטוס מתעניינים', dim: 'contact_status', about: 'לידים לפי סטטוס המתעניין היום.' },
  { id: 'registrations', name: 'הרשמות (ממשקים)', dim: 'interface', about: 'קליטות לפי ממשק מקור.' },
  { id: 'projects', name: 'פרויקטים', dim: 'project', about: 'ביקוש לפי פרויקט.' },
  { id: 'geo', name: 'גאוגרפי', dim: 'city', about: 'לידים לפי עיר.' },
  { id: 'device', name: 'פרמטרים: מכשיר', dim: 'device', about: 'לידים לפי מכשיר.' },
  { id: 'utm', name: 'פרמטרים: utm_source', dim: 'utm_source', about: 'לידים לפי utm_source.' },
  { id: 'monthly', name: 'חודשי', dim: 'month', about: 'מגמה לפי חודש.' },
  { id: 'daily', name: 'יומי', dim: 'day', about: 'לידים, פגישות ומכירות לפי יום.' },
  { id: 'hours', name: 'שעות כניסת לידים', dim: 'hour', about: 'באילו שעות נכנסים לידים.' },
  { id: 'journey', name: 'מסע ליד', dim: 'status', about: 'המשפך כולו: ליד, טיפול, פגישה, סגירה.' },
]
// דוחות מכירות ופגישות: מחושבים מההזדמנויות ומהיומן
const extra: { id: string; name: string; about: string; by: 'month' | 'day' | 'project' | 'owner' | 'reason' | 'meetings' }[] = [
  { id: 's-owner', name: 'נציגי מכירות', by: 'owner', about: 'הזדמנויות, מכירות והיקף לכל איש מכירות.' },
  { id: 's-month', name: 'מכירות חודשי', by: 'month', about: 'מכירות שנסגרו לפי חודש.' },
  { id: 's-day', name: 'מכירות יומי', by: 'day', about: 'מכירות שנסגרו לפי יום.' },
  { id: 's-product', name: 'מכירות מוצרים', by: 'project', about: 'מכירות והזדמנויות לפי פרויקט.' },
  { id: 's-lost', name: 'עסקאות שבוטלו', by: 'reason', about: 'הפסדים וביטולים לפי סיבה.' },
  { id: 'meetings', name: 'תיאום פגישות', by: 'meetings', about: 'פגישות שנקבעו בתקופה לכל נציג, וכמה מהן התקיימו.' },
]
const net = (o: Opportunity) => (o.price ?? 0) - (o.discount ?? 0)
function ExtraReport({ id, from, to, reps }: { id: string; from: string; to: string; reps: string[] }) {
  const { userName } = useApp()
  const r = extra.find((x) => x.id === id)!
  const [open, setOpen] = useState<string | null>(null)
  const opps = useQuery({ queryKey: ['opportunities', 'report', reps], queryFn: () => api.listOpportunities({ ownerIds: reps.length ? reps : undefined }), enabled: r.by !== 'meetings' })
  const meets = useQuery({ queryKey: ['activities', 'report', from, to, reps], queryFn: () => api.listActivities({ from, to, kinds: ['meeting'], ownerIds: reps.length ? reps : undefined, status: 'all' }), enabled: r.by === 'meetings' })
  if (opps.isLoading || meets.isLoading) return <Spinner />
  if ((opps.error ?? meets.error) != null) return <ErrorNote error={opps.error ?? meets.error} />
  let head: string[]; let body: (string | number)[][]; const drill = new Map<string, Opportunity[]>()
  if (r.by === 'meetings') {
    const g = new Map<string, { n: number; done: number; open: number; cancelled: number }>()
    for (const a of meets.data ?? []) { const k = userName(a.owner_id) || 'לא משויך'; const v = g.get(k) ?? { n: 0, done: 0, open: 0, cancelled: 0 }; v.n++; v[a.status]++; g.set(k, v) }
    head = ['נציג', 'פגישות', 'התקיימו', 'פתוחות', 'בוטלו', '% התקיימו']
    body = [...g].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => [k, v.n, v.done, v.open, v.cancelled, pct(v.done, v.n)])
  } else {
    const inR = (d?: string | null) => !!d && d >= from && d <= to
    const key = (o: Opportunity) => r.by === 'owner' ? userName(o.owner_id) || 'לא משויך' : r.by === 'project' ? o.project_name ?? 'ללא פרויקט' : r.by === 'reason' ? o.lost_reason || 'לא צוינה סיבה'
      : (o.closed_at ?? o.created_at).slice(0, r.by === 'month' ? 7 : 10)
    const list = (opps.data ?? []).filter((o) => r.by === 'reason' ? (o.status === 'lost' || o.status === 'cancelled') && inR(o.closed_at) : r.by === 'month' || r.by === 'day' ? o.status === 'won' && inR(o.closed_at) : inR(o.created_at) || inR(o.closed_at))
    const g = new Map<string, Opportunity[]>()
    for (const o of list) g.set(key(o), [...(g.get(key(o)) ?? []), o])
    const rows = [...g].sort((a, b) => (r.by === 'month' || r.by === 'day' ? (a[0] < b[0] ? 1 : -1) : b[1].length - a[1].length))
    for (const [k, v] of rows) drill.set(k, v)
    if (r.by === 'reason') { head = ['סיבה', 'עסקאות', 'היקף שאבד']; body = rows.map(([k, v]) => [k, v.length, moneyAll(sumByCur(v), '—')]) }
    else {
      head = [r.by === 'owner' ? 'איש מכירות' : r.by === 'project' ? 'פרויקט' : r.by === 'month' ? 'חודש' : 'יום', 'הזדמנויות', 'פתוחות', 'מכירות', 'היקף מכירות', 'הנחות', 'עסקה ממוצעת', 'הפסדים', '% סגירה']
      body = rows.map(([k, v]) => {
        const won = v.filter((o) => o.status === 'won'); const lost = v.filter((o) => o.status === 'lost' || o.status === 'cancelled')
        const val = won.reduce((t, o) => t + net(o), 0)
        void val
        return [k, v.length, v.filter((o) => o.status === 'open').length, won.length, moneyAll(sumByCur(won), '—'), eur(won.reduce((t, o) => t + (o.discount ?? 0), 0)) || '—', won.length ? moneyAll(Object.fromEntries(Object.entries(sumByCur(won)).map(([c, n]) => [c, n / won.filter((o) => o.currency === c).length])), '—') : '—', lost.length, pct(won.length, won.length + lost.length)]
      })
    }
  }
  return (
    <>
      <div className="flex justify-end"><Btn size="sm" onClick={() => downloadCsv(`${r.name}.csv`, [head, ...body])}><Download size={14} />ייצוא ל-Excel</Btn></div>
      {body.length === 0 ? <div className="card"><Empty title="אין נתונים בתקופה שנבחרה" /></div> : (
        <div className="card overflow-x-auto"><table className="tbl"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{body.map((row) => <tr key={String(row[0])} className={drill.has(String(row[0])) ? 'cursor-pointer' : ''} onClick={() => drill.has(String(row[0])) && setOpen(String(row[0]))}>{row.map((v, i) => <td key={i} className={i === 0 ? 'font-medium !text-ink' : ''}>{v}</td>)}</tr>)}</tbody></table></div>
      )}
      {drill.size > 0 && <p className="text-[11px] text-slate-400">לחיצה על שורה פותחת את רשימת העסקאות שלה: שמות, מוצרים וסכומים.</p>}
      {open && drill.has(open) && <DealsDialog title={`${r.name}: ${open}`} opps={drill.get(open)!} onClose={() => setOpen(null)} />}
    </>
  )
}

/** דוח אבטחה: כל שינוי במערכת, מי ומתי (למנהלים) */
function SecurityReport({ from, to }: { from: string; to: string }) {
  const { userName } = useApp()
  const q = useQuery({ queryKey: ['contacts', 'audit', from, to], queryFn: () => api.auditLog(from, to) })
  const ent: Record<string, string> = { contacts: 'מתעניין', leads: 'ליד', activities: 'פעילות', opportunities: 'הזדמנות מכירה' }
  const act: Record<string, string> = { create: 'יצירה', update: 'עדכון', delete: 'מחיקה' }
  if (q.isLoading) return <Spinner />
  if (q.error != null) return <ErrorNote error={q.error} />
  const rows = q.data ?? []
  if (!rows.length) return <div className="card"><Empty title="אין פעולות בתקופה שנבחרה" /></div>
  return (
    <>
      <div className="flex items-center justify-between text-xs text-slate-500"><span>{rows.length === 500 ? '500 הפעולות האחרונות בתקופה' : `${rows.length} פעולות`}</span>
        <Btn size="sm" onClick={() => downloadCsv('security.csv', [['זמן', 'משתמש', 'ישות', 'פעולה', 'שדות'], ...rows.map((r) => [fmtDateTime(r.created_at), userName(r.user_id) || 'מערכת', ent[r.entity] ?? r.entity, act[r.action] ?? r.action, Object.keys(r.after ?? {}).join(' ')])])}><Download size={14} />ייצוא ל-Excel</Btn></div>
      <div className="card max-h-[70vh] overflow-auto"><table className="tbl"><thead><tr><th>זמן</th><th>משתמש</th><th>ישות</th><th>פעולה</th><th>שדות שהשתנו</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td><span className="num">{fmtDateTime(r.created_at)}</span></td><td className="font-medium !text-ink">{userName(r.user_id) || 'מערכת'}</td><td>{ent[r.entity] ?? r.entity}</td><td>{act[r.action] ?? r.action}</td><td dir="ltr" className="!text-right !text-slate-500">{Object.keys(r.after ?? {}).join(', ')}</td></tr>)}</tbody></table></div>
    </>
  )
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
const mins = (m: number | null) => (m == null ? '—' : m < 60 ? `${Math.round(m)} דק׳` : `${(m / 60).toFixed(1)} שע׳`)
const days = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']

/** דו"ח מכירות: נתונים כלכליים, לוח תוצאות, סטטיסטיקה, מוצרים מובילים ולוח תוצאות לפי נציגים */
function SalesBoard({ from, to, reps }: { from: string; to: string; reps: string[] }) {
  const { lookups, userName } = useApp()
  const [top, setTop] = useState<'won' | 'opps'>('won')
  const nav = useNavigate()
  const [list, setList] = useState<{ title: string; opps?: Opportunity[]; meetings?: Activity[] } | null>(null)
  const [repDrill, setRepDrill] = useState<{ k: string | null; metric: DrillMetric } | null>(null)
  const byRep = useQuery({ queryKey: ['leads', 'report', 'rep', from, to, reps], queryFn: () => api.report('rep', from, to, reps) })
  const opps = useQuery({ queryKey: ['opportunities', 'report', reps], queryFn: () => api.listOpportunities({ ownerIds: reps.length ? reps : undefined }) })
  const meets = useQuery({ queryKey: ['activities', 'report', from, to, reps], queryFn: () => api.listActivities({ from, to, kinds: ['meeting'], ownerIds: reps.length ? reps : undefined, status: 'all' }) })
  const goals = useQuery({ queryKey: ['goals'], queryFn: () => api.listRows<{ id: string; user_id: string | null; month: string; metric: string; target: number }>('goals') })
  if (byRep.isLoading || opps.isLoading || meets.isLoading) return <Spinner />
  const err = byRep.error ?? opps.error ?? meets.error
  if (err != null) return <ErrorNote error={err} />
  const inR = (d?: string | null) => !!d && d >= from && d <= to
  const all = opps.data ?? []; const ms = (meets.data ?? []).filter((m) => m.status !== 'cancelled')
  const opened = all.filter((o) => inR(o.created_at)); const won = all.filter((o) => o.status === 'won' && inR(o.closed_at))
  const lost = all.filter((o) => (o.status === 'lost' || o.status === 'cancelled') && inR(o.closed_at))
  const stale = all.filter((o) => o.status === 'open' && Date.now() - new Date(o.updated_at).getTime() > 14 * 864e5)
  const L = (byRep.data ?? []).reduce((t, r) => ({ leads: t.leads + r.leads, handled: t.handled + r.handled + r.not_relevant, nr: t.nr + r.not_relevant, ret: t.ret + r.returning_leads }), { leads: 0, handled: 0, nr: 0, ret: 0 })
  // פגישה ראשונה מול פגישה 2+ לאותו מתעניין, מתוך הפגישות שבתקופה
  const seen = new Map<string, number>(); const order = new Map<string, number>()
  for (const m of [...ms].sort((a, b) => ((a.start_at ?? '') < (b.start_at ?? '') ? -1 : 1))) { const n = (seen.get(m.contact_id ?? m.id) ?? 0) + 1; seen.set(m.contact_id ?? m.id, n); order.set(m.id, n) }
  const first = ms.filter((m) => order.get(m.id) === 1), again = ms.filter((m) => (order.get(m.id) ?? 0) > 1)
  const cancelledM = (meets.data ?? []).filter((m) => m.status === 'cancelled').length
  const days = won.length ? Math.round(won.reduce((t, o) => t + (new Date(o.closed_at!).getTime() - new Date(o.created_at).getTime()) / 864e5, 0) / won.length) : null
  const months = new Set<string>(); for (let d = new Date(from); d <= new Date(to); d.setMonth(d.getMonth() + 1, 1)) months.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  const target = (uid: string | null) => (goals.data ?? []).filter((g) => g.metric === 'won' && months.has(g.month.slice(0, 7)) && (uid ? g.user_id === uid : !g.user_id)).reduce((t, g) => t + Number(g.target), 0)
  const teamTarget = target(null)
  const board: [string, number, string, string, string, string][] = [
    ['מתעניינים', L.handled, 'טופלו בתקופה', `${L.leads - L.ret} מתעניינים חדשים (${pct(L.leads - L.ret, L.leads)})`, `${L.nr} לא רלוונטי (${pct(L.nr, L.leads)})`, '#4447ee'],
    ['פגישות', ms.length, 'נקבעו בתקופה', `${again.length} פגישה 2+ (${pct(again.length, ms.length)})`, `${cancelledM} בוטלו (${pct(cancelledM, ms.length + cancelledM)})`, '#f5a623'],
    ['הזדמנויות מכירה', opened.length, 'נפתחו בתקופה', `${opened.filter((o) => o.status === 'won').length} הפכו לעסקה (${pct(opened.filter((o) => o.status === 'won').length, opened.length)})`, `${lost.length} לא רלוונטי (${pct(lost.length, opened.length)})`, '#a763c9'],
    ['עסקאות', won.length, 'נחתמו', moneyAll(sumByCur(won)), `${lost.length} בוטלו`, '#8cc63f'],
  ]
  const openAll = all.filter((o) => o.status === 'open')
  const drill: Record<string, () => void> = {
    'מתעניינים': () => nav('/leads'),
    'פגישות': () => setList({ title: 'פגישות שנקבעו בתקופה', meetings: meets.data ?? [] }),
    'הזדמנויות מכירה': () => setList({ title: 'הזדמנויות מכירה שנפתחו בתקופה', opps: opened }),
    'עסקאות': () => setList({ title: 'עסקאות שנחתמו בתקופה', opps: won }),
  }
  const avgWon = Object.fromEntries(Object.entries(sumByCur(won)).map(([c, n]) => [c, n / won.filter((o) => o.currency === c).length]))
  const users = lookups.users.filter((u) => u.is_active && (!reps.length || reps.includes(u.id)))
  const projects = lookups.projects.map((p) => ({ label: p.name, value: (top === 'won' ? won : opened).filter((o) => o.project_id === p.id).length })).sort((a, b) => b.value - a.value)
  const stat = (label: string, value: string, sub?: string) => <div className="border-b border-line py-3 last:border-0"><div className="text-xs text-slate-600">{label}</div><div className="mt-0.5 text-2xl font-semibold leading-tight text-[#33434f]">{value}</div>{sub && <div className="text-[11px] text-slate-500">{sub}</div>}</div>
  const cell = (n: number | string, sub?: string, tone = '', fn?: () => void) => <td className={`!text-center ${tone}`}>{n && fn ? <button title="ממי המספר מורכב? לחיצה מציגה את הרשימה" className="rounded px-1.5 text-inherit underline decoration-dotted underline-offset-4 hover:bg-brand-soft hover:text-brand" onClick={fn}>{n}</button> : n || ''}{sub && n ? <div className="text-[11px] text-slate-500">{sub}</div> : null}</td>
  const L1 = (k: string | null, metric: DrillMetric) => () => setRepDrill({ k, metric })
  const M = (t: string, meetings: Activity[]) => () => setList({ title: t, meetings })
  const O = (t: string, o: Opportunity[]) => () => setList({ title: t, opps: o })
  const head2 = ['קיימים', 'חדשים', 'סה"כ בפרויקט', 'שתואמו', 'פגישה ראשונה', 'פגישה 2+', 'נפתחו', 'הפכו לעסקה', 'מוזנחות', 'לא רלוונטי', 'יעד', 'נחתמו', 'הפרש מיעד', 'בוטלו']

  return (
    <div className="space-y-4">
      {repDrill && <Drill dim="rep" k={repDrill.k} metric={repDrill.metric} from={from} to={to} reps={reps} onClose={() => setRepDrill(null)} />}
      {list?.opps && <DealsDialog title={list.title} sub={`${fmtDateTime(from).slice(0, 8)} עד ${fmtDateTime(to).slice(0, 8)}`} opps={list.opps} onClose={() => setList(null)} />}
      {list?.meetings && <MeetingsDialog title={list.title} meetings={list.meetings} onClose={() => setList(null)} />}
      <section className="card grid gap-4 p-5 sm:grid-cols-3">
        {([[moneyAll(sumByCur(won)), `${won.length} עסקאות שנחתמו בתקופה`, 'text-ok', won, 'עסקאות שנחתמו בתקופה'], [moneyAll(sumByCur(openAll)), `${openAll.length} הזדמנויות פתוחות`, 'text-brand', openAll, 'הזדמנויות פתוחות'],
          [moneyAll(sumByCur(lost)), `${lost.length} עסקאות שבוטלו`, 'text-alert', lost, 'עסקאות שבוטלו']] as [string, string, string, Opportunity[], string][]).map(([v, l, c, o, t]) => (
          <button key={l} type="button" onClick={() => setList({ title: t, opps: o })} title="לחיצה מציגה את הרשימה" className="rounded-lg py-1 text-center hover:bg-[#f4f6fb]"><div className={`text-[26px] font-semibold ${c}`}>{v}</div><div className="text-sm text-slate-600 underline decoration-dotted underline-offset-4">{l}</div></button>
        ))}
      </section>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 text-[1.12rem] font-normal text-[#2f3a43]">לוח תוצאות</h2>
          <div className="grid grid-cols-2 gap-y-5 sm:grid-cols-4 sm:divide-x sm:divide-x-reverse sm:divide-line">
            {board.map(([t, n, sub, a, b, c]) => (
              <div key={t} role="button" tabIndex={0} title="לחיצה מציגה את הרשימה" onClick={drill[t]} onKeyDown={(e) => e.key === 'Enter' && drill[t]?.()} className="cursor-pointer rounded-lg px-3 py-1 text-center hover:bg-[#f4f6fb]">
                <div className="text-sm text-slate-700">{t}</div>
                <div className="digits my-2 text-[40px] leading-none" style={{ color: c }}>{n}</div>
                <div className="text-xs text-slate-600">{sub}</div>
                <div className="mt-2 text-[11px] text-slate-500">{a}</div>
                <div className="mt-1.5 border-t border-dotted border-line pt-1.5 text-[11px] text-alert">{b}</div>
              </div>
            ))}
          </div>
        </section>
        <section className="card grid grid-cols-2 gap-x-6 p-5">
          <h2 className="col-span-2 mb-1 text-[1.12rem] font-normal text-[#2f3a43]">סטטיסטיקה</h2>
          <div>{stat('זמן ממוצע לעסקה', days == null ? '—' : `${days} ימים`, 'מפתיחת ההזדמנות ועד סגירה')}{stat('עסקה ממוצעת', won.length ? moneyAll(avgWon) : '—')}</div>
          <div>{stat('אחוז סגירת עסקאות מפגישות', pct(won.length, ms.length))}{stat('הפרש מיעד מכירות', teamTarget ? `${won.length - teamTarget > 0 ? '+' : ''}${won.length - teamTarget}` : 'לא הוגדרו יעדים', teamTarget ? `יעד ${teamTarget} עסקאות` : 'מגדירים בהגדרות ← הגדרת יעדים')}</div>
        </section>
      </div>
      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-[1.12rem] font-normal text-[#2f3a43]">מוצרים מובילים</h2>
          <div className="seg"><button data-on={top === 'won'} onClick={() => setTop('won')}>עסקאות</button><button data-on={top === 'opps'} onClick={() => setTop('opps')}>הזדמנויות</button></div></div>
        <Columns rows={projects.slice(0, 10)} />
      </section>
      <section className="card p-5">
        <h2 className="mb-3 text-[1.12rem] font-normal text-[#2f3a43]">סקירת מכירות</h2>
        {(() => {
          // התקופה מחולקת ל-6 מקטעים; קו שני מציג את התקופה הקודמת באותו אורך
          const a = new Date(from).getTime(), b = new Date(to).getTime(), step = (b - a) / 6
          const sumIn = (x: number, y: number) => all.filter((o) => o.status === 'won' && o.closed_at && new Date(o.closed_at).getTime() >= x && new Date(o.closed_at).getTime() < y).reduce((t, o) => t + net(o), 0)
          const labels = Array.from({ length: 6 }, (_, i) => { const d = new Date(a + i * step); return `${d.getDate()}.${d.getMonth() + 1}` })
          return <Lines labels={labels} series={[
            { name: 'התקופה הנמדדת (€ אלפים)', color: '#8cc63f', values: labels.map((_, i) => Math.round(sumIn(a + i * step, a + (i + 1) * step + (i === 5 ? 1 : 0)) / 1000)) },
            { name: 'התקופה הקודמת (€ אלפים)', color: '#4447ee', values: labels.map((_, i) => Math.round(sumIn(a - (b - a) + i * step, a - (b - a) + (i + 1) * step) / 1000)) },
          ]} />
        })()}
      </section>
      <section className="card overflow-x-auto">
        <h2 className="px-5 pt-4 text-[1.12rem] font-normal text-[#2f3a43]">לוח תוצאות לפי נציגים</h2>
        <table className="tbl mt-3">
          <thead>
            <tr><th rowSpan={2}>שם הנציג</th>
              {([['מתעניינים שטופלו', 3, '#4447ee'], ['פגישות', 3, '#f5a623'], ['הזדמנויות מכירה', 4, '#a763c9'], ['עסקאות', 4, '#8cc63f']] as [string, number, string][]).map(([t, n, c]) => <th key={t} colSpan={n} className="!text-center !text-slate-700" style={{ borderBottom: `3px solid ${c}` }}>{t}</th>)}</tr>
            <tr>{head2.map((h) => <th key={h} className="!text-center">{h}</th>)}</tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const r = (byRep.data ?? []).find((x) => x.key === u.full_name)
              const um = ms.filter((m) => m.owner_id === u.id); const uo = opened.filter((o) => o.owner_id === u.id); const uw = won.filter((o) => o.owner_id === u.id)
              const ul = lost.filter((o) => o.owner_id === u.id); const tg = target(u.id); const handled = r ? r.handled + r.not_relevant : 0
              return (
                <tr key={u.id}>
                  <td className="font-semibold">{userName(u.id)}</td>
                  {cell(r?.returning_leads ?? 0, '', '', L1(u.full_name, 'returning'))}{cell(r ? r.leads - r.returning_leads : 0, r ? `(${pct(r.leads - r.returning_leads, r.leads)})` : '', '', L1(u.full_name, 'new'))}{cell(handled, '', '', L1(u.full_name, 'treated'))}
                  {cell(um.length, '', '', M(`פגישות שתואמו: ${u.full_name}`, um))}{cell(um.filter((m) => order.get(m.id) === 1).length, `(${pct(um.filter((m) => order.get(m.id) === 1).length, um.length)})`, '', M(`פגישה ראשונה: ${u.full_name}`, um.filter((m) => order.get(m.id) === 1)))}{cell(um.filter((m) => (order.get(m.id) ?? 0) > 1).length, `(${pct(um.filter((m) => (order.get(m.id) ?? 0) > 1).length, um.length)})`, '', M(`פגישה 2+: ${u.full_name}`, um.filter((m) => (order.get(m.id) ?? 0) > 1)))}
                  {cell(uo.length, '', '', O(`הזדמנויות שנפתחו: ${u.full_name}`, uo))}{cell(uo.filter((o) => o.status === 'won').length, `(${pct(uo.filter((o) => o.status === 'won').length, uo.length)})`, '', O(`הזדמנויות שהפכו לעסקה: ${u.full_name}`, uo.filter((o) => o.status === 'won')))}{cell(stale.filter((o) => o.owner_id === u.id).length, '', '', O(`הזדמנויות מוזנחות: ${u.full_name}`, stale.filter((o) => o.owner_id === u.id)))}{cell(ul.length, '', '!text-alert', O(`לא רלוונטי: ${u.full_name}`, ul))}
                  {cell(tg)}{cell(uw.length, moneyAll(sumByCur(uw), ''), '', O(`עסקאות שנחתמו: ${u.full_name}`, uw))}{cell(tg ? uw.length - tg : '')}{cell(ul.length, '', '', O(`עסקאות שבוטלו: ${u.full_name}`, ul))}
                </tr>
              )
            })}
            <tr className="[&>td]:!bg-[#f1f3f8] [&>td]:!font-semibold [&>td]:!text-ink"><td>סה"כ</td>{cell(L.ret, '', '', L1(null, 'returning'))}{cell(L.leads - L.ret, '', '', L1(null, 'new'))}{cell(L.handled, '', '', L1(null, 'treated'))}
              {cell(ms.length, '', '', M('פגישות שתואמו', ms))}{cell(first.length, '', '', M('פגישה ראשונה', first))}{cell(again.length, '', '', M('פגישה 2+', again))}
              {cell(opened.length, '', '', O('הזדמנויות שנפתחו', opened))}{cell(opened.filter((o) => o.status === 'won').length, '', '', O('הזדמנויות שהפכו לעסקה', opened.filter((o) => o.status === 'won')))}{cell(stale.length, '', '', O('הזדמנויות מוזנחות', stale))}{cell(lost.length, '', '', O('לא רלוונטי', lost))}
              {cell(teamTarget || '')}{cell(won.length, '', '', O('עסקאות שנחתמו', won))}{cell(teamTarget ? won.length - teamTarget : '')}{cell(lost.length, '', '', O('עסקאות שבוטלו', lost))}</tr>
          </tbody>
        </table>
      </section>
    </div>
  )
}

export default function Reports() {
  const [id, setId] = useState('sales')
  const [range, setRange] = useState(initialRange('90'))
  const sales = id === 'sales'
  const security = id === 'security'
  const special = id === 'monthly-summary' ? { id, name: 'דוח חודשי', about: 'כמה לידים נכנסו, כמה פגישות היו וכמה עסקאות נסגרו בחודש, מול החודש הקודם.' } : id === 'export' ? { id, name: 'ייצוא מודולרי', about: 'בונים רשימת מתעניינים לפי תנאים (למשל: היו בפגישה ולא התקדמו) ומורידים אותה ל-Excel עם טלפונים ומיילים.' } : id === 'builder' ? { id, name: 'דוח מודולרי', about: 'בונים דוח לפי מה שצריך: בוחרים לפי מה לקבץ ואילו נתונים להציג, ושומרים לשימוש חוזר.' } : null
  const ex = special ?? (sales ? { id: 'sales', name: 'דו"ח מכירות', about: 'מה קרה בתקופה הנבחרת: ריכוז וניתוח של פעילות המכירות.' } : security ? { id: 'security', name: 'אבטחה', about: 'כל יצירה, עדכון ומחיקה במערכת: מי ביצע ומתי.' } : extra.find((r) => r.id === id))
  const rep = reports.find((r) => r.id === id) ?? reports[0]
  const { from, to } = rangeIso(range)
  const q = useQuery({ queryKey: ['leads', 'report', rep.dim, from, to, range.reps], queryFn: () => api.report(rep.dim, from, to, range.reps), enabled: !ex })
  let rows = q.data ?? []
  if (rep.dim === 'day' || rep.dim === 'month' || rep.dim === 'hour') rows = [...rows].sort((a, b) => (a.key < b.key ? 1 : -1))
  const label = (r: ReportRow) => rep.dim === 'status' ? leadStatusLabel[r.key as keyof typeof leadStatusLabel] ?? r.key : rep.dim === 'weekday' ? days[Number(r.key)] : r.key
  const tot = rows.reduce((t, r) => ({ leads: t.leads + r.leads, handled: t.handled + r.handled, unhandled: t.unhandled + r.unhandled, meetings: t.meetings + r.meetings, won: t.won + r.won, won_value: t.won_value + Number(r.won_value), cost: t.cost + (r.cost ?? 0) }),
    { leads: 0, handled: 0, unhandled: 0, meetings: 0, won: 0, won_value: 0, cost: 0 })

  const cols: [string, (r: ReportRow) => string | number][] = [
    ['לידים', (r) => r.leads], ['טופלו', (r) => r.handled], ['לא טופלו', (r) => r.unhandled], ['% טיפול', (r) => pct(r.handled + r.not_relevant, r.leads)],
    ['פגישות', (r) => r.meetings], ['ליד ← פגישה', (r) => pct(r.meetings, r.leads)], ['מכירות', (r) => r.won], ['פגישה ← סגירה', (r) => pct(r.won, r.meetings)],
    ['היקף מכירות', (r) => eur(Number(r.won_value)) || '—'], ['זמן תגובה', (r) => mins(r.avg_response_min)],
    ...(rep.cost ? [['עלות', (r: ReportRow) => (r.cost == null ? '—' : '₪' + r.cost.toLocaleString())], ['עלות לליד', (r: ReportRow) => (r.cost == null || !r.leads ? '—' : '₪' + Math.round(r.cost / r.leads).toLocaleString())],
      ['עלות לפגישה', (r: ReportRow) => (r.cost == null || !r.meetings ? '—' : '₪' + Math.round(r.cost / r.meetings).toLocaleString())]] as [string, (r: ReportRow) => string | number][] : []),
  ]
  const dm: Record<string, DrillMetric> = { 'לידים': 'leads', 'טופלו': 'handled', 'לא טופלו': 'unhandled', 'פגישות': 'meetings', 'מכירות': 'won' }
  const [drill, setDrill] = useState<{ k: string; label: string; metric: DrillMetric } | null>(null)
  const funnel = [['לידים', tot.leads], ['טופלו', tot.handled], ['פגישות', tot.meetings], ['מכירות', tot.won]] as [string, number][]

  return (
    <div className="space-y-4 p-4 sm:p-6">
      {drill && !ex && <Drill dim={rep.dim} k={drill.k} label={drill.label} metric={drill.metric} from={from} to={to} reps={range.reps} onClose={() => setDrill(null)} />}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">דוחות</h1>
        {!ex && <Btn onClick={() => downloadCsv(`${rep.name}-${range.from}_${range.to}.csv`, [[rep.name, ...cols.map((c) => c[0])], ...rows.map((r) => [label(r), ...cols.map((c) => c[1](r))])])}><Download size={15} />ייצוא ל-Excel</Btn>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="רשימת דוחות">
          {[{ id: 'sales', name: 'דו"ח מכירות' }, { id: 'monthly-summary', name: 'דוח חודשי' }, { id: 'builder', name: 'דוח מודולרי' }, { id: 'export', name: 'ייצוא מודולרי' }, ...reports, ...extra, { id: 'security', name: 'אבטחה' }].map((r) => <button key={r.id} onClick={() => setId(r.id)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-right text-sm ${id === r.id ? 'bg-white font-medium text-brand shadow-card ring-1 ring-line' : 'text-slate-600 hover:bg-white/70'}`}>{r.name}</button>)}
        </nav>
        <div className="min-w-0 space-y-4">
          {id !== 'monthly-summary' && id !== 'export' && <RangeBar value={range} onChange={setRange} />}
          <p className="text-sm text-slate-600">{(ex ?? rep).about}</p>
          {id === 'export' ? <SegmentExport /> : id === 'monthly-summary' ? <MonthlyReport /> : id === 'builder' ? <ReportBuilder from={from} to={to} reps={range.reps} /> : sales ? <SalesBoard from={from} to={to} reps={range.reps} /> : security ? <SecurityReport from={from} to={to} /> : ex ? <ExtraReport id={ex.id} from={from} to={to} reps={range.reps} /> : q.error != null ? <ErrorNote error={q.error} /> : q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title="אין נתונים בתקופה שנבחרה" hint="אפשר להרחיב את טווח התאריכים." /></div> : <>
            {id === 'journey' || id === 'conversion' ? (
              <div className="card grid gap-3 p-5 sm:grid-cols-4">
                {funnel.map(([l, v], i) => (
                  <div key={l}>
                    <div className="text-xs text-slate-500">{l}</div>
                    <div className="mt-1 text-3xl font-bold text-ink">{v.toLocaleString()}</div>
                    <div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand" style={{ width: `${tot.leads ? (v / tot.leads) * 100 : 0}%` }} /></div>
                    <div className="mt-1 text-xs text-slate-500">{i === 0 ? 'נקודת ההתחלה' : `${pct(v, funnel[i - 1][1])} מהשלב הקודם`}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="card p-5"><HBars rows={rows.slice(0, 10).map((r) => ({ label: label(r), value: r.leads, hint: `${r.meetings} פגישות · ${r.won} מכירות` }))} /></div>
            )}
            <div className="card overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>{rep.name}</th>{cols.map((c) => <th key={c[0]}>{c[0]}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r) => <tr key={r.key}><td className="font-medium !text-ink">{label(r)}</td>{cols.map((c) => <td key={c[0]}>{dm[c[0]] ? <Num v={c[1](r)} onClick={() => setDrill({ k: r.key, label: label(r), metric: dm[c[0]] })} /> : c[1](r)}</td>)}</tr>)}
                  <tr className="font-semibold"><td className="!text-ink">סה"כ</td><td>{tot.leads}</td><td>{tot.handled}</td><td>{tot.unhandled}</td><td>{pct(tot.leads - tot.unhandled, tot.leads)}</td>
                    <td>{tot.meetings}</td><td>{pct(tot.meetings, tot.leads)}</td><td>{tot.won}</td><td>{pct(tot.won, tot.meetings)}</td><td>{eur(tot.won_value) || '—'}</td><td />
                    {rep.cost && <><td>₪{tot.cost.toLocaleString()}</td><td>{tot.leads ? '₪' + Math.round(tot.cost / tot.leads).toLocaleString() : '—'}</td><td>{tot.meetings ? '₪' + Math.round(tot.cost / tot.meetings).toLocaleString() : '—'}</td></>}
                  </tr>
                </tbody>
              </table>
            </div>
          </>}
        </div>
      </div>
    </div>
  )
}

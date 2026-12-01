import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { api } from '../lib/api'
import type { Opportunity, ReportDim, ReportRow } from '../lib/types'
import { useApp } from '../lib/store'
import { downloadCsv, leadStatusLabel } from '../lib/util'
import RangeBar, { initialRange, rangeIso } from '../components/RangeBar'
import { HBars, eur } from '../components/charts'
import { Btn, Empty, ErrorNote, Spinner } from '../components/ui'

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
  { id: 's-report', name: 'דו"ח מכירות', by: 'owner', about: 'הזדמנויות, מכירות והיקף לכל איש מכירות.' },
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
  const opps = useQuery({ queryKey: ['opportunities', 'report', reps], queryFn: () => api.listOpportunities({ ownerIds: reps.length ? reps : undefined }), enabled: r.by !== 'meetings' })
  const meets = useQuery({ queryKey: ['activities', 'report', from, to, reps], queryFn: () => api.listActivities({ from, to, kinds: ['meeting'], ownerIds: reps.length ? reps : undefined, status: 'all' }), enabled: r.by === 'meetings' })
  if (opps.isLoading || meets.isLoading) return <Spinner />
  if ((opps.error ?? meets.error) != null) return <ErrorNote error={opps.error ?? meets.error} />
  let head: string[]; let body: (string | number)[][]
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
    if (r.by === 'reason') { head = ['סיבה', 'עסקאות', 'היקף שאבד']; body = rows.map(([k, v]) => [k, v.length, eur(v.reduce((t, o) => t + net(o), 0))]) }
    else {
      head = [r.by === 'owner' ? 'איש מכירות' : r.by === 'project' ? 'פרויקט' : r.by === 'month' ? 'חודש' : 'יום', 'הזדמנויות', 'פתוחות', 'מכירות', 'היקף מכירות', 'הנחות', 'עסקה ממוצעת', 'הפסדים', '% סגירה']
      body = rows.map(([k, v]) => {
        const won = v.filter((o) => o.status === 'won'); const lost = v.filter((o) => o.status === 'lost' || o.status === 'cancelled')
        const val = won.reduce((t, o) => t + net(o), 0)
        return [k, v.length, v.filter((o) => o.status === 'open').length, won.length, eur(val) || '—', eur(won.reduce((t, o) => t + (o.discount ?? 0), 0)) || '—', won.length ? eur(val / won.length) : '—', lost.length, pct(won.length, won.length + lost.length)]
      })
    }
  }
  return (
    <>
      <div className="flex justify-end"><Btn size="sm" onClick={() => downloadCsv(`${r.name}.csv`, [head, ...body])}><Download size={14} />ייצוא ל-Excel</Btn></div>
      {body.length === 0 ? <div className="card"><Empty title="אין נתונים בתקופה שנבחרה" /></div> : (
        <div className="card overflow-x-auto"><table className="tbl"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{body.map((row) => <tr key={String(row[0])}>{row.map((v, i) => <td key={i} className={i === 0 ? 'font-medium !text-ink' : ''}>{v}</td>)}</tr>)}</tbody></table></div>
      )}
    </>
  )
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
const mins = (m: number | null) => (m == null ? '—' : m < 60 ? `${Math.round(m)} דק׳` : `${(m / 60).toFixed(1)} שע׳`)
const days = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']

export default function Reports() {
  const [id, setId] = useState('marketing')
  const [range, setRange] = useState(initialRange('90'))
  const ex = extra.find((r) => r.id === id)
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
  const funnel = [['לידים', tot.leads], ['טופלו', tot.handled], ['פגישות', tot.meetings], ['מכירות', tot.won]] as [string, number][]

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">דוחות</h1>
        {!ex && <Btn onClick={() => downloadCsv(`${rep.name}-${range.from}_${range.to}.csv`, [[rep.name, ...cols.map((c) => c[0])], ...rows.map((r) => [label(r), ...cols.map((c) => c[1](r))])])}><Download size={15} />ייצוא ל-Excel</Btn>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="רשימת דוחות">
          {[...reports, ...extra].map((r) => <button key={r.id} onClick={() => setId(r.id)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-right text-sm ${id === r.id ? 'bg-white font-medium text-brand shadow-card ring-1 ring-line' : 'text-slate-600 hover:bg-white/70'}`}>{r.name}</button>)}
        </nav>
        <div className="min-w-0 space-y-4">
          <RangeBar value={range} onChange={setRange} />
          <p className="text-sm text-slate-600">{(ex ?? rep).about}</p>
          {ex ? <ExtraReport id={ex.id} from={from} to={to} reps={range.reps} /> : q.error != null ? <ErrorNote error={q.error} /> : q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title="אין נתונים בתקופה שנבחרה" hint="אפשר להרחיב את טווח התאריכים." /></div> : <>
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
                  {rows.map((r) => <tr key={r.key}><td className="font-medium !text-ink">{label(r)}</td>{cols.map((c) => <td key={c[0]}>{c[1](r)}</td>)}</tr>)}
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

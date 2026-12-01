import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer, Save, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { ReportDim, ReportRow } from '../lib/types'
import { downloadCsv, leadStatusLabel } from '../lib/util'
import { Btn, Empty, ErrorNote, Spinner } from './ui'
import { HBars } from './charts'
import { DealsDialog, MeetingsDialog, moneyAll, sumByCur } from './DealsDialog'

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
const dims: [ReportDim, string][] = [['month', 'חודש'], ['day', 'יום'], ['weekday', 'יום בשבוע'], ['hour', 'שעה'], ['media', 'מקור הגעה'], ['campaign', 'קמפיין'], ['rep', 'נציג'], ['project', 'פרויקט'],
  ['contact_status', 'סטטוס מתעניין'], ['status', 'סטטוס ליד'], ['stage', 'תחנת פייפליין'], ['city', 'עיר'], ['device', 'מכשיר'], ['interface', 'ממשק'], ['utm_source', 'utm_source'], ['utm_medium', 'utm_medium']]
type Metric = { key: string; label: string; get: (r: ReportRow) => number | string; sum?: (rows: ReportRow[]) => number | string }
const n = (f: (r: ReportRow) => number): Pick<Metric, 'get' | 'sum'> => ({ get: f, sum: (rows) => rows.reduce((t, r) => t + f(r), 0) })
const tot = (rows: ReportRow[], f: (r: ReportRow) => number) => rows.reduce((t, r) => t + f(r), 0)
export const metrics: Metric[] = [
  { key: 'leads', label: 'לידים', ...n((r) => r.leads) },
  { key: 'new', label: 'לידים חדשים', ...n((r) => r.leads - r.returning_leads) },
  { key: 'returning', label: 'לידים חוזרים', ...n((r) => r.returning_leads) },
  { key: 'handled', label: 'טופלו', ...n((r) => r.handled) },
  { key: 'unhandled', label: 'לא טופלו', ...n((r) => r.unhandled) },
  { key: 'not_relevant', label: 'לא רלוונטי', ...n((r) => r.not_relevant) },
  { key: 'p_handled', label: '% טיפול', get: (r) => pct(r.handled + r.not_relevant, r.leads), sum: (rows) => pct(tot(rows, (r) => r.handled + r.not_relevant), tot(rows, (r) => r.leads)) },
  { key: 'p_nr', label: '% לא רלוונטי', get: (r) => pct(r.not_relevant, r.leads), sum: (rows) => pct(tot(rows, (r) => r.not_relevant), tot(rows, (r) => r.leads)) },
  { key: 'meetings', label: 'פגישות', ...n((r) => r.meetings) },
  { key: 'p_meet', label: 'ליד ← פגישה', get: (r) => pct(r.meetings, r.leads), sum: (rows) => pct(tot(rows, (r) => r.meetings), tot(rows, (r) => r.leads)) },
  { key: 'won', label: 'עסקאות', ...n((r) => r.won) },
  { key: 'p_won', label: 'פגישה ← עסקה', get: (r) => pct(r.won, r.meetings), sum: (rows) => pct(tot(rows, (r) => r.won), tot(rows, (r) => r.meetings)) },
  { key: 'won_value', label: 'היקף עסקאות', get: (r) => Math.round(Number(r.won_value)).toLocaleString('en-US'), sum: (rows) => Math.round(tot(rows, (r) => Number(r.won_value))).toLocaleString('en-US') },
  { key: 'response', label: 'זמן תגובה (דק׳)', get: (r) => (r.avg_response_min == null ? '—' : Math.round(r.avg_response_min)), sum: () => '' },
]
type Preset = { name: string; dim: ReportDim; cols: string[] }
const KEY = 'reports.builder.presets'
const load = (): Preset[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Preset[] } catch { return [] } }
const weekdays = ['', 'ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']

/** דוח מודולרי: בוחרים לפי מה לקבץ ואילו נתונים להציג, ושומרים את הדוח לשימוש חוזר */
export function ReportBuilder({ from, to, reps }: { from: string; to: string; reps: string[] }) {
  const [dim, setDim] = useState<ReportDim>('month')
  const [cols, setCols] = useState<string[]>(['leads', 'new', 'returning', 'meetings', 'won', 'won_value'])
  const [presets, setPresets] = useState<Preset[]>(load)
  const [name, setName] = useState('')
  const q = useQuery({ queryKey: ['leads', 'report', dim, from, to, reps], queryFn: () => api.report(dim, from, to, reps) })
  const time = dim === 'month' || dim === 'day' || dim === 'hour' || dim === 'weekday'
  const rows = [...(q.data ?? [])].sort((a, b) => (time ? (a.key < b.key ? -1 : 1) : b.leads - a.leads))
  const label = (r: ReportRow) => dim === 'status' ? leadStatusLabel[r.key as keyof typeof leadStatusLabel] ?? r.key : dim === 'weekday' ? weekdays[Number(r.key)] ?? r.key : dim === 'month' ? r.key.split('-').reverse().join('/') : r.key || 'לא צוין'
  const ms = metrics.filter((m) => cols.includes(m.key))
  const dimName = dims.find((d) => d[0] === dim)![1]
  const persist = (p: Preset[]) => { setPresets(p); try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* אין אחסון */ } }
  const table = [[dimName, ...ms.map((m) => m.label)], ...rows.map((r) => [label(r), ...ms.map((m) => m.get(r))]), ['סה"כ', ...ms.map((m) => m.sum?.(rows) ?? '')]]
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">לקבץ לפי</span>
          <select className="field !w-auto !py-1.5" value={dim} onChange={(e) => setDim(e.target.value as ReportDim)}>{dims.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {presets.length > 0 && <><span className="mr-3 text-slate-600">דוחות שמורים</span>
            {presets.map((p) => <span key={p.name} className="inline-flex items-center overflow-hidden rounded-full border border-line bg-white text-xs"><button className="px-2.5 py-1 hover:bg-brand-soft" onClick={() => { setDim(p.dim); setCols(p.cols) }}>{p.name}</button><button aria-label={`מחיקת ${p.name}`} className="px-1.5 py-1 text-slate-400 hover:text-alert" onClick={() => persist(presets.filter((x) => x.name !== p.name))}><Trash2 size={12} /></button></span>)}</>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {metrics.map((m) => { const on = cols.includes(m.key); return <button key={m.key} aria-pressed={on} onClick={() => setCols(on ? cols.filter((c) => c !== m.key) : [...cols, m.key])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-slate-400'}`}>{m.label}</button> })}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <input className="field !w-48 !py-1.5 text-xs" placeholder="שם לדוח, למשל: לידים לפי מקור" value={name} onChange={(e) => setName(e.target.value)} />
          <Btn size="sm" disabled={!name.trim()} onClick={() => { persist([...presets.filter((p) => p.name !== name.trim()), { name: name.trim(), dim, cols }]); setName('') }}><Save size={14} />שמירת הדוח</Btn>
          <span className="mr-auto flex gap-2"><Btn size="sm" onClick={() => window.print()}><Printer size={14} />הדפסה</Btn><Btn size="sm" onClick={() => downloadCsv(`דוח-${dimName}.csv`, table)}><Download size={14} />Excel</Btn></span>
        </div>
      </section>
      {q.error != null ? <ErrorNote error={q.error} /> : q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title="אין נתונים בתקופה שנבחרה" /></div> : (
        <div id="print-area" className="space-y-4">
          {!time && <div className="card p-5"><HBars rows={rows.slice(0, 10).map((r) => ({ label: label(r), value: r.leads, hint: `${r.meetings} פגישות · ${r.won} עסקאות` }))} /></div>}
          <div className="card overflow-x-auto"><table className="tbl tbl-center"><thead><tr>{table[0].map((h) => <th key={String(h)}>{h}</th>)}</tr></thead>
            <tbody>{table.slice(1).map((r, i) => <tr key={i} className={i === table.length - 2 ? '[&>td]:!bg-[#f1f3f8] [&>td]:!font-semibold' : ''}>{r.map((v, k) => <td key={k} className={k === 0 ? '!text-right font-medium !text-ink' : 'num'}>{v}</td>)}</tr>)}</tbody></table></div>
        </div>
      )}
    </div>
  )
}

/** דוח חודשי: כמה לידים נכנסו, כמה פגישות היו וכמה עסקאות נסגרו, מול החודש הקודם, לפי מקור ולפי נציג */
export function MonthlyReport() {
  const now = new Date()
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  const [list, setList] = useState<'won' | 'meetings' | null>(null)
  const { lookups, userName } = useApp()
  const [drill, setDrill] = useState<{ by: 'media' | 'rep'; key: string } | null>(null)
  const [y, m] = month.split('-').map(Number)
  const range = (off: number): [string, string] => [new Date(y, m - 1 + off, 1).toISOString(), new Date(y, m + off, 0, 23, 59, 59).toISOString()]
  const [from, to] = range(0); const [pf, pt] = range(-1)
  const media = useQuery({ queryKey: ['leads', 'report', 'media', from, to], queryFn: () => api.report('media', from, to) })
  const reps = useQuery({ queryKey: ['leads', 'report', 'rep', from, to], queryFn: () => api.report('rep', from, to) })
  const prev = useQuery({ queryKey: ['leads', 'report', 'media', pf, pt], queryFn: () => api.report('media', pf, pt) })
  const meets = useQuery({ queryKey: ['activities', 'monthly', pf, to], queryFn: () => api.listActivities({ from: pf, to, kinds: ['meeting'], status: 'all' }) })
  const opps = useQuery({ queryKey: ['opportunities', 'report', []], queryFn: () => api.listOpportunities({}) })
  // לחיצה על "עסקאות" בשורה: הלידים של החודש מאותו מקור / נציג, והעסקאות שנסגרו למתעניינים האלה
  const monthLeads = useQuery({ queryKey: ['leads', 'monthly-drill', from, to], queryFn: () => api.listLeads({ page: 0, pageSize: 1000, from, to }), enabled: !!drill })
  if (media.isLoading || reps.isLoading || prev.isLoading || meets.isLoading || opps.isLoading) return <Spinner />
  const err = media.error ?? reps.error ?? prev.error ?? meets.error ?? opps.error
  if (err != null) return <ErrorNote error={err} />
  const inR = (d: string | null | undefined, a: string, b: string) => !!d && d >= a && d <= b
  const sum = (rows: ReportRow[] | undefined, f: (r: ReportRow) => number) => (rows ?? []).reduce((t, r) => t + f(r), 0)
  const mAll = meets.data ?? []
  const mNow = mAll.filter((a) => inR(a.start_at, from, to) && a.status !== 'cancelled'), mPrev = mAll.filter((a) => inR(a.start_at, pf, pt) && a.status !== 'cancelled')
  const won = (opps.data ?? []).filter((o) => o.status === 'won' && inR(o.closed_at, from, to)), wonPrev = (opps.data ?? []).filter((o) => o.status === 'won' && inR(o.closed_at, pf, pt))
  const leads = sum(media.data, (r) => r.leads), leadsPrev = sum(prev.data, (r) => r.leads), ret = sum(media.data, (r) => r.returning_leads), nr = sum(media.data, (r) => r.not_relevant)
  const delta = (a: number, b: number) => (b ? `${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)}% מול החודש הקודם (${b})` : 'אין נתוני חודש קודם')
  const cards: [string, string, string, string, (() => void)?][] = [
    ['לידים שנכנסו', leads.toLocaleString(), delta(leads, leadsPrev), '#29abe2'],
    ['לידים חדשים / חוזרים', `${leads - ret} / ${ret}`, `${nr} לא רלוונטי (${pct(nr, leads)})`, '#1a8fe3'],
    ['פגישות שנקבעו', String(mNow.length), delta(mNow.length, mPrev.length), '#f5a623', () => setList('meetings')],
    ['פגישות שהתקיימו', String(mNow.filter((a) => a.status === 'done').length), `${pct(mNow.length, leads)} מהלידים הגיעו לפגישה`, '#7aa800', () => setList('meetings')],
    ['עסקאות שנסגרו', String(won.length), delta(won.length, wonPrev.length), '#8cc63f', () => setList('won')],
    ['היקף עסקאות', moneyAll(sumByCur(won), '—'), `חודש קודם: ${moneyAll(sumByCur(wonPrev), '—')}`, '#a763c9', () => setList('won')],
  ]
  const tbl = (title: string, rows: ReportRow[] | undefined, by: 'media' | 'rep') => {
    const r = [...(rows ?? [])].sort((a, b) => b.leads - a.leads)
    return (
      <section className="card overflow-x-auto"><h2 className="px-4 pt-3 text-sm font-bold text-ink">{title}</h2>
        <table className="tbl tbl-center mt-2"><thead><tr>{[title.replace('לפי ', ''), 'לידים', 'חדשים', 'חוזרים', 'לא רלוונטי', 'פגישות', 'ליד ← פגישה', 'עסקאות'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{r.map((x) => <tr key={x.key}><td className="!text-right font-medium !text-ink">{x.key || 'לא צוין'}</td><td>{x.leads}</td><td>{x.leads - x.returning_leads}</td><td>{x.returning_leads}</td><td>{x.not_relevant}</td><td>{x.meetings}</td><td>{pct(x.meetings, x.leads)}</td>
            <td>{x.won > 0 ? <button title="מי אלה? לחיצה מציגה את העסקאות" className="rounded px-2 font-semibold text-brand underline decoration-dotted underline-offset-4 hover:bg-brand-soft" onClick={() => setDrill({ by, key: x.key })}>{x.won}</button> : 0}</td></tr>)}
            <tr className="[&>td]:!bg-[#f1f3f8] [&>td]:!font-semibold"><td className="!text-right">סה"כ</td><td>{sum(r, (x) => x.leads)}</td><td>{sum(r, (x) => x.leads - x.returning_leads)}</td><td>{sum(r, (x) => x.returning_leads)}</td><td>{sum(r, (x) => x.not_relevant)}</td><td>{sum(r, (x) => x.meetings)}</td><td>{pct(sum(r, (x) => x.meetings), sum(r, (x) => x.leads))}</td><td>{sum(r, (x) => x.won)}</td></tr></tbody></table></section>
    )
  }
  const csv = () => downloadCsv(`דוח-חודשי-${month}.csv`, [['דוח חודשי', month], ...cards.map((c) => [c[0], c[1], c[2]]), [], ['מקור הגעה', 'לידים', 'חדשים', 'חוזרים', 'לא רלוונטי', 'פגישות', 'עסקאות'],
    ...(media.data ?? []).map((x) => [x.key, x.leads, x.leads - x.returning_leads, x.returning_leads, x.not_relevant, x.meetings, x.won]), [], ['נציג', 'לידים', 'חדשים', 'חוזרים', 'לא רלוונטי', 'פגישות', 'עסקאות'],
    ...(reps.data ?? []).map((x) => [x.key, x.leads, x.leads - x.returning_leads, x.returning_leads, x.not_relevant, x.meetings, x.won])])
  return (
    <div className="space-y-4">
      {drill && (monthLeads.isLoading ? <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30"><Spinner /></div> : (() => {
        const name = (l: { media_id: string | null; rep_id: string | null }) => drill.by === 'media' ? lookups.media.find((x) => x.id === l.media_id)?.name ?? 'ללא מקור' : userName(l.rep_id) || 'לא משויך'
        const ids = new Set((monthLeads.data?.rows ?? []).filter((l) => name(l) === drill.key).map((l) => l.contact_id))
        return <DealsDialog title={`עסקאות של לידים מ-${m}/${y}: ${drill.key}`} sub="מתעניינים שהשאירו ליד בחודש הזה וסגרו עסקה" opps={(opps.data ?? []).filter((o) => o.status === 'won' && ids.has(o.contact_id))} onClose={() => setDrill(null)} />
      })())}
      {list === 'won' && <DealsDialog title={`עסקאות שנסגרו ב-${m}/${y}`} opps={won} onClose={() => setList(null)} />}
      {list === 'meetings' && <MeetingsDialog title={`פגישות ב-${m}/${y}`} meetings={mNow} onClose={() => setList(null)} />}
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-slate-600">חודש <input type="month" className="field mr-1 !w-auto !py-1.5" value={month} max={`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
        <span className="mr-auto flex gap-2"><Btn size="sm" onClick={() => window.print()}><Printer size={14} />הדפסה / PDF</Btn><Btn size="sm" onClick={csv}><Download size={14} />Excel</Btn></span>
      </div>
      <div id="print-area" className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(([l, v, sub, c, fn]) => (
            <div key={l} role={fn ? 'button' : undefined} tabIndex={fn ? 0 : undefined} onClick={fn} className={`card p-4 ${fn ? 'cursor-pointer hover:border-brand' : ''}`} style={{ borderRight: `4px solid ${c}` }}>
              <div className="text-xs text-slate-500">{l}</div><div className="num mt-1 text-[1.7rem] font-semibold leading-tight text-ink">{v}</div><div className="mt-1 text-[11.5px] text-slate-500">{sub}</div>
            </div>
          ))}
        </div>
        {tbl('לפי מקור הגעה', media.data, 'media')}
        {tbl('לפי נציג', reps.data, 'rep')}
      </div>
    </div>
  )
}

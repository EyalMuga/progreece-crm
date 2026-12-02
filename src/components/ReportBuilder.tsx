import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Printer, Save, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { ReportDim, ReportRow } from '../lib/types'
import { downloadCsv, leadStatusLabel, statMeeting } from '../lib/util'
import { Btn, Empty, ErrorNote, Spinner } from './ui'
import { HBars } from './charts'
import { DealsDialog, LeadsDialog, MeetingsDialog, moneyAll, sumByCur } from './DealsDialog'
import type { LeadRow } from '../lib/types'

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')
export type DrillMetric = 'treated' | 'leads' | 'new' | 'returning' | 'handled' | 'unhandled' | 'not_relevant' | 'meetings' | 'won'
const drillLabel: Record<DrillMetric, string> = { treated: tx('מתעניינים שטופלו'), leads: tx('לידים'), new: tx('לידים חדשים'), returning: tx('לידים חוזרים'), handled: tx('לידים שטופלו'), unhandled: tx('לידים שלא טופלו'), not_relevant: tx('לא רלוונטי'), meetings: tx('פגישות'), won: tx('עסקאות') }
export const isDrill = (k: string): k is DrillMetric => k in drillLabel
const tzFmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', hour12: false, ...o })
const fDay = tzFmt({ year: 'numeric', month: '2-digit', day: '2-digit' }), fHour = tzFmt({ hour: '2-digit' }), fWd = tzFmt({ weekday: 'short' })

/** "מי אלה?": הרשומות שמאחורי מספר בדוח. null בשדה key = כל השורות (שורת הסיכום) */
export function Drill({ dim, k, metric, from, to, reps, label, onClose }: { dim: ReportDim; k: string | null; metric: DrillMetric; from: string; to: string; reps?: string[]; label?: string; onClose: () => void }) {
  const { lookups, userName, account } = useApp()
  const signingInStats = account.settings?.signing_in_stats?.on === true
  const leads = useQuery({ queryKey: ['leads', 'drill', from, to, reps], queryFn: () => api.listLeads({ page: 0, pageSize: 1000, from, to, repIds: reps?.length ? reps : undefined }) })
  const opps = useQuery({ queryKey: ['opportunities', 'report', []], queryFn: () => api.listOpportunities({}), enabled: metric === 'won' })
  const meets = useQuery({ queryKey: ['activities', 'drill-meet', from], queryFn: () => api.listActivities({ from, to: new Date(Date.now() + 90 * 864e5).toISOString(), kinds: ['meeting'], status: 'all' }), enabled: metric === 'meetings' })
  if (leads.isLoading || opps.isLoading || meets.isLoading) return <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30"><Spinner /></div>
  const keyOf = (l: LeadRow): string => {
    const d = new Date(l.created_at)
    switch (dim) {
      case 'media': return lookups.media.find((x) => x.id === l.media_id)?.name ?? tx('ללא מקור')
      case 'rep': return userName(l.rep_id) || tx('לא משויך')
      case 'status': return l.status
      case 'contact_status': return lookups.statuses.find((x) => x.id === l.contact_status_id)?.name ?? tx('ללא סטטוס')
      case 'stage': return lookups.stages.find((x) => x.id === l.stage_id)?.name ?? tx('ללא תחנה')
      case 'project': return lookups.projects.find((x) => x.id === l.project_id)?.name ?? tx('ללא פרויקט')
      case 'campaign': return l.campaign || l.utm_campaign || tx('ללא קמפיין')
      case 'device': return l.device || tx('לא ידוע')
      case 'utm_source': return l.utm_source || tx('ללא')
      case 'utm_medium': return l.utm_medium || tx('ללא')
      case 'day': return fDay.format(d)
      case 'month': return fDay.format(d).slice(0, 7)
      case 'hour': return `${fHour.format(d).slice(0, 2).replace('24', '00')}:00`
      case 'weekday': return String(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(fWd.format(d)) + 1)
      default: return ''
    }
  }
  const exact = dim !== 'city' && dim !== 'interface'   // בממדים האלה אין לנו את הנתון ברשימה, מציגים את כל התקופה
  const base = (leads.data?.rows ?? []).filter((l) => k == null || !exact || keyOf(l) === k)
  const list = base.filter((l) => metric === 'new' ? !l.is_returning : metric === 'returning' ? l.is_returning : metric === 'handled' ? l.status === 'handled' : metric === 'treated' ? l.status !== 'new' : metric === 'unhandled' ? l.status === 'new' : metric === 'not_relevant' ? l.status === 'not_relevant' : true)
  const title = `${drillLabel[metric]}${k != null ? `: ${label ?? k}` : ''}`
  const sub = !exact && k != null ? tx('בממד הזה מוצגות כל הרשומות של התקופה') : undefined
  const first = new Map<string, string>(); for (const l of base) if (!first.has(l.contact_id) || l.created_at < first.get(l.contact_id)!) first.set(l.contact_id, l.created_at)
  if (metric === 'won') return <DealsDialog title={title} sub={sub ?? tx('עסקאות של מתעניינים שהשאירו ליד בתקופה')} opps={(opps.data ?? []).filter((o) => o.status === 'won' && first.has(o.contact_id))} onClose={onClose} />
  if (metric === 'meetings') return <MeetingsDialog title={title} sub={sub} meetings={(meets.data ?? []).filter((a) => statMeeting(a, signingInStats) && a.contact_id && first.has(a.contact_id) && a.created_at >= first.get(a.contact_id)!)} onClose={onClose} />
  return <LeadsDialog title={title} sub={sub} leads={list} onClose={onClose} />
}
/** מספר בדוח שאפשר ללחוץ עליו */
export const Num = ({ v, onClick }: { v: number | string; onClick: () => void }) => (v && v !== '0' ? <button title={tx('מי אלה? לחיצה מציגה את הרשימה')} className="rounded px-1.5 text-brand underline decoration-dotted underline-offset-4 hover:bg-brand-soft" onClick={onClick}>{v}</button> : <>{v}</>)

const dims: [ReportDim, string][] = [['month', tx('חודש')], ['day', tx('יום')], ['weekday', tx('יום בשבוע')], ['hour', tx('שעה')], ['media', tx('מקור הגעה')], ['campaign', tx('קמפיין')], ['rep', tx('נציג')], ['project', tx('פרויקט')],
  ['contact_status', tx('סטטוס מתעניין')], ['status', tx('סטטוס ליד')], ['stage', tx('תחנת פייפליין')], ['city', tx('עיר')], ['device', tx('מכשיר')], ['interface', tx('ממשק')], ['utm_source', 'utm_source'], ['utm_medium', 'utm_medium']]
type Metric = { key: string; label: string; get: (r: ReportRow) => number | string; sum?: (rows: ReportRow[]) => number | string }
const n = (f: (r: ReportRow) => number): Pick<Metric, 'get' | 'sum'> => ({ get: f, sum: (rows) => rows.reduce((t, r) => t + f(r), 0) })
const tot = (rows: ReportRow[], f: (r: ReportRow) => number) => rows.reduce((t, r) => t + f(r), 0)
export const metrics: Metric[] = [
  { key: 'leads', label: tx('לידים'), ...n((r) => r.leads) },
  { key: 'new', label: tx('לידים חדשים'), ...n((r) => r.leads - r.returning_leads) },
  { key: 'returning', label: tx('לידים חוזרים'), ...n((r) => r.returning_leads) },
  { key: 'handled', label: tx('טופלו'), ...n((r) => r.handled) },
  { key: 'unhandled', label: tx('לא טופלו'), ...n((r) => r.unhandled) },
  { key: 'not_relevant', label: tx('לא רלוונטי'), ...n((r) => r.not_relevant) },
  { key: 'p_handled', label: tx('% טיפול'), get: (r) => pct(r.handled + r.not_relevant, r.leads), sum: (rows) => pct(tot(rows, (r) => r.handled + r.not_relevant), tot(rows, (r) => r.leads)) },
  { key: 'p_nr', label: tx('% לא רלוונטי'), get: (r) => pct(r.not_relevant, r.leads), sum: (rows) => pct(tot(rows, (r) => r.not_relevant), tot(rows, (r) => r.leads)) },
  { key: 'meetings', label: tx('פגישות'), ...n((r) => r.meetings) },
  { key: 'p_meet', label: tx('ליד ← פגישה'), get: (r) => pct(r.meetings, r.leads), sum: (rows) => pct(tot(rows, (r) => r.meetings), tot(rows, (r) => r.leads)) },
  { key: 'won', label: tx('עסקאות'), ...n((r) => r.won) },
  { key: 'p_won', label: tx('פגישה ← עסקה'), get: (r) => pct(r.won, r.meetings), sum: (rows) => pct(tot(rows, (r) => r.won), tot(rows, (r) => r.meetings)) },
  { key: 'won_value', label: tx('היקף עסקאות'), get: (r) => Math.round(Number(r.won_value)).toLocaleString('en-US'), sum: (rows) => Math.round(tot(rows, (r) => Number(r.won_value))).toLocaleString('en-US') },
  { key: 'response', label: tx('זמן תגובה (דק׳)'), get: (r) => (r.avg_response_min == null ? '—' : Math.round(r.avg_response_min)), sum: () => '' },
]
type Preset = { name: string; dim: ReportDim; cols: string[] }
const KEY = 'reports.builder.presets'
const load = (): Preset[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Preset[] } catch { return [] } }
const weekdays = ['', tx('ראשון'), tx('שני'), tx('שלישי'), tx('רביעי'), tx('חמישי'), tx('שישי'), tx('שבת')]

/** דוח מודולרי: בוחרים לפי מה לקבץ ואילו נתונים להציג, ושומרים את הדוח לשימוש חוזר */
export function ReportBuilder({ from, to, reps }: { from: string; to: string; reps: string[] }) {
  const [dim, setDim] = useState<ReportDim>('month')
  const [cols, setCols] = useState<string[]>(['leads', 'new', 'returning', 'meetings', 'won', 'won_value'])
  const [presets, setPresets] = useState<Preset[]>(load)
  const [name, setName] = useState('')
  const q = useQuery({ queryKey: ['leads', 'report', dim, from, to, reps], queryFn: () => api.report(dim, from, to, reps) })
  const time = dim === 'month' || dim === 'day' || dim === 'hour' || dim === 'weekday'
  const rows = [...(q.data ?? [])].sort((a, b) => (time ? (a.key < b.key ? -1 : 1) : b.leads - a.leads))
  const label = (r: ReportRow) => dim === 'status' ? leadStatusLabel[r.key as keyof typeof leadStatusLabel] ?? r.key : dim === 'weekday' ? weekdays[Number(r.key)] ?? r.key : dim === 'month' ? r.key.split('-').reverse().join('/') : r.key || tx('לא צוין')
  const ms = metrics.filter((m) => cols.includes(m.key))
  const dimName = dims.find((d) => d[0] === dim)![1]
  const persist = (p: Preset[]) => { setPresets(p); try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* אין אחסון */ } }
  const [drill, setDrill] = useState<{ k: string | null; label?: string; metric: DrillMetric } | null>(null)
  const table = [[dimName, ...ms.map((m) => m.label)], ...rows.map((r) => [label(r), ...ms.map((m) => m.get(r))]), [tx('סה"כ'), ...ms.map((m) => m.sum?.(rows) ?? '')]]
  return (
    <div className="space-y-4">
      {drill && <Drill dim={dim} k={drill.k} label={drill.label} metric={drill.metric} from={from} to={to} reps={reps} onClose={() => setDrill(null)} />}
      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">{tx('לקבץ לפי')}</span>
          <select className="field !w-auto !py-1.5" value={dim} onChange={(e) => setDim(e.target.value as ReportDim)}>{dims.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {presets.length > 0 && <><span className="ms-3 text-slate-600">{tx('דוחות שמורים')}</span>
            {presets.map((p) => <span key={p.name} className="inline-flex items-center overflow-hidden rounded-full border border-line bg-white text-xs"><button className="px-2.5 py-1 hover:bg-brand-soft" onClick={() => { setDim(p.dim); setCols(p.cols) }}>{p.name}</button><button aria-label={tx('מחיקת {0}', p.name)} className="px-1.5 py-1 text-slate-400 hover:text-alert" onClick={() => persist(presets.filter((x) => x.name !== p.name))}><Trash2 size={12} /></button></span>)}</>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {metrics.map((m) => { const on = cols.includes(m.key); return <button key={m.key} aria-pressed={on} onClick={() => setCols(on ? cols.filter((c) => c !== m.key) : [...cols, m.key])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-slate-400'}`}>{m.label}</button> })}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <input className="field !w-48 !py-1.5 text-xs" placeholder={tx('שם לדוח, למשל: לידים לפי מקור')} value={name} onChange={(e) => setName(e.target.value)} />
          <Btn size="sm" disabled={!name.trim()} onClick={() => { persist([...presets.filter((p) => p.name !== name.trim()), { name: name.trim(), dim, cols }]); setName('') }}><Save size={14} />{tx('שמירת הדוח')}</Btn>
          <span className="ms-auto flex gap-2"><Btn size="sm" onClick={() => window.print()}><Printer size={14} />{tx('הדפסה')}</Btn><Btn size="sm" onClick={() => downloadCsv(tx('דוח-{0}.csv', dimName), table)}><Download size={14} />Excel</Btn></span>
        </div>
      </section>
      {q.error != null ? <ErrorNote error={q.error} /> : q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title={tx('אין נתונים בתקופה שנבחרה')} /></div> : (
        <div id="print-area" className="space-y-4">
          {!time && <div className="card p-5"><HBars rows={rows.slice(0, 10).map((r) => ({ label: label(r), value: r.leads, hint: tx('{0} פגישות · {1} עסקאות', r.meetings, r.won) }))} /></div>}
          <div className="card overflow-x-auto"><table className="tbl tbl-center"><thead><tr>{table[0].map((h) => <th key={String(h)}>{h}</th>)}</tr></thead>
            <tbody>{table.slice(1).map((r, i) => { const last = i === table.length - 2; const row = rows[i]
              return <tr key={i} className={last ? '[&>td]:!bg-[#f1f3f8] [&>td]:!font-semibold' : ''}>{r.map((v, k) => <td key={k} className={k === 0 ? '!text-start font-medium !text-ink' : 'num'}>
                {k > 0 && isDrill(ms[k - 1].key) ? <Num v={v} onClick={() => setDrill({ k: last ? null : row.key, label: last ? undefined : label(row), metric: ms[k - 1].key as DrillMetric })} /> : v}</td>)}</tr> })}</tbody></table></div>
          <p className="text-[11px] text-slate-400">{tx('לחיצה על מספר מציגה את הרשימה שמאחוריו: שמות, טלפונים וסטטוסים.')}</p>
        </div>
      )}
    </div>
  )
}

/** דוח חודשי: כמה לידים נכנסו, כמה פגישות היו וכמה עסקאות נסגרו, מול החודש הקודם, לפי מקור ולפי נציג */
export function MonthlyReport() {
  const signingInStats = useApp().account.settings?.signing_in_stats?.on === true
  const now = new Date()
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  const [list, setList] = useState<'won' | 'meetings' | null>(null)
  const [drill, setDrill] = useState<{ by: 'media' | 'rep'; key: string | null; metric: DrillMetric } | null>(null)
  const [y, m] = month.split('-').map(Number)
  const range = (off: number): [string, string] => [new Date(y, m - 1 + off, 1).toISOString(), new Date(y, m + off, 0, 23, 59, 59).toISOString()]
  const [from, to] = range(0); const [pf, pt] = range(-1)
  const media = useQuery({ queryKey: ['leads', 'report', 'media', from, to], queryFn: () => api.report('media', from, to) })
  const reps = useQuery({ queryKey: ['leads', 'report', 'rep', from, to], queryFn: () => api.report('rep', from, to) })
  const prev = useQuery({ queryKey: ['leads', 'report', 'media', pf, pt], queryFn: () => api.report('media', pf, pt) })
  const meets = useQuery({ queryKey: ['activities', 'monthly', pf, to], queryFn: () => api.listActivities({ from: pf, to, kinds: ['meeting'], status: 'all' }) })
  const opps = useQuery({ queryKey: ['opportunities', 'report', []], queryFn: () => api.listOpportunities({}) })
  if (media.isLoading || reps.isLoading || prev.isLoading || meets.isLoading || opps.isLoading) return <Spinner />
  const err = media.error ?? reps.error ?? prev.error ?? meets.error ?? opps.error
  if (err != null) return <ErrorNote error={err} />
  const inR = (d: string | null | undefined, a: string, b: string) => !!d && d >= a && d <= b
  const sum = (rows: ReportRow[] | undefined, f: (r: ReportRow) => number) => (rows ?? []).reduce((t, r) => t + f(r), 0)
  const mAll = meets.data ?? []
  const mNow = mAll.filter((a) => inR(a.start_at, from, to) && statMeeting(a, signingInStats)), mPrev = mAll.filter((a) => inR(a.start_at, pf, pt) && statMeeting(a, signingInStats))
  const won = (opps.data ?? []).filter((o) => o.status === 'won' && inR(o.closed_at, from, to)), wonPrev = (opps.data ?? []).filter((o) => o.status === 'won' && inR(o.closed_at, pf, pt))
  const leads = sum(media.data, (r) => r.leads), leadsPrev = sum(prev.data, (r) => r.leads), ret = sum(media.data, (r) => r.returning_leads), nr = sum(media.data, (r) => r.not_relevant)
  const delta = (a: number, b: number) => (b ? tx('{0}{1}% מול החודש הקודם ({2})', a >= b ? '+' : '', Math.round(((a - b) / b) * 100), b) : tx('אין נתוני חודש קודם'))
  const cards: [string, string, string, string, (() => void)?][] = [
    [tx('לידים שנכנסו'), leads.toLocaleString(), delta(leads, leadsPrev), '#29abe2', () => setDrill({ by: 'media', key: null, metric: 'leads' })],
    [tx('לידים חדשים / חוזרים'), `${leads - ret} / ${ret}`, tx('{0} לא רלוונטי ({1})', nr, pct(nr, leads)), '#1a8fe3', () => setDrill({ by: 'media', key: null, metric: 'returning' })],
    [tx('פגישות שנקבעו'), String(mNow.length), delta(mNow.length, mPrev.length), '#f5a623', () => setList('meetings')],
    [tx('פגישות שהתקיימו'), String(mNow.filter((a) => a.status === 'done').length), tx('{0} מהלידים הגיעו לפגישה', pct(mNow.length, leads)), '#7aa800', () => setList('meetings')],
    [tx('עסקאות שנסגרו'), String(won.length), delta(won.length, wonPrev.length), '#8cc63f', () => setList('won')],
    [tx('היקף עסקאות'), moneyAll(sumByCur(won), '—'), tx('חודש קודם: {0}', moneyAll(sumByCur(wonPrev), '—')), '#a763c9', () => setList('won')],
  ]
  const tbl = (title: string, rows: ReportRow[] | undefined, by: 'media' | 'rep') => {
    const r = [...(rows ?? [])].sort((a, b) => b.leads - a.leads)
    return (
      <section className="card overflow-x-auto"><h2 className="px-4 pt-3 text-sm font-bold text-ink">{title}</h2>
        <table className="tbl tbl-center mt-2"><thead><tr>{[title.replace(tx('לפי '), ''), tx('לידים'), tx('חדשים'), tx('חוזרים'), tx('לא רלוונטי'), tx('פגישות'), tx('ליד ← פגישה'), tx('עסקאות')].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{r.map((x) => { const c = (metric: DrillMetric, v: number) => <td><Num v={v} onClick={() => setDrill({ by, key: x.key, metric })} /></td>
            return <tr key={x.key}><td className="!text-start font-medium !text-ink">{x.key || tx('לא צוין')}</td>{c('leads', x.leads)}{c('new', x.leads - x.returning_leads)}{c('returning', x.returning_leads)}{c('not_relevant', x.not_relevant)}{c('meetings', x.meetings)}<td>{pct(x.meetings, x.leads)}</td>{c('won', x.won)}</tr> })}
            {(() => { const c = (metric: DrillMetric, v: number) => <td><Num v={v} onClick={() => setDrill({ by, key: null, metric })} /></td>
              return <tr className="[&>td]:!bg-[#f1f3f8] [&>td]:!font-semibold"><td className="!text-start">{tx('סה"כ')}</td>{c('leads', sum(r, (x) => x.leads))}{c('new', sum(r, (x) => x.leads - x.returning_leads))}{c('returning', sum(r, (x) => x.returning_leads))}{c('not_relevant', sum(r, (x) => x.not_relevant))}{c('meetings', sum(r, (x) => x.meetings))}<td>{pct(sum(r, (x) => x.meetings), sum(r, (x) => x.leads))}</td>{c('won', sum(r, (x) => x.won))}</tr> })()}</tbody></table></section>
    )
  }
  const csv = () => downloadCsv(tx('דוח-חודשי-{0}.csv', month), [[tx('דוח חודשי'), month], ...cards.map((c) => [c[0], c[1], c[2]]), [], [tx('מקור הגעה'), tx('לידים'), tx('חדשים'), tx('חוזרים'), tx('לא רלוונטי'), tx('פגישות'), tx('עסקאות')],
    ...(media.data ?? []).map((x) => [x.key, x.leads, x.leads - x.returning_leads, x.returning_leads, x.not_relevant, x.meetings, x.won]), [], [tx('נציג'), tx('לידים'), tx('חדשים'), tx('חוזרים'), tx('לא רלוונטי'), tx('פגישות'), tx('עסקאות')],
    ...(reps.data ?? []).map((x) => [x.key, x.leads, x.leads - x.returning_leads, x.returning_leads, x.not_relevant, x.meetings, x.won])])
  return (
    <div className="space-y-4">
      {drill && <Drill dim={drill.by} k={drill.key} metric={drill.metric} from={from} to={to} onClose={() => setDrill(null)} />}
      {list === 'won' && <DealsDialog title={tx('עסקאות שנסגרו ב-{0}/{1}', m, y)} opps={won} onClose={() => setList(null)} />}
      {list === 'meetings' && <MeetingsDialog title={tx('פגישות ב-{0}/{1}', m, y)} meetings={mNow} onClose={() => setList(null)} />}
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm text-slate-600">{tx('חודש')} <input type="month" className="field ms-1 !w-auto !py-1.5" value={month} max={`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
        <span className="ms-auto flex gap-2"><Btn size="sm" onClick={() => window.print()}><Printer size={14} />{tx('הדפסה / PDF')}</Btn><Btn size="sm" onClick={csv}><Download size={14} />Excel</Btn></span>
      </div>
      <div id="print-area" className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map(([l, v, sub, c, fn]) => (
            <div key={l} role={fn ? 'button' : undefined} tabIndex={fn ? 0 : undefined} onClick={fn} className={`card p-4 ${fn ? 'cursor-pointer hover:border-brand' : ''}`} style={{ borderRight: `4px solid ${c}` }}>
              <div className="text-xs text-slate-500">{l}</div><div className="num mt-1 text-[1.7rem] font-semibold leading-tight text-ink">{v}</div><div className="mt-1 text-[11.5px] text-slate-500">{sub}</div>
            </div>
          ))}
        </div>
        {tbl(tx('לפי מקור הגעה'), media.data, 'media')}
        {tbl(tx('לפי נציג'), reps.data, 'rep')}
      </div>
    </div>
  )
}

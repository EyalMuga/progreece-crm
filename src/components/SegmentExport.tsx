import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, Save, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { SegmentFilter, SegmentRow } from '../lib/types'
import { downloadCsv, fmtDate } from '../lib/util'
import { Btn, ContactLink, Empty, ErrorNote, Spinner } from './ui'

type Preset = { name: string; f: SegmentFilter }
const builtin: Preset[] = [
  { name: tx('היו בפגישה ולא התקדמו'), f: { min_meetings: 1, purchased: 'no', open_opp: 'no' } },
  { name: tx('היו בכמה פגישות ולא התקדמו'), f: { min_meetings: 2, purchased: 'no', open_opp: 'no' } },
  { name: tx('השאירו פרטים 3 פעמים ויותר ולא הגיעו לפגישה'), f: { min_leads: 3, max_meetings: 0 } },
  { name: tx('לידים בלי פגישה ובלי פעילות 30 יום'), f: { min_leads: 1, max_meetings: 0, idle_days: 30, relevant: 'yes' } },
  { name: tx('הזדמנות פתוחה שלא נסגרה'), f: { open_opp: 'yes', purchased: 'no' } },
  { name: tx('לקוחות שרכשו'), f: { purchased: 'yes' } },
  { name: tx('סומנו לא רלוונטי'), f: { relevant: 'no' } },
]
const KEY = 'reports.segments'
const load = (): Preset[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Preset[] } catch { return [] } }
const cols: [string, (r: SegmentRow) => string | number, boolean][] = [
  [tx('שם'), (r) => r.full_name ?? '', true], [tx('סלולרי'), (r) => r.phone ?? '', true], [tx('טלפון'), (r) => r.phone_work ?? '', false], [tx('דוא"ל'), (r) => r.email ?? '', true],
  [tx('סטטוס'), (r) => r.status_name ?? '', true], [tx('איש מכירות'), (r) => r.owner_name ?? '', true], [tx('מקור הגעה'), (r) => r.sources ?? '', true],
  [tx('לידים'), (r) => r.leads_count, true], [tx('פגישות'), (r) => r.meetings_count, true], [tx('פגישות שהתקיימו'), (r) => r.meetings_done, false], [tx('רכישות'), (r) => r.purchases, true],
  [tx('סכום רכישות'), (r) => Number(r.purchases_sum) || '', false], [tx('הזדמנויות פתוחות'), (r) => r.open_opps, false],
  [tx('ליד ראשון'), (r) => (r.first_lead_at ? fmtDate(r.first_lead_at) : ''), false], [tx('ליד אחרון'), (r) => (r.last_lead_at ? fmtDate(r.last_lead_at) : ''), true],
  [tx('פגישה אחרונה'), (r) => (r.last_meeting_at ? fmtDate(r.last_meeting_at) : ''), true], [tx('פעילות אחרונה'), (r) => (r.last_activity_at ? fmtDate(r.last_activity_at) : ''), false],
  [tx('ישוב'), (r) => r.city ?? '', false], [tx('לא רלוונטי'), (r) => (r.not_relevant ? tx('כן') : ''), false], [tx('התנגדויות'), (r) => r.objections ?? '', false], [tx('הערות'), (r) => r.notes ?? '', false],
]

/** ייצוא מודולרי: בונים רשימת מתעניינים לפי תנאים ומורידים אותה ל-Excel עם טלפונים ומיילים */
export default function SegmentExport() {
  const { lookups, openContact } = useApp()
  const [f, setF] = useState<SegmentFilter>(builtin[0].f)
  const [applied, setApplied] = useState<SegmentFilter>(builtin[0].f)
  const [saved, setSaved] = useState<Preset[]>(load); const [name, setName] = useState('')
  const q = useQuery({ queryKey: ['contacts', 'segment', applied], queryFn: () => api.segment(applied) })
  const rows = q.data ?? []
  const set = (p: Partial<SegmentFilter>) => setF({ ...f, ...p })
  const pick = (p: Preset) => { setF(p.f); setApplied(p.f) }
  const persist = (p: Preset[]) => { setSaved(p); try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* אין אחסון */ } }
  const num = (k: 'min_leads' | 'max_leads' | 'min_meetings' | 'max_meetings' | 'idle_days', label: string) => (
    <label className="text-xs text-slate-600">{label}<input type="number" min={0} className="field mt-1 !py-1.5" value={f[k] ?? ''} onChange={(e) => set({ [k]: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) })} /></label>)
  const tri = (k: 'purchased' | 'open_opp' | 'relevant', label: string, yes: string, no: string) => (
    <label className="text-xs text-slate-600">{label}<select className="field mt-1 !py-1.5" value={f[k] ?? 'any'} onChange={(e) => set({ [k]: e.target.value as 'any' | 'yes' | 'no' })}><option value="any">{tx('לא משנה')}</option><option value="yes">{yes}</option><option value="no">{no}</option></select></label>)
  const multi = (k: 'status_ids' | 'owner_ids' | 'media_ids', label: string, opts: { id: string; name: string }[]) => (
    <div className="text-xs text-slate-600">{label}
      <div className="mt-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto rounded border border-line bg-white p-1.5">
        {opts.map((o) => { const on = (f[k] ?? []).includes(o.id); return <button key={o.id} type="button" aria-pressed={on} onClick={() => set({ [k]: on ? (f[k] ?? []).filter((x) => x !== o.id) : [...(f[k] ?? []), o.id] })} className={`rounded-full border px-2 py-0.5 text-[11.5px] ${on ? 'border-brand bg-brand text-white' : 'border-line text-slate-600 hover:border-slate-400'}`}>{o.name}</button> })}
      </div>
    </div>)
  const shown = cols.filter((c) => c[2])
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {[...builtin, ...saved].map((p, i) => <span key={p.name} className="inline-flex items-center overflow-hidden rounded-full border border-line bg-white text-xs"><button className={`px-3 py-1.5 hover:bg-brand-soft ${JSON.stringify(applied) === JSON.stringify(p.f) ? 'bg-brand-soft font-semibold text-brand' : ''}`} onClick={() => pick(p)}>{p.name}</button>
            {i >= builtin.length && <button aria-label={tx('מחיקת {0}', p.name)} className="px-1.5 text-slate-400 hover:text-alert" onClick={() => persist(saved.filter((x) => x.name !== p.name))}><Trash2 size={12} /></button>}</span>)}
        </div>
        <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-3 lg:grid-cols-6">
          {num('min_leads', tx('השאירו פרטים לפחות (פעמים)'))}{num('max_leads', tx('השאירו פרטים לכל היותר'))}
          {num('min_meetings', tx('פגישות לפחות'))}{num('max_meetings', tx('פגישות לכל היותר'))}
          {tri('purchased', tx('רכשו'), tx('רכשו'), tx('לא רכשו'))}{tri('open_opp', tx('הזדמנות מכירה פתוחה'), tx('יש'), tx('אין'))}
          {tri('relevant', tx('רלוונטיות'), tx('רלוונטי'), tx('לא רלוונטי'))}{num('idle_days', tx('בלי פעילות מעל (ימים)'))}
          <label className="text-xs text-slate-600">{tx('ליד אחרון מתאריך')}<input type="date" className="field mt-1 !py-1.5" value={f.lead_from?.slice(0, 10) ?? ''} onChange={(e) => set({ lead_from: e.target.value ? new Date(e.target.value + 'T00:00:00').toISOString() : undefined })} /></label>
          <label className="text-xs text-slate-600">{tx('ליד אחרון עד תאריך')}<input type="date" className="field mt-1 !py-1.5" value={f.lead_to?.slice(0, 10) ?? ''} onChange={(e) => set({ lead_to: e.target.value ? new Date(e.target.value + 'T23:59:59').toISOString() : undefined })} /></label>
          <label className="text-xs text-slate-600 sm:col-span-2">{tx('פרויקט')}<select className="field mt-1 !py-1.5" value={f.project_id ?? ''} onChange={(e) => set({ project_id: e.target.value || undefined })}><option value="">{tx('כל הפרויקטים')}</option>{lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="flex items-center gap-1.5 text-xs text-slate-600 sm:col-span-3 lg:col-span-6"><input type="checkbox" checked={!!f.meetings_done_only} onChange={(e) => set({ meetings_done_only: e.target.checked || undefined })} />{tx('לספור רק פגישות שסומנו "התקיימה" (בלי פגישות מתוכננות)')}</label>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {multi('status_ids', tx('סטטוס מתעניין'), lookups.statuses)}{multi('owner_ids', tx('איש מכירות'), lookups.users.map((u) => ({ id: u.id, name: u.full_name })))}{multi('media_ids', tx('מקור הגעה'), lookups.media)}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <Btn variant="primary" onClick={() => setApplied(f)}>{tx('הצגת הרשימה')}</Btn>
          <Btn onClick={() => { setF({}); setApplied({}) }}>{tx('איפוס')}</Btn>
          <input className="field !w-52 !py-1.5 text-xs" placeholder={tx('שם לרשימה, לשמירה')} value={name} onChange={(e) => setName(e.target.value)} />
          <Btn size="sm" disabled={!name.trim()} onClick={() => { persist([...saved.filter((p) => p.name !== name.trim()), { name: name.trim(), f }]); setName('') }}><Save size={14} />{tx('שמירה')}</Btn>
          <span className="ms-auto flex items-center gap-3"><b className="text-sm text-ink">{q.isFetching ? '…' : tx('{0} מתעניינים', rows.length.toLocaleString())}</b>
            <Btn variant="confirm" disabled={!rows.length} onClick={() => downloadCsv(tx('רשימת-מתעניינים.csv'), [cols.map((c) => c[0]), ...rows.map((r) => cols.map((c) => c[1](r)))])}><Download size={15} />{tx('הורדה ל-Excel (')}{cols.length} {tx('עמודות)')}</Btn></span>
        </div>
      </section>
      {q.error != null ? <ErrorNote error={q.error} /> : q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title={tx('אין מתעניינים שעונים על התנאים')} /></div> : (
        <div className="card overflow-x-auto">
          <table className="tbl tbl-center text-[13px]"><thead><tr><th>#</th>{shown.map((c) => <th key={c[0]}>{c[0]}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 200).map((r, i) => <tr key={r.id}><td className="!text-slate-400">{i + 1}</td>{shown.map((c, k) => <td key={c[0]} className={k === 0 ? '!text-start' : typeof c[1](r) === 'number' ? 'num' : ''}>{k === 0 ? <ContactLink id={r.id} onOpen={openContact} className="font-semibold text-ink">{r.full_name || tx('ללא שם')}</ContactLink> : c[1](r)}</td>)}</tr>)}</tbody></table>
          {rows.length > 200 && <p className="border-t border-line px-4 py-2 text-xs text-slate-500">{tx('מוצגים 200 הראשונים מתוך')} {rows.length.toLocaleString()}{tx('. קובץ ה-Excel כולל את כולם.')}</p>}
        </div>
      )}
    </div>
  )
}

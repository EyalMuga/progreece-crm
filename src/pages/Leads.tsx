import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Columns3, Download, MessageCircle, Phone } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { LeadQuery, LeadRow, LeadStatus } from '../lib/types'
import { addDays, downloadCsv, endOfDay, fmtDateTime, fmtDuration, leadStatusLabel, startOfDay, toDateInput, waLink } from '../lib/util'
import { Badge, Btn, Empty, ErrorNote, Pager, Spinner } from '../components/ui'

const statusColor: Record<LeadStatus, string> = { new: '#dc2626', handled: '#16a34a', not_relevant: '#94a3b8' }
type Col = { key: string; label: string; sort?: string; on: boolean; render: (l: LeadRow, x: ReturnType<typeof useApp>) => ReactNode; text: (l: LeadRow, x: ReturnType<typeof useApp>) => string }
const media = (l: LeadRow, x: ReturnType<typeof useApp>) => x.lookups.media.find((m) => m.id === l.media_id)?.name ?? ''
const t = (f: (l: LeadRow, x: ReturnType<typeof useApp>) => string | null | undefined, extra: Partial<Col> = {}) => ({ render: (l: LeadRow, x: ReturnType<typeof useApp>) => f(l, x) ?? '', text: (l: LeadRow, x: ReturnType<typeof useApp>) => f(l, x) ?? '', ...extra })
const allCols: Col[] = [
  { key: 'created_at', label: 'תאריך קליטה', sort: 'created_at', on: true, ...t((l) => fmtDateTime(l.created_at)) },
  { key: 'status', label: 'סטטוס ליד', sort: 'status', on: true, render: (l) => <Badge color={statusColor[l.status]}>{leadStatusLabel[l.status]}</Badge>, text: (l) => leadStatusLabel[l.status] },
  { key: 'phone', label: 'טלפון', on: true, render: (l) => <span className="num">{l.contact_phone}</span>, text: (l) => l.contact_phone ?? '' },
  { key: 'media', label: 'מדיה', on: true, ...t(media) },
  { key: 'project', label: 'פרויקט', on: true, ...t((l, x) => x.lookups.projects.find((p) => p.id === l.project_id)?.name) },
  { key: 'rep', label: 'נציג', on: true, ...t((l, x) => x.userName(l.rep_id)) },
  { key: 'cstatus', label: 'סטטוס מתעניין', on: true, render: (l, x) => { const s = x.lookups.statuses.find((s) => s.id === l.contact_status_id); return s ? <Badge color={s.color}>{s.name}</Badge> : '' }, text: (l, x) => x.lookups.statuses.find((s) => s.id === l.contact_status_id)?.name ?? '' },
  { key: 'response', label: 'זמן תגובה', sort: 'response_seconds', on: true, ...t((l) => fmtDuration(l.response_seconds)) },
  { key: 'content', label: 'תוכן', on: true, render: (l) => <span className="block max-w-56 truncate" title={l.content ?? ''}>{l.content}</span>, text: (l) => l.content ?? '' },
  { key: 'handled_at', label: 'תאריך טיפול', sort: 'handled_at', on: false, ...t((l) => fmtDateTime(l.handled_at)) },
  { key: 'stage', label: 'תחנת פייפליין', on: false, ...t((l, x) => x.lookups.stages.find((s) => s.id === l.stage_id)?.name) },
  { key: 'email', label: 'מייל', on: false, ...t((l) => l.contact_email) },
  { key: 'city', label: 'עיר', on: false, ...t((l) => l.city) },
  { key: 'objections', label: 'התנגדויות', on: false, ...t((l) => l.contact_objections) },
  { key: 'device', label: 'מכשיר', on: false, ...t((l) => l.device) },
  { key: 'campaign', label: 'קמפיין', on: false, ...t((l) => l.campaign) },
  ...(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'campaign_id', 'adgroup_id', 'ad_id'] as const)
    .map((k): Col => ({ key: k, label: k, on: false, ...t((l) => l[k]) })),
]
const presets: [string, number][] = [['היום', 0], ['7 ימים', 6], ['30 יום', 29], ['90 יום', 89]]

export default function Leads() {
  const app = useApp()
  const { lookups, isManager, openContact, openActivity, user } = app
  const qc = useQueryClient()
  const [days, setDays] = useState(29)
  const [from, setFrom] = useState(toDateInput(addDays(new Date(), -29))); const [to, setTo] = useState(toDateInput(new Date()))
  const [status, setStatus] = useState<LeadStatus | ''>(''); const [rep, setRep] = useState(''); const [mediaId, setMediaId] = useState('')
  const [search, setSearch] = useState(''); const [deb, setDeb] = useState('')
  const [page, setPage] = useState(0); const [sort, setSort] = useState<LeadQuery['sort']>({ col: 'created_at', dir: 'desc' })
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [colsOpen, setColsOpen] = useState(false)
  const [on, setOn] = useState<Set<string>>(() => {
    try { const s = localStorage.getItem('leads.cols'); if (s) return new Set(JSON.parse(s) as string[]) } catch { /* אין אחסון */ }
    return new Set(allCols.filter((c) => c.on).map((c) => c.key))
  })
  useEffect(() => { try { localStorage.setItem('leads.cols', JSON.stringify([...on])) } catch { /* אין אחסון */ } }, [on])
  useEffect(() => { const x = setTimeout(() => setDeb(search), 200); return () => clearTimeout(x) }, [search])
  useEffect(() => { setPage(0); setSel(new Set()) }, [from, to, status, rep, mediaId, deb])

  const query: LeadQuery = useMemo(() => ({
    page, pageSize: 50, sort, status, mediaId: mediaId || undefined, search: deb, repIds: rep ? [rep] : undefined,
    from: startOfDay(new Date(from)).toISOString(), to: endOfDay(new Date(to)).toISOString(),
  }), [page, sort, status, mediaId, deb, rep, from, to])
  const list = useQuery({ queryKey: ['leads', 'list', query], queryFn: () => api.listLeads(query), placeholderData: keepPreviousData })
  const stats = useQuery({ queryKey: ['leads', 'stats', { ...query, page: 0, sort: undefined, status: '' }], queryFn: () => api.leadStats(query), placeholderData: keepPreviousData })

  // ליד חדש שנכנס בזמן שהמסך פתוח מסומן לכמה שניות
  const seen = useRef<Set<string> | null>(null)
  const rows = list.data?.rows ?? []
  const fresh = new Set(seen.current && page === 0 ? rows.filter((r) => !seen.current!.has(r.id) && Date.now() - new Date(r.created_at).getTime() < 15000).map((r) => r.id) : [])
  useEffect(() => { if (list.data) seen.current = new Set([...(seen.current ?? []), ...list.data.rows.map((r) => r.id)]) }, [list.data])

  const bulk = useMutation({
    mutationFn: (patch: Parameters<typeof api.updateLeads>[1]) => api.updateLeads([...sel], patch),
    onSuccess: () => { setSel(new Set()); void qc.invalidateQueries({ queryKey: ['leads'] }) },
  })
  const cols = allCols.filter((c) => on.has(c.key))
  const s = stats.data
  const pct = s && s.total ? Math.round((s.handled / s.total) * 100) : 0
  const setRange = (d: number) => { setDays(d); setFrom(toDateInput(addDays(new Date(), -d))); setTo(toDateInput(new Date())) }
  const exportCsv = async () => {
    const all = await api.listLeads({ ...query, page: 0, pageSize: 5000 })
    downloadCsv(`leads-${from}_${to}.csv`, [['שם', ...cols.map((c) => c.label)], ...all.rows.map((l) => [l.contact_name, ...cols.map((c) => c.text(l, app))])])
  }
  const allOnPage = rows.length > 0 && rows.every((r) => sel.has(r.id))

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">לידים</h1>
        <div className="flex gap-2">
          <Btn onClick={exportCsv}><Download size={15} />ייצוא ל-Excel</Btn>
          <Btn variant="primary" onClick={() => app.openNewContact(true)}>ליד חדש</Btn>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="card col-span-2 p-4 lg:col-span-1">
          <div className="text-xs text-slate-500">ציון טיפול בלידים</div>
          <div className="num mt-1 text-right text-3xl font-semibold text-ink">{pct}%</div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>
        </div>
        <Kpi label="סך הכול לידים" value={s?.total} />
        <Kpi label="לא טופלו" value={s?.unhandled} tone={s?.unhandled ? 'bad' : undefined} onClick={() => setStatus(status === 'new' ? '' : 'new')} active={status === 'new'} />
        <Kpi label="פגישות" value={s?.meetings} />
        <Kpi label="זמן תגובה ממוצע" value={s?.avgResponseMin == null ? '—' : s.avgResponseMin < 60 ? `${s.avgResponseMin} דק׳` : `${(s.avgResponseMin / 60).toFixed(1)} שע׳`} />
      </div>

      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex overflow-hidden rounded-lg border border-line">
            {presets.map(([l, d]) => <button key={d} onClick={() => setRange(d)} className={`px-2.5 py-1.5 text-xs ${days === d ? 'bg-ink text-white' : 'bg-white text-slate-600'}`}>{l}</button>)}
          </div>
          <input type="date" aria-label="מתאריך" className="field !w-auto !py-1.5 text-xs" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setDays(-1) }} />
          <input type="date" aria-label="עד תאריך" className="field !w-auto !py-1.5 text-xs" value={to} min={from} onChange={(e) => { setTo(e.target.value); setDays(-1) }} />
          <select aria-label="סטטוס ליד" className="field !w-auto !py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value as LeadStatus | '')}>
            <option value="">כל הסטטוסים</option>{(Object.keys(leadStatusLabel) as LeadStatus[]).map((k) => <option key={k} value={k}>{leadStatusLabel[k]}</option>)}
          </select>
          <select aria-label="נציג" className="field !w-auto !py-1.5 text-xs" value={rep} onChange={(e) => setRep(e.target.value)}>
            <option value="">כל הנציגים</option>{lookups.users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
          <select aria-label="מדיה" className="field !w-auto !py-1.5 text-xs" value={mediaId} onChange={(e) => setMediaId(e.target.value)}>
            <option value="">כל המקורות</option>{lookups.media.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <input className="field !w-44 !py-1.5 text-xs" placeholder="חיפוש חופשי" value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="relative mr-auto">
            <Btn size="sm" onClick={() => setColsOpen(!colsOpen)}><Columns3 size={14} />בחירת עמודות</Btn>
            {colsOpen && (
              <div className="anim-pop absolute left-0 top-full z-20 mt-1 grid max-h-80 w-64 grid-cols-1 gap-0.5 overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-lg" onMouseLeave={() => setColsOpen(false)}>
                {allCols.map((c) => (
                  <label key={c.key} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                    <input type="checkbox" checked={on.has(c.key)} onChange={() => { const n = new Set(on); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); setOn(n) }} />{c.label}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {sel.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-brand-soft px-3 py-2 text-sm">
            <span className="font-medium text-brand">{sel.size} נבחרו</span>
            <Btn size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ status: 'handled' })}>סימון כטופל</Btn>
            <Btn size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ status: 'not_relevant' })}>לא רלוונטי</Btn>
            {isManager && (
              <select aria-label="העברה לנציג" className="field !w-auto !py-1.5 text-xs" value="" onChange={(e) => e.target.value && bulk.mutate({ rep_id: e.target.value })}>
                <option value="">העברה לנציג…</option>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </select>
            )}
            <Btn size="sm" variant="ghost" onClick={() => setSel(new Set())}>ביטול בחירה</Btn>
            {bulk.error != null && <ErrorNote error={bulk.error} />}
          </div>
        )}

        {list.error ? <div className="p-4"><ErrorNote error={list.error} /></div> : list.isLoading ? <Spinner /> : rows.length === 0 ? (
          <Empty title="אין לידים שמתאימים לסינון" hint="אפשר להרחיב את טווח התאריכים או לנקות מסננים." action={<Btn size="sm" onClick={() => { setStatus(''); setRep(''); setMediaId(''); setSearch(''); setRange(89) }}>ניקוי מסננים</Btn>} />
        ) : (
          <>
          <ul className={`divide-y divide-line sm:hidden ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
            {rows.map((l) => {
              const st = app.lookups.statuses.find((x) => x.id === l.contact_status_id)
              return (
                <li key={l.id} className={`flex items-start gap-3 px-3 py-3 ${fresh.has(l.id) ? 'row-new' : ''}`}>
                  <input type="checkbox" className="mt-1" aria-label={`בחירת ${l.contact_name}`} checked={sel.has(l.id)} onChange={() => { const n = new Set(sel); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); setSel(n) }} />
                  <button className="min-w-0 flex-1 text-right" onClick={() => openContact(l.contact_id)}>
                    <div className="flex items-center justify-between gap-2"><span className="truncate font-medium text-ink">{l.contact_name || 'ללא שם'}</span><Badge color={statusColor[l.status]}>{leadStatusLabel[l.status]}</Badge></div>
                    <div className="mt-0.5 truncate text-xs text-slate-500">{[fmtDateTime(l.created_at), media(l, app), app.userName(l.rep_id)].filter(Boolean).join(' · ')}</div>
                    {l.content && <div className="mt-0.5 truncate text-xs text-slate-600">{l.content}</div>}
                    {st && <div className="mt-1"><Badge color={st.color}>{st.name}</Badge></div>}
                  </button>
                  {l.contact_phone && <a aria-label="חיוג" href={`tel:${l.contact_phone}`} className="rounded-full bg-brand-soft p-2.5 text-brand"><Phone size={16} /></a>}
                </li>
              )
            })}
          </ul>
          <div className={`hidden overflow-x-auto sm:block ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="w-full min-w-max text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="w-10 px-3 py-2"><input type="checkbox" aria-label="בחירת הכול" checked={allOnPage} onChange={() => setSel(allOnPage ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
                  <th className="sticky right-0 bg-slate-50 px-3 py-2 font-medium">שם</th>
                  {cols.map((c) => (
                    <th key={c.key} className="whitespace-nowrap px-3 py-2 font-medium">
                      {c.sort ? (
                        <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => { setPage(0); setSort({ col: c.sort!, dir: sort?.col === c.sort && sort?.dir === 'desc' ? 'asc' : 'desc' }) }}>
                          {c.label}{sort?.col === c.sort && (sort.dir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                        </button>
                      ) : c.label}
                    </th>
                  ))}
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((l) => (
                  <tr key={l.id} className={`group hover:bg-slate-50 ${fresh.has(l.id) ? 'row-new' : ''} ${sel.has(l.id) ? 'bg-brand-soft/60' : ''}`}>
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`בחירת ${l.contact_name}`} checked={sel.has(l.id)} onChange={() => { const n = new Set(sel); if (n.has(l.id)) n.delete(l.id); else n.add(l.id); setSel(n) }} /></td>
                    <td className="sticky right-0 bg-white px-3 py-2 group-hover:bg-slate-50">
                      <button className="font-medium text-ink hover:text-brand hover:underline" onClick={() => openContact(l.contact_id)}>{l.contact_name || 'ללא שם'}</button>
                      {l.is_returning && <span className="mr-1.5 text-[11px] text-violet-600">חוזר</span>}
                    </td>
                    {cols.map((c) => <td key={c.key} className="whitespace-nowrap px-3 py-2 text-slate-700">{c.render(l, app)}</td>)}
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-0.5 text-slate-400">
                        {l.contact_phone && <a aria-label="חיוג" href={`tel:${l.contact_phone}`} className="rounded p-1.5 hover:bg-white hover:text-brand"><Phone size={15} /></a>}
                        {l.contact_phone && <a aria-label="וואטסאפ" target="_blank" rel="noreferrer" href={waLink('972' + l.contact_phone.replace(/\D/g, '').replace(/^0/, ''))} className="rounded p-1.5 hover:bg-white hover:text-emerald-600"><MessageCircle size={15} /></a>}
                        <button className="rounded px-1.5 py-1 text-xs hover:bg-white hover:text-brand" onClick={() => openActivity({ kind: 'task', contactId: l.contact_id, contactName: l.contact_name })}>משימה</button>
                        <button className="rounded px-1.5 py-1 text-xs hover:bg-white hover:text-brand" onClick={() => openActivity({ kind: 'meeting', contactId: l.contact_id, contactName: l.contact_name })}>פגישה</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
        {list.data && <Pager page={page} pageSize={50} total={list.data.total} onPage={setPage} />}
      </div>
      <p className="text-xs text-slate-500">מחובר כ-{user.full_name}. {isManager ? 'מוצגים כל הלידים בחשבון.' : 'מוצגים הלידים שלך ולידים לא משויכים.'}</p>
    </div>
  )
}

function Kpi({ label, value, tone, onClick, active }: { label: string; value?: number | string; tone?: 'bad'; onClick?: () => void; active?: boolean }) {
  const C = onClick ? 'button' : 'div'
  return (
    <C onClick={onClick} className={`card p-4 text-right ${onClick ? 'transition-colors hover:border-brand' : ''} ${active ? '!border-brand ring-2 ring-brand/20' : ''}`}>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1 text-3xl font-semibold tabular-nums ${tone === 'bad' ? 'text-red-600' : 'text-ink'}`}>{value == null ? '…' : typeof value === 'number' ? value.toLocaleString() : value}</div>
    </C>
  )
}

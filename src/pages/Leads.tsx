import { tx } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ScoreBadge } from '../components/Score'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Columns3, Download, FileSpreadsheet, MessageCircle, MessageSquare, MessagesSquare, Phone, Printer } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { LeadQuery, LeadRow, LeadStatus, SavedView } from '../lib/types'
import { addDays, statMeeting, downloadCsv, endOfDay, fmtDate, fmtDateTime, fmtDuration, leadStatusLabel, startOfDay, toDateInput, waLink } from '../lib/util'
import { Badge, Btn, ContactLink, DeleteBtn, Empty, ErrorNote, Modal, Pager, Spinner } from '../components/ui'
import { LeadTypeIcon } from '../components/icons'
import { LeadFlag, LeadOriginButton, leadAnswers } from '../components/LeadOrigin'
import { Donut, Gauge } from '../components/charts'
import { DealsDialog, LeadsDialog, MeetingsDialog } from '../components/DealsDialog'

const statusColor: Record<LeadStatus, string> = { new: '#ed1e79', handled: '#8cc63f', not_relevant: '#94a3b8' }
type App = ReturnType<typeof useApp>
type Col = { key: string; label: string; sort?: string; on: boolean; render: (l: LeadRow, x: App) => ReactNode; text: (l: LeadRow, x: App) => string }
const media = (l: LeadRow, x: App) => x.lookups.media.find((m) => m.id === l.media_id)?.name ?? ''
const t = (f: (l: LeadRow, x: App) => string | null | undefined) => ({ render: (l: LeadRow, x: App) => f(l, x) ?? '', text: (l: LeadRow, x: App) => f(l, x) ?? '' })
const cstatus = (l: LeadRow, x: App) => x.lookups.statuses.find((s) => s.id === l.contact_status_id)
// ברירת המחדל: העמודות והסדר של טבלת "מתעניינים חדשים" ב-Bmby. שאר העמודות ב"בחירת עמודות".
const allCols: Col[] = [
  { key: 'owner', label: tx('איש מכירות'), on: true, ...t((l, x) => x.userName(l.contact_owner_id ?? l.rep_id)) },
  { key: 'name', label: tx('שם המתעניין'), on: true, render: (l, x) => <><ContactLink id={l.contact_id} onOpen={x.openContact} className="font-semibold text-ink">{l.contact_name || tx('ללא שם')}</ContactLink>{l.is_returning && <span className="ms-1.5 text-[11px] font-normal text-violet">{tx('חוזר')}</span>}</>, text: (l) => l.contact_name },
  { key: 'score', label: tx('ציון'), on: true, render: (l) => <ScoreBadge contactId={l.contact_id} />, text: () => '' },
  { key: 'media', label: tx('מקור הגעה'), on: true, ...t(media) },
  { key: 'project', label: tx('מוצר'), on: true, ...t((l, x) => x.lookups.projects.find((p) => p.id === l.project_id)?.name) },
  { key: 'cstatus', label: tx('סטטוס'), on: true, ...t((l, x) => cstatus(l, x)?.name) },
  { key: 'origin', label: tx('קמפיין / מודעה'), on: true, render: (l) => (l.campaign || l.ad || l.custom?.answers?.length || l.custom?.ad)
      ? <span className="inline-flex max-w-52 items-center gap-1"><LeadOriginButton lead={l} /><span className="truncate text-start" title={[l.campaign, l.ad].filter(Boolean).join(' / ')}>{l.ad ?? l.campaign ?? tx('פרטי הטופס')}</span></span> : '',
    text: (l) => [l.campaign, l.ad_group, l.ad].filter(Boolean).join(' / ') },
  { key: 'answers', label: tx('תשובות סינון'), on: false, render: (l) => <span className="block max-w-72 truncate" title={leadAnswers(l).map((x) => `${x.q} ${x.a}`).join('\n')}>{leadAnswers(l).map((x) => x.a).join(' · ')}</span>, text: (l) => leadAnswers(l).map((x) => `${x.q} ${x.a}`).join(' | ') },
  { key: 'phone_work', label: tx('טלפון'), on: true, render: (l) => <span className="num">{l.contact_phone_work}</span>, text: (l) => l.contact_phone_work ?? '' },
  { key: 'phone', label: tx('סלולרי'), on: true, render: (l) => <span className="num">{l.contact_phone}</span>, text: (l) => l.contact_phone ?? '' },
  { key: 'created_at', label: tx('תאריך ליד'), sort: 'created_at', on: true, render: (l) => <span className="num">{fmtDateTime(l.created_at)}</span>, text: (l) => fmtDateTime(l.created_at) },
  { key: 'handled', label: tx('טופל'), sort: 'status', on: true, render: (l) => <LeadFlag lead={l} kind="handled" />, text: (l) => (l.status !== 'new' ? tx('כן') : tx('לא')) },
  { key: 'relevant', label: tx('רלוונטי'), on: true, render: (l) => <LeadFlag lead={l} kind="relevant" />, text: (l) => (l.status !== 'not_relevant' ? tx('כן') : tx('לא')) },
  { key: 'nr_reason', label: tx('סיבת לא רלוונטי'), on: true, render: (l) => <span className="block max-w-44 truncate text-slate-600" title={l.custom?.not_relevant_reason ?? ''}>{l.status === 'not_relevant' ? l.custom?.not_relevant_reason ?? '' : ''}</span>, text: (l) => (l.status === 'not_relevant' ? l.custom?.not_relevant_reason ?? '' : '') },
  { key: 'status', label: tx('סטטוס ליד'), on: false, render: (l) => <Badge color={statusColor[l.status]}>{leadStatusLabel[l.status]}</Badge>, text: (l) => leadStatusLabel[l.status] },
  { key: 'stage', label: tx('תחנת פייפליין'), on: false, ...t((l, x) => x.lookups.stages.find((s) => s.id === l.stage_id)?.name) },
  { key: 'email', label: tx('מייל'), on: false, ...t((l) => l.contact_email) },
  { key: 'rep', label: tx('נציג'), on: false, ...t((l, x) => x.userName(l.rep_id)) },
  { key: 'handled_at', label: tx('תאריך טיפול'), sort: 'handled_at', on: false, ...t((l) => fmtDateTime(l.handled_at)) },
  { key: 'response', label: tx('זמן תגובה'), sort: 'response_seconds', on: false, ...t((l) => fmtDuration(l.response_seconds)) },
  { key: 'city', label: tx('עיר'), on: false, ...t((l) => l.city) },
  { key: 'objections', label: tx('התנגדויות'), on: false, ...t((l) => l.contact_objections) },
  { key: 'device', label: tx('מכשיר'), on: false, ...t((l) => l.device) },
  { key: 'content', label: tx('תוכן'), on: false, render: (l) => <span className="block max-w-56 truncate" title={l.content ?? ''}>{l.content}</span>, text: (l) => l.content ?? '' },
  { key: 'campaign', label: tx('קמפיין'), on: false, ...t((l) => l.campaign) },
  { key: 'ad_group', label: tx('קבוצת מודעות'), on: false, ...t((l) => l.ad_group) },
  { key: 'ad', label: tx('מודעה'), on: false, ...t((l) => l.ad) },
  ...(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'fbc', 'campaign_id', 'adgroup_id', 'ad_id'] as const)
    .map((k): Col => ({ key: k, label: ({ campaign_id: 'campaignID', adgroup_id: 'adgroupId', ad_id: 'adId' } as Record<string, string>)[k] ?? k, on: false, ...t((l) => l[k]) })),
]
const presets: [string, number][] = [[tx('היום'), 0], [tx('7 ימים'), 6], [tx('30 יום'), 29], [tx('90 יום'), 89]]

type StatKind = 'total' | LeadStatus | 'meetings' | 'opps' | 'won'
/** מי מאחורי מספר בסיכום שבראש המסך: לידים, פגישות, הזדמנויות או עסקאות, עם קישור לתיק המתעניין */
function StatDrill({ kind, query, rep, onClose }: { kind: StatKind; query: LeadQuery; rep: string; onClose: () => void }) {
  const isLeads = kind === 'total' || kind === 'new' || kind === 'handled' || kind === 'not_relevant'
  const signingInStats = useApp().account.settings?.signing_in_stats?.on === true
  const from = query.from!, to = query.to!
  const leads = useQuery({ queryKey: ['leads', 'stat-drill', kind, { ...query, page: 0, sort: undefined, status: '' }], enabled: isLeads, queryFn: () => api.listLeads({ ...query, page: 0, pageSize: 1000, sort: undefined, status: kind === 'total' ? '' : kind as LeadStatus }) })
  const meets = useQuery({ queryKey: ['activities', 'stat-drill', from, to, rep], enabled: kind === 'meetings', queryFn: () => api.listActivities({ from, to, kinds: ['meeting'], status: 'all', ownerIds: rep ? [rep] : undefined }) })
  const opps = useQuery({ queryKey: ['opportunities', 'stat-drill', rep], enabled: kind === 'opps' || kind === 'won', queryFn: () => api.listOpportunities({ ownerIds: rep ? [rep] : undefined }) })
  if (leads.isLoading || meets.isLoading || opps.isLoading) return <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30"><Spinner /></div>
  const period = `${fmtDate(from)} – ${fmtDate(to)}`
  if (kind === 'meetings') return <MeetingsDialog title={tx('פגישות בתקופה')} sub={period} meetings={(meets.data ?? []).filter((a) => statMeeting(a, signingInStats))} onClose={onClose} />
  if (kind === 'opps') return <DealsDialog title={tx('הזדמנויות מכירה שנפתחו בתקופה')} sub={period} opps={(opps.data ?? []).filter((o) => o.created_at >= from && o.created_at <= to)} onClose={onClose} />
  if (kind === 'won') return <DealsDialog title={tx('עסקאות שנסגרו בתקופה')} sub={period} opps={(opps.data ?? []).filter((o) => o.status === 'won' && !!o.closed_at && o.closed_at >= from && o.closed_at <= to)} onClose={onClose} />
  const title = kind === 'total' ? tx('כל הלידים בתקופה') : kind === 'new' ? tx('לידים שלא טופלו') : kind === 'handled' ? tx('לידים שטופלו') : tx('לידים לא רלוונטיים')
  return <LeadsDialog title={title} leads={leads.data?.rows ?? []} onClose={onClose} />
}

export default function Leads() {
  const app = useApp()
  const { lookups, isManager, openContact, openActivity, openOpportunity, user, account } = app
  // סינון לפי מוצר / בניין של הליד (לא סביבת העבודה שבסרגל העליון)
  const [project, setProject] = useState('')
  const qc = useQueryClient()
  const [days, setDays] = useState(29)
  const [from, setFrom] = useState(toDateInput(addDays(new Date(), -29))); const [to, setTo] = useState(toDateInput(new Date()))
  const [status, setStatus] = useState<LeadStatus | ''>(''); const [rep, setRep] = useState(''); const [mediaId, setMediaId] = useState('')
  const [search, setSearch] = useState(''); const [deb, setDeb] = useState('')
  const [page, setPage] = useState(0); const [sort, setSort] = useState<LeadQuery['sort']>({ col: 'created_at', dir: 'desc' })
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [sms, setSms] = useState(false)
  const [colsOpen, setColsOpen] = useState(false); const [colsPos, setColsPos] = useState({ top: 0, left: 0 })
  const [on, setOn] = useState<Set<string>>(() => {
    try { const s = localStorage.getItem('leads.cols.v6'); if (s) return new Set(JSON.parse(s) as string[]) } catch { /* אין אחסון */ }
    return new Set(allCols.filter((c) => c.on).map((c) => c.key))
  })
  useEffect(() => { try { localStorage.setItem('leads.cols.v6', JSON.stringify([...on])) } catch { /* אין אחסון */ } }, [on])
  useEffect(() => { const x = setTimeout(() => setDeb(search), 200); return () => clearTimeout(x) }, [search])
  useEffect(() => { setPage(0); setSel(new Set()) }, [from, to, status, rep, mediaId, project, deb])

  const query: LeadQuery = useMemo(() => ({
    page, pageSize: 50, sort, status, mediaId: mediaId || undefined, projectId: project || undefined, search: deb, repIds: rep ? [rep] : undefined,
    from: startOfDay(new Date(from)).toISOString(), to: endOfDay(new Date(to)).toISOString(),
  }), [page, sort, status, mediaId, project, deb, rep, from, to])
  const list = useQuery({ queryKey: ['leads', 'list', query], queryFn: () => api.listLeads(query), placeholderData: keepPreviousData })
  const stats = useQuery({ queryKey: ['leads', 'stats', { ...query, page: 0, sort: undefined, status: '' }], queryFn: () => api.leadStats({ ...query, includeSigning: account.settings?.signing_in_stats?.on === true }), placeholderData: keepPreviousData })
  const sm = useQuery({ queryKey: ['summary', query.from, query.to, rep], queryFn: () => api.summary(query.from!, query.to!, rep ? [rep] : undefined), placeholderData: keepPreviousData })
  const nr = useQuery({ queryKey: ['leads', 'nr', { ...query, page: 0, sort: undefined, status: 'not_relevant' }], queryFn: () => api.listLeads({ ...query, page: 0, pageSize: 1, status: 'not_relevant' }), placeholderData: keepPreviousData })

  // ליד חדש שנכנס בזמן שהמסך פתוח מסומן לכמה שניות
  const seen = useRef<Set<string> | null>(null)
  const rows = list.data?.rows ?? []
  const fresh = new Set(seen.current && page === 0 ? rows.filter((r) => !seen.current!.has(r.id) && Date.now() - new Date(r.created_at).getTime() < 15000).map((r) => r.id) : [])
  useEffect(() => { if (list.data) seen.current = new Set([...(seen.current ?? []), ...list.data.rows.map((r) => r.id)]) }, [list.data])

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['leads'] }); void qc.invalidateQueries({ queryKey: ['summary'] }) }
  const delLeads = useMutation({ mutationFn: () => api.deleteLeads([...sel]), onSuccess: () => { setSel(new Set()); refresh() } })
  const bulk = useMutation({ mutationFn: (patch: Parameters<typeof api.updateLeads>[1]) => api.updateLeads([...sel], patch), onSuccess: () => { setSel(new Set()); refresh() } })
  const one = useMutation({ mutationFn: ({ id, patch }: { id: string; patch: Parameters<typeof api.updateLead>[1] }) => api.updateLead(id, patch), onSuccess: refresh })
  // תצוגות שמורות: מסננים + עמודות, לכל משתמש
  const views = useQuery({ queryKey: ['rows', 'saved_views', 'leads'], queryFn: () => api.listRows<SavedView>('saved_views', { screen: 'leads' }) })
  const [viewName, setViewName] = useState<string | null>(null)
  const saveView = useMutation({
    mutationFn: () => api.saveSetting('saved_views', { screen: 'leads', name: viewName!.trim(), filters: { days, status, rep, mediaId, search }, columns: [...on] }),
    onSuccess: () => { setViewName(null); void qc.invalidateQueries({ queryKey: ['rows', 'saved_views'] }) },
  })
  const delView = useMutation({ mutationFn: (id: string) => api.deleteSetting('saved_views', id), onSuccess: () => qc.invalidateQueries({ queryKey: ['rows', 'saved_views'] }) })
  const applyView = (v: SavedView) => {
    const f = v.filters as { days?: number; status?: LeadStatus | ''; rep?: string; mediaId?: string; search?: string }
    if (typeof f.days === 'number' && f.days >= 0) setRange(f.days)
    setStatus(f.status ?? ''); setRep(f.rep ?? ''); setMediaId(f.mediaId ?? ''); setSearch(f.search ?? '')
    if (v.columns?.length) setOn(new Set(v.columns))
  }
  const cols = allCols.filter((c) => on.has(c.key))
  const [drill, setDrill] = useState<StatKind | null>(null)   // מספר בסיכום שנפתח לרשימה
  const s = stats.data
  const notRel = nr.data?.total ?? 0
  const handledOnly = s ? Math.max(0, s.handled - notRel) : 0
  const pct = s && s.total ? Math.round((s.handled / s.total) * 100) : 0
  const setRange = (d: number) => { setDays(d); setFrom(toDateInput(addDays(new Date(), -d))); setTo(toDateInput(new Date())) }
  const exportCsv = async () => {
    const all = await api.listLeads({ ...query, page: 0, pageSize: 5000 })
    downloadCsv(`leads-${from}_${to}.csv`, [cols.map((c) => c.label), ...all.rows.map((l) => cols.map((c) => c.text(l, app)))])
  }
  const allOnPage = rows.length > 0 && rows.every((r) => sel.has(r.id))
  const toggle = (id: string) => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setSel(n) }
  const resp = s?.avgResponseMin == null ? '—' : s.avgResponseMin < 60 ? tx('{0} דק׳', s.avgResponseMin) : tx('{0} שע׳', (s.avgResponseMin / 60).toFixed(1))

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{tx('לידים')}</h1>
        <div className="flex gap-2">
          <Btn onClick={exportCsv}><Download size={15} />{tx('ייצוא ל-Excel')}</Btn>
          <Btn variant="primary" onClick={() => app.openNewContact(true)}>{tx('ליד חדש')}</Btn>
        </div>
      </div>

      {/* סיכום: סטטוס לידים, לידומטר ומדדים */}
      <div className="grid gap-3 lg:grid-cols-[auto_auto_1fr]">
        <section className="card flex items-center gap-5 p-4">
          <Donut label={`${pct}%`} sub={tx('ציון טיפול')} parts={[{ name: tx('טופל'), value: handledOnly, color: statusColor.handled }, { name: tx('לא רלוונטי'), value: notRel, color: statusColor.not_relevant }, { name: tx('לא טופל'), value: s?.unhandled ?? 0, color: statusColor.new }]} />
          <ul className="space-y-1.5 text-sm">
            {([['handled', handledOnly], ['new', s?.unhandled ?? 0], ['not_relevant', notRel]] as [LeadStatus, number][]).map(([k, v]) => (
              <li key={k}><button onClick={() => setDrill(k)} title={tx('מי אלה? לחיצה מציגה את הרשימה')} className="flex w-36 items-center gap-2 rounded-lg px-2 py-1 text-start hover:bg-slate-50">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: statusColor[k] }} /><span className="flex-1 text-slate-600">{leadStatusLabel[k]}</span><b className="text-ink">{v}</b></button></li>
            ))}
          </ul>
        </section>
        <button type="button" onClick={() => setDrill('new')} title={tx('מי אלה? לחיצה מציגה את הרשימה')} className="card flex flex-col items-center justify-center px-6 py-3 hover:ring-1 hover:ring-brand">
          <span className="mb-1 block text-xs font-medium text-slate-500">{tx('לידומטר')}</span>
          <Gauge value={s?.unhandled ?? 0} max={s?.total ?? 0} />
        </button>
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-5 lg:grid-cols-3 2xl:grid-cols-5">
          {([[tx('סך הכול לידים'), s?.total.toLocaleString(), 'total'], [tx('פגישות'), s?.meetings, 'meetings'], [tx('הזדמנויות מכירה'), sm.data?.opps_created, 'opps'], [tx('עסקאות'), sm.data?.won, 'won'], [tx('זמן תגובה ממוצע'), resp, null]] as [string, string | number | undefined, StatKind | null][]).map(([l, v, k]) => k ? (
            <button key={l} type="button" onClick={() => setDrill(k)} title={tx('מי אלה? לחיצה מציגה את הרשימה')} className="card flex flex-col justify-center px-[10px] py-2 text-start hover:border-brand"><span className="block text-[16px] leading-6 text-ink">{l}</span><span className="mt-1 block text-[26px] font-normal leading-7 text-ink">{v ?? '…'}</span></button>
          ) : (
            <div key={l} className="card flex flex-col justify-center px-[10px] py-2"><div className="text-[16px] leading-6 text-ink">{l}</div><div className="mt-1 text-[26px] font-normal leading-7 text-ink">{v ?? '…'}</div></div>
          ))}
        </section>
      </div>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="seg">{presets.map(([l, d]) => <button key={d} data-on={days === d} onClick={() => setRange(d)}>{l}</button>)}</div>
          <input type="date" aria-label={tx('מתאריך')} className="field !w-auto !py-1.5 text-xs" value={from} max={to} onChange={(e) => { setFrom(e.target.value); setDays(-1) }} />
          <input type="date" aria-label={tx('עד תאריך')} className="field !w-auto !py-1.5 text-xs" value={to} min={from} onChange={(e) => { setTo(e.target.value); setDays(-1) }} />
          <select aria-label={tx('סטטוס ליד')} className="field !w-auto !py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value as LeadStatus | '')}>
            <option value="">{tx('כל הסטטוסים')}</option>{(Object.keys(leadStatusLabel) as LeadStatus[]).map((k) => <option key={k} value={k}>{leadStatusLabel[k]}</option>)}
          </select>
          <select aria-label={tx('נציג')} className="field !w-auto !py-1.5 text-xs" value={rep} onChange={(e) => setRep(e.target.value)}>
            <option value="">{tx('כל הנציגים')}</option>{lookups.users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
          <select aria-label={tx('מדיה')} className="field !w-auto !py-1.5 text-xs" value={mediaId} onChange={(e) => setMediaId(e.target.value)}>
            <option value="">{tx('כל המקורות')}</option>{lookups.media.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <select aria-label={tx('פרויקט')} className={`field !w-auto !py-1.5 text-xs ${project ? '!border-brand !bg-brand-soft' : ''}`} value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">{tx('כל הפרויקטים')}</option>{lookups.projects.filter((p) => p.status !== 'archived' || p.id === project).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input className="field !w-44 !py-1.5 text-xs" placeholder={tx('חיפוש חופשי')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="ms-auto flex flex-wrap items-center gap-1.5">
            {(views.data ?? []).map((v) => (
              <span key={v.id} className="inline-flex items-center rounded-full border border-line bg-white text-xs text-slate-700">
                <button className="rounded-s-full py-1 pe-1.5 ps-3 hover:text-brand" onClick={() => applyView(v)}>{v.name}</button>
                <button aria-label={tx('מחיקת התצוגה {0}', v.name)} className="rounded-e-full py-1 pe-2 ps-1 text-slate-400 hover:text-alert" onClick={() => delView.mutate(v.id)}>×</button>
              </span>
            ))}
            {viewName == null ? <Btn size="sm" variant="ghost" onClick={() => setViewName('')}>{tx('שמירת תצוגה')}</Btn> : (
              <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); if (viewName.trim()) saveView.mutate() }}>
                <input autoFocus className="field !w-32 !py-1 text-xs" placeholder={tx('שם התצוגה')} value={viewName} onChange={(e) => setViewName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setViewName(null)} />
                <Btn size="sm" variant="primary" type="submit" disabled={!viewName.trim() || saveView.isPending}>{tx('שמירה')}</Btn>
              </form>
            )}
          </div>
          <div>
            <Btn size="sm" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setColsPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 272)) }); setColsOpen(!colsOpen) }}><Columns3 size={14} />{tx('בחירת עמודות (')}{cols.length})</Btn>
            {colsOpen && <div className="fixed inset-0 z-40" onClick={() => setColsOpen(false)} />}
            {colsOpen && (
              <div className="anim-pop fixed z-50 w-64 overflow-y-auto rounded-lg border border-line bg-white p-2 text-start shadow-pop" style={{ top: colsPos.top, left: colsPos.left, maxHeight: `calc(100vh - ${colsPos.top + 12}px)` }}>
                <div className="mb-1 flex justify-between px-2 text-xs"><button className="text-brand hover:underline" onClick={() => setOn(new Set(allCols.map((c) => c.key)))}>{tx('הכול')}</button><button className="text-brand hover:underline" onClick={() => setOn(new Set(allCols.filter((c) => c.on).map((c) => c.key)))}>{tx('ברירת מחדל')}</button></div>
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
            <span className="font-semibold text-brand">{sel.size} {tx('נבחרו')}</span>
            <Btn size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ status: 'handled' })}>{tx('סימון כטופל')}</Btn>
            <Btn size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ status: 'not_relevant' })}>{tx('לא רלוונטי')}</Btn>
            <select aria-label={tx('שינוי תחנה')} className="field !w-auto !py-1.5 text-xs" value="" onChange={(e) => e.target.value && bulk.mutate({ stage_id: e.target.value })}>
              <option value="">{tx('שינוי תחנת פייפליין…')}</option>{lookups.stages.filter((x) => x.is_active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            {isManager && (
              <select aria-label={tx('העברה לנציג')} className="field !w-auto !py-1.5 text-xs" value="" onChange={(e) => e.target.value && bulk.mutate({ rep_id: e.target.value })}>
                <option value="">{tx('העברה לנציג…')}</option>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
              </select>
            )}
            <DeleteBtn label={tx('מחיקת {0} לידים', sel.size)} busy={delLeads.isPending} onDelete={() => delLeads.mutate()} />
            <Btn size="sm" variant="ghost" onClick={() => setSel(new Set())}>{tx('ביטול בחירה')}</Btn>
            {(bulk.error ?? delLeads.error) != null && <ErrorNote error={bulk.error ?? delLeads.error} />}
          </div>
        )}

        {list.error ? <div className="p-4"><ErrorNote error={list.error} /></div> : list.isLoading ? <Spinner /> : rows.length === 0 ? (
          <Empty title={tx('אין לידים שמתאימים לסינון')} hint={tx('אפשר להרחיב את טווח התאריכים או לנקות מסננים.')} action={<Btn size="sm" onClick={() => { setStatus(''); setRep(''); setMediaId(''); setSearch(''); setRange(89) }}>{tx('ניקוי מסננים')}</Btn>} />
        ) : (
          <>
            <ul className={`divide-y divide-line sm:hidden ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
              {rows.map((l) => {
                const st = cstatus(l, app)
                return (
                  <li key={l.id} className={`flex items-start gap-3 px-3 py-3 ${fresh.has(l.id) ? 'row-new' : ''}`}>
                    <input type="checkbox" className="mt-1.5" aria-label={tx('בחירת {0}', l.contact_name)} checked={sel.has(l.id)} onChange={() => toggle(l.id)} />
                    <button className="min-w-0 flex-1 text-start" onClick={() => openContact(l.contact_id)}>
                      <div className="truncate font-semibold text-ink">{l.contact_name || tx('ללא שם')}</div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">{[fmtDateTime(l.created_at), media(l, app), app.userName(l.rep_id)].filter(Boolean).join(' · ')}</div>
                      {l.content && <div className="mt-0.5 truncate text-xs text-slate-600">{l.content}</div>}
                      {st && <div className="mt-1.5"><Badge color={st.color}>{st.name}</Badge></div>}
                    </button>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <LeadFlag lead={l} kind="handled" withLabel />
                      <LeadFlag lead={l} kind="relevant" withLabel />
                    </div>
                    {l.contact_phone && <a aria-label={tx('חיוג')} href={`tel:${l.contact_phone}`} className="rounded-full bg-brand-soft p-2.5 text-brand"><Phone size={16} /></a>}
                  </li>
                )
              })}
            </ul>
            <div className="hidden items-center gap-3 border-b border-line px-4 py-2 text-xs text-slate-500 sm:flex">
              <span>{list.data?.total.toLocaleString()} {tx('רשומות נמצאו, מראה את עמוד מספר')} {page + 1} {tx('מתוך')} {Math.max(1, Math.ceil((list.data?.total ?? 0) / 50))}</span>
              <button onClick={() => setSms(true)} title={tx('SMS מרובה')} aria-label={tx('SMS מרובה')} className="ms-auto rounded p-1 text-brand hover:bg-slate-100"><MessagesSquare size={18} /></button>
              <button onClick={exportCsv} title={tx('ייצוא ל-Excel')} aria-label={tx('ייצוא ל-Excel')} className="rounded p-1 text-[#5f9a17] hover:bg-slate-100"><FileSpreadsheet size={18} /></button>
              <button onClick={() => window.print()} title={tx('הדפסה')} aria-label={tx('הדפסה')} className="rounded p-1 text-slate-500 hover:bg-slate-100"><Printer size={18} /></button>
            </div>
            <div id="print-area" className={`hidden max-h-[70vh] overflow-auto sm:block ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
              <table className="tbl tbl-center">
                <thead>
                  <tr>
                    <th className="w-8"><input type="checkbox" aria-label={tx('בחירת הכול')} checked={allOnPage} onChange={() => setSel(allOnPage ? new Set() : new Set(rows.map((r) => r.id)))} /></th>
                    <th className="w-8" /><th className="w-8" />
                    {cols.map((c) => (
                      <th key={c.key}>
                        {c.sort ? (
                          <button className="inline-flex items-center gap-1 hover:text-ink" onClick={() => { setPage(0); setSort({ col: c.sort!, dir: sort?.col === c.sort && sort?.dir === 'desc' ? 'asc' : 'desc' }) }}>
                            {c.label}{sort?.col === c.sort && (sort.dir === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
                          </button>
                        ) : c.label}
                      </th>
                    ))}
                    <th>{tx('פעולות')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((l, i) => {
                    const wa = /וואטס|whats/i.test(media(l, app))
                    return (
                      <tr key={l.id} className={fresh.has(l.id) ? 'row-new' : ''}>
                        <td><input type="checkbox" aria-label={tx('בחירת {0}', l.contact_name)} checked={sel.has(l.id)} onChange={() => toggle(l.id)} /></td>
                        <td className="!text-slate-400">{page * 50 + i + 1}</td>
                        <td><LeadTypeIcon type={wa ? 'whatsapp' : l.is_returning ? 'returning' : 'new'} /></td>
                        {cols.map((c) => <td key={c.key}>{c.render(l, app)}</td>)}
                        <td>
                          <div className="flex items-center justify-center gap-0.5 text-slate-400">
                            {l.contact_phone && <>
                              <a aria-label={tx('חיוג')} title={tx('חיוג')} href={`tel:${l.contact_phone}`} className="rounded p-1 hover:bg-white hover:text-brand"><Phone size={15} /></a>
                              <a aria-label="SMS" title="SMS" href={`sms:${l.contact_phone}`} className="rounded p-1 hover:bg-white hover:text-brand"><MessageSquare size={15} /></a>
                              <a aria-label={tx('וואטסאפ')} title={tx('וואטסאפ')} target="_blank" rel="noreferrer" href={waLink('972' + l.contact_phone.replace(/\D/g, '').replace(/^0/, ''))} className="rounded p-1 hover:bg-white hover:text-[#25d366]"><MessageCircle size={15} /></a>
                            </>}
                            <select aria-label={tx('פעולה על הליד')} value="" className="rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-slate-500 hover:border-line hover:bg-white"
                              onChange={(e) => {
                                const v = e.target.value
                                if (v === 'task' || v === 'meeting') openActivity({ kind: v, contactId: l.contact_id, contactName: l.contact_name })
                                else if (v === 'opp') openOpportunity({ contactId: l.contact_id, contactName: l.contact_name })
                                else if (v) one.mutate({ id: l.id, patch: { status: v as LeadStatus } })
                              }}>
                              <option value="">{tx('עוד…')}</option>
                              <option value="task">{tx('הוספת משימה')}</option><option value="meeting">{tx('הוספת פגישה')}</option><option value="opp">{tx('יצירת הזדמנות מכירה')}</option>
                              <option disabled>──────</option>
                              <option value="handled">{tx('סטטוס: טופל')}</option><option value="new">{tx('סטטוס: לא טופל')}</option><option value="not_relevant">{tx('סטטוס: לא רלוונטי')}</option>
                            </select>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
        {list.data && <Pager page={page} pageSize={50} total={list.data.total} onPage={setPage} />}
      </div>
      {one.error != null && <ErrorNote error={one.error} />}
      {sms && <BulkSms rows={(list.data?.rows ?? []).filter((r) => sel.size === 0 || sel.has(r.id))} onClose={() => setSms(false)} />}
      <p className="text-xs text-slate-500">{tx('מחובר כ-')}{user.full_name}. {isManager ? tx('מוצגים כל הלידים בחשבון.') : tx('מוצגים הלידים שלך ולידים לא משויכים.')}</p>
      {drill && <StatDrill kind={drill} query={query} rep={rep} onClose={() => setDrill(null)} />}
    </div>
  )
}

/** SMS מרובה: הנמענים המסומנים (או כל העמוד), תבנית ותצוגה מקדימה. השליחה תופעל עם חיבור ספק ה-SMS. */
function BulkSms({ rows, onClose }: { rows: LeadRow[]; onClose: () => void }) {
  const { lookups } = useApp()
  const phones = [...new Set(rows.map((r) => r.contact_phone).filter(Boolean))] as string[]
  const [tpl, setTpl] = useState(lookups.templates.find((t) => t.is_active)?.id ?? '')
  const body = lookups.templates.find((t) => t.id === tpl)?.body ?? ''
  const [copied, setCopied] = useState(false)
  return (
    <Modal title={tx('SMS מרובה')} onClose={onClose} footer={<><Btn onClick={onClose}>{tx('סגירה')}</Btn><Btn variant="primary" disabled title={tx('יופעל עם חיבור ספק ה-SMS')}>{tx('שליחה ל-')}{phones.length}</Btn></>}>
      <div className="space-y-3 text-sm">
        <p>{phones.length} {tx('נמענים')} {rows.length && phones.length < rows.length ? tx('(ל-{0} אין סלולרי)', rows.length - phones.length) : ''}{tx('. השליחה עצמה תופעל אחרי חיבור ספק ה-SMS.')}</p>
        <select aria-label={tx('תבנית')} className="field" value={tpl} onChange={(e) => setTpl(e.target.value)}><option value="">{tx('ללא תבנית')}</option>{lookups.templates.filter((t) => t.is_active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        {body && <p className="whitespace-pre-wrap rounded-[3px] bg-[#e9ecef] p-3">{body}</p>}
        <Btn size="sm" onClick={() => { void navigator.clipboard?.writeText(phones.join(', ')).then(() => setCopied(true)) }}>{copied ? tx('הועתק') : tx('העתקת המספרים')}</Btn>
      </div>
    </Modal>
  )
}

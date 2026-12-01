import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Phone } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity } from '../lib/types'
import { addDays, endOfDay, fmtDate, fmtDay, fmtTime, kindLabel, leadStatusLabel, startOfDay, toDateInput } from '../lib/util'
import { Badge, Btn, Empty, Spinner } from '../components/ui'

/** סדר יום, במבנה של Bmby: פגישות, משימות, סטטיסטיקה מהירה, שיחות ולידים נכנסים */
export default function Agenda() {
  const { user, openContact, openActivity, lookups, userName, isManager } = useApp()
  const qc = useQueryClient()
  const now = new Date()
  const from = startOfDay(now).toISOString(), to = endOfDay(now).toISOString()
  const [scope, setScope] = useState<'mine' | 'all'>('mine')
  const [callTab, setCallTab] = useState<'none' | 'in' | 'out'>('none')
  const [sFrom, setSFrom] = useState(toDateInput(addDays(now, -30))); const [sTo, setSTo] = useState(toDateInput(now))
  const mine = { ownerIds: [user.id] }
  const today = useQuery({ queryKey: ['activities', 'today', user.id, from], queryFn: () => api.listActivities({ ...mine, kinds: ['task', 'meeting'], from, to, status: 'all' }) })
  const overdue = useQuery({ queryKey: ['activities', 'overdue', user.id, from], queryFn: () => api.listActivities({ ...mine, kinds: ['task', 'meeting'], overdueBefore: from, status: 'open' }) })
  const week = addDays(startOfDay(now), -6).toISOString()
  const incoming = useQuery({ queryKey: ['leads', 'incoming', scope, user.id, week], queryFn: () => api.listLeads({ page: 0, pageSize: 12, from: week, repIds: scope === 'mine' ? [user.id] : undefined }) })
  const calls = useQuery({ queryKey: ['activities', 'calls', user.id, week], queryFn: () => api.listActivities({ ownerIds: isManager ? undefined : [user.id], kinds: ['call'], from: week, to, status: 'all' }) })
  const sf = new Date(sFrom + 'T00:00:00').toISOString(), st = new Date(sTo + 'T23:59:59').toISOString()
  const sum = useQuery({ queryKey: ['summary', sf, st, 'agenda'], queryFn: () => api.summary(sf, st) })
  const active = useQuery({ queryKey: ['contacts', 'activeCount'], queryFn: () => api.listContacts({ page: 0, pageSize: 1, activeOnly: true }) })
  const opps = useQuery({ queryKey: ['opportunities', ''], queryFn: () => api.listOpportunities({}) })
  const done = useMutation({
    mutationFn: (a: Activity) => api.updateActivity(a.id, { status: a.status === 'done' ? 'open' : 'done' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  })

  const all = today.data ?? []
  const meetings = all.filter((a) => a.kind === 'meeting'), tasks = all.filter((a) => a.kind === 'task')
  const late = overdue.data ?? []
  const lateTasks = late.filter((a) => a.kind === 'task'), lateMeetings = late.filter((a) => a.kind === 'meeting')
  const counts = (list: Activity[], lateN: number) => `מתוכנן להיום: ${list.length} | בוצע: ${list.filter((a) => a.status === 'done').length} | לא בוצע: ${list.filter((a) => a.status === 'open').length + lateN}`

  const item = (a: Activity, isLate = false) => (
    <li key={a.id} className={`flex gap-3 px-4 py-3 ${a.status === 'done' ? 'opacity-55' : ''}`}>
      <input type="checkbox" className="mt-1" aria-label="בוצע" checked={a.status === 'done'} onChange={() => done.mutate(a)} />
      <div className={`num w-14 shrink-0 text-right text-xs leading-5 ${isLate ? 'font-semibold text-alert' : 'text-brand'}`}>
        {isLate ? fmtDate(a.start_at) : <>{fmtTime(a.start_at)}<br />{fmtTime(a.end_at)}</>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <button className={`text-right text-sm font-semibold text-ink hover:text-brand ${a.status === 'done' ? 'line-through' : ''}`} onClick={() => openActivity({ activity: a })}>{a.subject || kindLabel[a.kind]}</button>
          {a.contact_id && <button className="text-sm text-slate-500 hover:text-brand hover:underline" onClick={() => openContact(a.contact_id!)}>{a.contact_name}</button>}
        </div>
        {(a.body || a.location) && <p className="mt-0.5 truncate text-sm text-slate-600">{[a.body, a.location].filter(Boolean).join(' · ')}</p>}
        {a.contact_phone && <a href={`tel:${a.contact_phone}`} className="num mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-0.5 text-xs text-slate-700 hover:border-brand hover:text-brand"><Phone size={11} />{a.contact_phone}</a>}
      </div>
    </li>
  )
  const panel = (title: string, sub: string, action: ReactNode, body: ReactNode) => (
    <section className="card min-w-0 overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-4 py-3">
        <h2 className="text-[17px] font-normal text-[#2f3a43]">{title}</h2><span className="text-xs text-slate-500">{sub}</span><div className="mr-auto min-w-0 max-w-full">{action}</div>
      </header>
      {body}
    </section>
  )
  const group = (label: string, tone = '') => <div className={`border-b border-line border-r-[3px] border-r-brand bg-white px-4 py-1.5 text-[13px] italic ${tone || 'text-slate-600'}`}>{label}</div>
  const stages = lookups.stages.filter((s) => s.is_active)
  const projRows = lookups.projects.map((p) => ({ p, list: (opps.data ?? []).filter((o) => o.project_id === p.id) })).filter((r) => r.list.length)
  const callRows = (calls.data ?? []).filter((a) => callTab === 'none' ? a.subject === 'אין מענה' : callTab === 'in' ? a.subject === 'שיחה נכנסת' : a.subject !== 'שיחה נכנסת' && a.subject !== 'אין מענה').slice(0, 8)
  const s = sum.data

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="page-title">סדר יום</h1><p className="mt-0.5 text-sm text-slate-600">{fmtDay(now)} · {user.full_name}</p></div>
        <div className="flex gap-2"><Btn onClick={() => openActivity({ kind: 'task' })}>משימה</Btn><Btn variant="primary" onClick={() => openActivity({ kind: 'meeting' })}>פגישה</Btn></div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {panel('פגישות', counts(meetings, lateMeetings.length), null, today.isLoading ? <Spinner /> : <>
            {group('פגישות להיום')}
            {meetings.length ? <ul className="divide-y divide-line">{meetings.map((a) => item(a))}</ul> : <Empty title="אין פגישות להיום" action={<Btn size="sm" onClick={() => openActivity({ kind: 'meeting' })}>הוספת פגישה</Btn>} />}
            {lateMeetings.length > 0 && <>{group('פגישות שלא עודכנו', 'text-alert')}<ul className="divide-y divide-line">{lateMeetings.slice(0, 6).map((a) => item(a, true))}</ul></>}
          </>)}

          {panel('סטטיסטיקה מהירה', '', <span className="flex flex-wrap items-center gap-1 text-xs"><input type="date" aria-label="מתאריך" className="field !w-auto !px-2 !py-1 text-xs" value={sFrom} max={sTo} onChange={(e) => setSFrom(e.target.value)} /><input type="date" aria-label="עד תאריך" className="field !w-auto !px-2 !py-1 text-xs" value={sTo} min={sFrom} onChange={(e) => setSTo(e.target.value)} /></span>, <>
            <div className="grid grid-cols-5 divide-x divide-x-reverse divide-line border-b border-line text-center">
              {([['לידים', s?.leads], ['בתהליך', s?.opps_open], ['עסקאות', s?.won], ['לא מטופלים', s?.unhandled], ['פעילים', active.data?.total]] as [string, number | undefined][]).map(([l, v]) => (
                <div key={l} className="px-1 py-3"><div className="text-xs text-slate-500">{l}</div><div className={`mt-1 text-xl font-bold ${l === 'לא מטופלים' && v ? 'text-alert' : 'text-ink'}`}>{v?.toLocaleString() ?? '…'}</div></div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="tbl tbl-bar !min-w-0">
                <thead><tr><th>מוצרים</th>{stages.map((x) => <th key={x.id}>{x.name}</th>)}</tr></thead>
                <tbody>
                  {projRows.map(({ p, list }) => <tr key={p.id}><td className="font-medium !text-ink">{p.name}</td>{stages.map((x) => <td key={x.id}>{list.filter((o) => o.stage_id === x.id).length}</td>)}</tr>)}
                  {projRows.length === 0 && <tr><td colSpan={stages.length + 1} className="!py-6 text-center !text-slate-500">אין הזדמנויות מכירה עדיין</td></tr>}
                  {projRows.length > 0 && <tr className="total"><td>סה"כ בכל הפרויקטים</td>{stages.map((x) => <td key={x.id}>{(opps.data ?? []).filter((o) => o.stage_id === x.id).length}</td>)}</tr>}
                </tbody>
              </table>
            </div>
          </>)}

          {panel('שיחות', '7 ימים אחרונים', <div className="seg">{([['none', 'לא טופל'], ['in', 'שיחות נכנסות'], ['out', 'יוצאות']] as [typeof callTab, string][]).map(([k, l]) => <button key={k} data-on={callTab === k} onClick={() => setCallTab(k)}>{l}</button>)}</div>,
            callRows.length ? (
              <table className="tbl tbl-bar !min-w-0"><thead><tr><th>תאריך</th><th>שעה</th><th>מאת (מתעניין)</th><th>אל (נציג)</th></tr></thead>
                <tbody>{callRows.map((a) => <tr key={a.id} className="cursor-pointer" onClick={() => a.contact_id && openContact(a.contact_id)}><td>{fmtDate(a.start_at ?? a.created_at)}</td><td>{fmtTime(a.start_at ?? a.created_at)}</td><td className="font-medium !text-ink">{a.contact_name}</td><td>{userName(a.owner_id)}</td></tr>)}</tbody></table>
            ) : <p className="px-4 py-6 text-center text-sm text-slate-500">{callTab === 'none' ? 'אין שיחות שלא נענו. "אין מענה" נרשם מכרטיס המתעניין.' : 'אין שיחות להצגה. יומן שיחות מלא יגיע עם חיבור המרכזיה.'}</p>)}

          {panel('לידים נכנסים', '7 ימים אחרונים', <div className="flex items-center gap-3"><div className="seg"><button data-on={scope === 'mine'} onClick={() => setScope('mine')}>שלי</button><button data-on={scope === 'all'} onClick={() => setScope('all')}>הכל</button></div><Link to="/leads" className="text-xs text-brand hover:underline">לכל הלידים</Link></div>,
            incoming.isLoading ? <Spinner /> : incoming.data?.rows.length ? (
              <div className="overflow-x-auto"><table className="tbl tbl-bar !min-w-0"><thead><tr><th>תאריך</th><th>שם</th><th>מקור הגעה</th><th>נציג</th><th>טופל</th></tr></thead>
                <tbody>{incoming.data.rows.map((l) => (
                  <tr key={l.id} className="cursor-pointer" onClick={() => openContact(l.contact_id)}>
                    <td>{fmtDate(l.created_at)}</td><td className="font-medium !text-ink">{l.contact_name}</td><td>{lookups.media.find((m) => m.id === l.media_id)?.name}</td><td>{userName(l.rep_id)}</td>
                    <td><Badge color={l.status === 'new' ? '#ed1e79' : l.status === 'handled' ? '#8cc63f' : '#94a3b8'}>{leadStatusLabel[l.status]}</Badge></td>
                  </tr>
                ))}</tbody></table></div>
            ) : <Empty title="לא נכנסו לידים ב-7 הימים האחרונים" />)}
        </div>

        {panel('משימות', counts(tasks, lateTasks.length), null, today.isLoading || overdue.isLoading ? <Spinner /> : <>
          {group('משימות להיום')}
          {tasks.length ? <ul className="divide-y divide-line">{tasks.map((a) => item(a))}</ul> : <Empty title="אין משימות להיום" action={<Btn size="sm" onClick={() => openActivity({ kind: 'task' })}>הוספת משימה</Btn>} />}
          {lateTasks.length > 0 && <>{group(`משימות שלא עודכנו (${lateTasks.length})`, 'text-alert')}<ul className="divide-y divide-line">{lateTasks.slice(0, 30).map((a) => item(a, true))}</ul></>}
        </>)}
      </div>
    </div>
  )
}

import { tx, txData, SUBJ_NO_ANSWER, SUBJ_INCOMING, isEn, LOCALE } from '../lib/i18n'
import { Fragment, useState, type ReactNode } from 'react'
import LeadsOverview from '../components/LeadsOverview'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronUp, Phone, Printer, RefreshCw, Settings2, UserRound } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity } from '../lib/types'
import { addDays, endOfDay, fmtDate, fmtDay, fmtTime, kindLabel, leadStatusLabel, startOfDay, toDateInput } from '../lib/util'
import { Badge, Btn, ContactLink, Empty, Spinner } from '../components/ui'
import { Donut, Lines, eur } from '../components/charts'
import type { Goal } from '../lib/types'

/** סדר יום, במבנה של Bmby: פגישות, משימות, סטטיסטיקה מהירה, שיחות ולידים נכנסים */
export default function Agenda() {
  const { user, openContact, openActivity, lookups, userName, isManager, project } = useApp()
  const qc = useQueryClient()
  const now = new Date()
  const from = startOfDay(now).toISOString(), to = endOfDay(now).toISOString()
  const [scope, setScope] = useState<'mine' | 'all'>('mine')
  const [callTab, setCallTab] = useState<'none' | 'in' | 'out' | 'callme'>('none')
  const [sFrom, setSFrom] = useState(toDateInput(addDays(now, -30))); const [sTo, setSTo] = useState(toDateInput(now))
  // סינון נציגים לפאנלים של פגישות ומשימות (כמו ב-Bmby: הכל / ברירת מחדל / בחירה)
  const [repsBy, setRepsBy] = useState<Record<string, string[]>>({ meetings: [user.id], tasks: [user.id] }); const [draft, setDraft] = useState<string[]>([user.id]); const [repOpen, setRepOpen] = useState<string | null>(null); const [allLate, setAllLate] = useState(false)
  const [goalMode, setGoalMode] = useState<'money' | 'items'>('money')
  // התאמה אישית: אילו פאנלים מוצגים ואילו מכווצים (נשמר בדפדפן)
  const panelIds: [string, string][] = [['leadsIn', tx('לידים שנכנסו (גרף)')], ['meetings', tx('פגישות')], ['tasks', tx('משימות')], ['stats', tx('סטטיסטיקה מהירה')], ['calls', tx('שיחות')], ['incoming', tx('לידים נכנסים')], ['leadsChart', tx('דוח לידים')], ['media', tx('דו"ח מדיה')], ['goals', tx('מכירות לפי יעדים')]]
  const load = (k: string): string[] => { try { return JSON.parse(localStorage.getItem(k) ?? '[]') } catch { return [] } }
  const [hidden, setHidden] = useState<string[]>(() => load('agenda.hidden'))
  const [folded, setFolded] = useState<string[]>(() => load('agenda.folded'))
  const [custom, setCustom] = useState(false)
  const persist = (k: string, v: string[]) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* אין אחסון בדפדפן */ } }
  const toggle = (list: string[], set: (v: string[]) => void, key: string, id: string) => { const v = list.includes(id) ? list.filter((x) => x !== id) : [...list, id]; set(v); persist(key, v) }
  const rq = (who: 'meetings' | 'tasks', kind: 'meeting' | 'task') => {
    const r = repsBy[who]; const own = { ownerIds: r.length ? r : undefined }; const k = r.join(',')
    return [
      { queryKey: ['activities', 'today', who, k, from], queryFn: () => api.listActivities({ ...own, kinds: [kind], from, to, status: 'all' as const }) },
      { queryKey: ['activities', 'overdue', 'agenda', who, k, from], queryFn: () => api.listActivities({ ...own, kinds: [kind], overdueBefore: from, status: 'open' as const }) },
    ] as const
  }
  const todayM = useQuery(rq('meetings', 'meeting')[0]), overdueM = useQuery(rq('meetings', 'meeting')[1])
  const todayT = useQuery(rq('tasks', 'task')[0]), overdueT = useQuery(rq('tasks', 'task')[1])
  // פגישות בשבוע הקרוב, כמו ב-Bmby
  const nextTo = endOfDay(addDays(now, 7)).toISOString()
  const upcoming = useQuery({ queryKey: ['activities', 'upcoming', repsBy.meetings.join(','), to], queryFn: () => api.listActivities({ ownerIds: repsBy.meetings.length ? repsBy.meetings : undefined, kinds: ['meeting'], from: to, to: nextTo, status: 'all' }) })
  const week = addDays(startOfDay(now), -6).toISOString()
  const incoming = useQuery({ queryKey: ['leads', 'incoming', scope, user.id, week, project], queryFn: () => api.listLeads({ page: 0, pageSize: 12, from: week, repIds: scope === 'mine' ? [user.id] : undefined }) })
  const calls = useQuery({ queryKey: ['activities', 'calls', user.id, week], queryFn: () => api.listActivities({ ownerIds: isManager ? undefined : [user.id], kinds: ['call'], from: week, to, status: 'all' }) })
  const sf = new Date(sFrom + 'T00:00:00').toISOString(), st = new Date(sTo + 'T23:59:59').toISOString()
  const sum = useQuery({ queryKey: ['summary', sf, st, 'agenda'], queryFn: () => api.summary(sf, st) })
  const active = useQuery({ queryKey: ['contacts', 'activeCount'], queryFn: () => api.listContacts({ page: 0, pageSize: 1, activeOnly: true }) })
  const opps = useQuery({ queryKey: ['opportunities', ''], queryFn: () => api.listOpportunities({}) })
  const byDay = useQuery({ queryKey: ['leads', 'report', 'day', sf, st], queryFn: () => api.report('day', sf, st) })
  const byMedia = useQuery({ queryKey: ['leads', 'report', 'media', sf, st], queryFn: () => api.report('media', sf, st) })
  const goals = useQuery({ queryKey: ['goals'], queryFn: () => api.listRows<Goal>('goals') })
  const done = useMutation({
    mutationFn: (a: Activity) => api.updateActivity(a.id, { status: a.status === 'done' ? 'open' : 'done' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  })

  const meetings = todayM.data ?? [], tasks = todayT.data ?? []
  const lateTasks = overdueT.data ?? [], lateMeetings = overdueM.data ?? []
  const nextDays = [...(upcoming.data ?? []).reduce((m, a) => { const k = (a.start_at ?? '').slice(0, 10); return m.set(k, [...(m.get(k) ?? []), a]) }, new Map<string, Activity[]>())]
  const mm = repsBy.meetings.length !== 1, mt = repsBy.tasks.length !== 1
  const counts = (list: Activity[], lateN: number) => tx('מתוכנן להיום: {0} | בוצע: {1} | לא בוצע: {2}', list.length, list.filter((a) => a.status === 'done').length, list.filter((a) => a.status === 'open').length + lateN)

  const item = (a: Activity, isLate = false, multi = false) => (
    <li key={a.id} className={`flex gap-3 px-3 py-2.5 ${a.status === 'done' ? 'opacity-55' : ''}`}>
      <input type="checkbox" className="mt-1" aria-label={tx('בוצע')} checked={a.status === 'done'} onChange={() => done.mutate(a)} />
      <div className={`num w-[4.2rem] shrink-0 pg-start text-[0.9rem] leading-5 ${isLate ? 'font-semibold text-alert' : 'font-semibold text-brand'}`}>
        {isLate ? fmtDate(a.start_at) : <>{fmtTime(a.start_at)}<br />{fmtTime(a.end_at)}</>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <button className={`text-start text-sm font-semibold text-ink hover:text-brand ${a.status === 'done' ? 'line-through' : ''}`} onClick={() => openActivity({ activity: a })}>{txData(a.subject) || kindLabel[a.kind]}</button>
          {a.contact_id && <ContactLink id={a.contact_id} onOpen={openContact} className="text-sm text-slate-500">{a.contact_name}</ContactLink>}
          {(multi || a.participants.length > 0) && <span className="rounded bg-[#eef1f7] px-1.5 text-[11px] text-slate-600" title={tx('נציג ומשתתפים')}>{[a.owner_id, ...a.participants].map((u) => userName(u)).filter(Boolean).join(', ')}</span>}
        </div>
        {(a.body || a.location) && <p className="mt-0.5 truncate text-sm text-slate-600">{[a.body, a.location].filter(Boolean).join(' · ')}</p>}
        {a.contact_phone && <a href={`tel:${a.contact_phone}`} className="num mt-1 inline-flex items-center gap-1.5 text-[0.9rem] text-muted hover:text-brand"><Phone size={12} />{a.contact_phone}</a>}
      </div>
      {a.contact_id
        ? <ContactLink id={a.contact_id} onOpen={openContact} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#dfe4e8] !text-muted hover:bg-brand hover:!text-white"><UserRound size={16} aria-label={tx('פתיחת הכרטיס של {0}', a.contact_name ?? tx('המתעניין'))} /></ContactLink>
        : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#eef0f3] text-[#c3cad1]"><UserRound size={16} /></span>}
    </li>
  )
  // פאנל בסגנון Bmby: כותרת, שורת סיכום, וסרגל כלים (רענון, הדפסה, כיווץ) בצד
  const tool = (label: string, node: ReactNode, fn: () => void) => <button onClick={fn} aria-label={label} title={label} className="rounded p-1 text-[#9aa5ae] hover:bg-slate-100 hover:text-ink">{node}</button>
  const panel = (id: string, title: string, sub: string, action: ReactNode, body: ReactNode, keys: string[] = ['activities']) => hidden.includes(id) ? null : (
    <section className="card min-w-0 overflow-hidden" data-panel={id}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2">
        <h2 className="text-[1.12rem] font-normal text-ink">{title}</h2><span className="text-[0.9rem] text-muted">{sub}</span>
        <div className="ms-auto flex min-w-0 max-w-full items-center gap-2">{action}
          <span className="flex items-center print:hidden">
            {tool(tx('רענון'), <RefreshCw size={14} />, () => { for (const k of keys) void qc.invalidateQueries({ queryKey: [k] }) })}
            {tool(tx('הדפסה'), <Printer size={14} />, () => window.print())}
            {tool(folded.includes(id) ? tx('הרחבה') : tx('כיווץ'), folded.includes(id) ? <ChevronDown size={15} /> : <ChevronUp size={15} />, () => toggle(folded, setFolded, 'agenda.folded', id))}
          </span>
        </div>
      </header>
      {!folded.includes(id) && body}
    </section>
  )
  const group = (label: string, tone = '') => <div className={`border-b border-line bg-[#f5f6f8] px-3 py-1 text-[0.9rem] font-semibold ${tone || 'text-muted'}`}>{label}</div>
  const radios = <T extends string>(name: string, value: T, set: (v: T) => void, opts: [T, string][]) => (
    <span role="radiogroup" aria-label={name} className="flex items-center gap-3 text-[0.9rem]">{opts.map(([k, l]) => <label key={k} className="flex cursor-pointer items-center gap-1"><input type="radio" name={name} checked={value === k} onChange={() => set(k)} />{l}</label>)}</span>
  )
  const stages = lookups.stages.filter((s) => s.is_active)
  const projRows = lookups.projects.map((p) => ({ p, list: (opps.data ?? []).filter((o) => o.project_id === p.id) })).filter((r) => r.list.length)
  const callRows = (calls.data ?? []).filter((a) => callTab === 'none' ? a.subject === SUBJ_NO_ANSWER : callTab === 'in' ? a.subject === SUBJ_INCOMING : callTab === 'callme' ? a.subject === 'Call Me' : a.subject !== SUBJ_INCOMING && a.subject !== SUBJ_NO_ANSWER && a.subject !== 'Call Me').slice(0, 8)
  const s = sum.data
  const dayLabels: string[] = []; const dayTotal: number[] = []; const dayUnique: number[] = []; const dayReturning: number[] = []
  const dmap = new Map((byDay.data ?? []).map((r) => [r.key, r]))
  for (let d = new Date(sFrom + 'T12:00:00'); d <= new Date(sTo + 'T12:00:00') && dayLabels.length < 92; d.setDate(d.getDate() + 1)) {
    const r = dmap.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)
    dayLabels.push(`${d.getDate()}.${d.getMonth() + 1}`); dayTotal.push(r?.leads ?? 0); dayUnique.push(r ? r.leads - r.returning_leads : 0); dayReturning.push(r?.returning_leads ?? 0)
  }
  const pal = ['#8cc63f', '#29abe2', '#ed1e79', '#f5a623', '#a763c9', '#1b75bc', '#ed1e79', '#5f9a17']
  const mediaRows = byMedia.data ?? []
  const mTot = mediaRows.reduce((t, r) => ({ leads: t.leads + r.leads, ret: t.ret + r.returning_leads }), { leads: 0, ret: 0 })
  const month = sTo.slice(0, 7)
  const gMoney = (goals.data ?? []).find((g) => g.month.slice(0, 7) === month && !g.user_id && g.metric === 'won_value')
  const gItems = (goals.data ?? []).find((g) => g.month.slice(0, 7) === month && !g.user_id && g.metric === 'won')
  const goal = goalMode === 'money' ? gMoney : gItems; const actual = goalMode === 'money' ? s?.won_value ?? 0 : s?.won ?? 0
  const repFilter = (where: 'meetings' | 'tasks') => isManager ? (
    <div className="relative">
      <button title={tx('בחירת נציגי מכירות')} onClick={() => { setDraft(repsBy[where]); setRepOpen(repOpen === where ? null : where) }} className="max-w-56 truncate rounded-lg border border-line bg-white px-2.5 py-1 text-xs text-slate-600 hover:border-brand">{repsBy[where].length === 0 ? tx('כל הנציגים') : repsBy[where].map((r) => userName(r)).join(', ')} ▾</button>
      {repOpen === where && (
        <div className="anim-pop absolute end-0 top-full z-20 mt-1 w-64 rounded border border-line bg-white p-2 text-[13px] shadow-pop">
          <div className="mb-2 flex items-center gap-3 border-b border-line pb-2">
            <label className="flex items-center gap-1.5 font-medium"><input type="checkbox" checked={draft.length === 0} onChange={() => setDraft([])} />{tx('הכל')}</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.length === 1 && draft[0] === user.id} onChange={() => setDraft([user.id])} />{tx('ברירת מחדל')}</label>
            <button className="ms-auto rounded-md bg-brand px-3 py-1 text-xs font-medium text-white" onClick={() => { setRepsBy({ ...repsBy, [where]: draft }); setRepOpen(null) }}>{tx('אישור')}</button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {lookups.users.filter((u) => u.is_active).map((u) => <label key={u.id} className="flex items-center gap-1.5 truncate"><input type="checkbox" checked={draft.includes(u.id)} onChange={() => setDraft(draft.includes(u.id) ? draft.filter((x) => x !== u.id) : [...draft, u.id])} />{u.full_name}</label>)}
          </div>
        </div>
      )}
    </div>
  ) : null

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-2"><h1 className="page-title">{tx('סדר יום')}</h1>
          <div className="relative">
            <button onClick={() => setCustom(!custom)} aria-label={tx('התאמה אישית של סדר היום')} title={tx('התאמה אישית')} aria-haspopup="menu" className="rounded p-1 text-muted hover:bg-white hover:text-brand"><Settings2 size={19} /></button>
            {custom && (
              <div role="menu" onMouseLeave={() => setCustom(false)} className="anim-pop absolute start-0 top-full z-20 mt-1 w-56 rounded-[3px] border border-line bg-white p-2 text-sm shadow-pop">
                <div className="mb-1 px-1 text-xs text-slate-500">{tx('פאנלים בסדר היום')}</div>
                {panelIds.map(([id, l]) => <label key={id} className="flex items-center gap-2 rounded px-1 py-1 hover:bg-[#e9f6fc]"><input type="checkbox" checked={!hidden.includes(id)} onChange={() => toggle(hidden, setHidden, 'agenda.hidden', id)} />{l}</label>)}
              </div>
            )}
          </div>
          <span className="text-[0.95rem] text-muted">{fmtDay(now)}</span></div>
        <div className="flex gap-2"><Btn onClick={() => openActivity({ kind: 'task' })}>{tx('משימה')}</Btn><Btn variant="primary" onClick={() => openActivity({ kind: 'meeting' })}>{tx('פגישה')}</Btn></div>
      </div>

      {!hidden.includes('leadsIn') && <LeadsOverview />}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {panel('meetings', tx('פגישות'), counts(meetings, lateMeetings.length), repFilter('meetings'), todayM.isLoading ? <Spinner /> : <>
            {group(tx('פגישות להיום'))}
            {meetings.length ? <ul className="divide-y divide-line">{meetings.map((a) => item(a, false, mm))}</ul> : <Empty title={tx('אין פגישות להיום')} action={<Btn size="sm" onClick={() => openActivity({ kind: 'meeting' })}>{tx('הוספת פגישה')}</Btn>} />}
            {lateMeetings.length > 0 && <>{group(tx('פגישות שלא עודכנו'), 'text-alert')}<ul className="divide-y divide-line">{lateMeetings.slice(0, 30).map((a) => item(a, true, mm))}</ul></>}
            {nextDays.map(([d, list]) => <Fragment key={d}>{group(tx('פגישות יום {0}׳ {1}', (isEn ? new Intl.DateTimeFormat(LOCALE, { weekday: 'short' }).format(new Date(d + 'T12:00')) : 'אבגדהוש'[new Date(d + 'T12:00').getDay()]), fmtDate(d + 'T12:00')))}<ul className="divide-y divide-line">{list.map((a) => item(a, false, mm))}</ul></Fragment>)}
          </>)}

          {panel('stats', tx('סטטיסטיקה מהירה'), '', <span className="flex flex-wrap items-center gap-1 text-xs"><input type="date" aria-label={tx('מתאריך')} className="field !w-auto !px-2 !py-1 text-xs" value={sFrom} max={sTo} onChange={(e) => setSFrom(e.target.value)} /><input type="date" aria-label={tx('עד תאריך')} className="field !w-auto !px-2 !py-1 text-xs" value={sTo} min={sFrom} onChange={(e) => setSTo(e.target.value)} /></span>, <>
            <div className="grid grid-cols-5 divide-x divide-x-reverse divide-line border-b border-line text-center">
              {([[tx('לידים'), s?.leads], [tx('בתהליך'), s?.opps_open], [tx('עסקאות'), s?.won], [tx('לא מטופלים'), s?.unhandled], [tx('פעילים'), active.data?.total]] as [string, number | undefined][]).map(([l, v]) => (
                <div key={l} className="px-1 py-3"><div className="text-xs text-slate-500">{l}</div><div className={`mt-1 text-xl font-bold ${l === tx('לא מטופלים') && v ? 'text-alert' : 'text-ink'}`}>{v?.toLocaleString() ?? '…'}</div></div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="tbl tbl-bar !min-w-0">
                <thead><tr><th>{tx('מוצרים')}</th>{stages.map((x) => <th key={x.id}>{x.name}</th>)}</tr></thead>
                <tbody>
                  {projRows.map(({ p, list }) => <tr key={p.id}><td className="font-medium !text-ink">{p.name}</td>{stages.map((x) => <td key={x.id}>{list.filter((o) => o.stage_id === x.id).length}</td>)}</tr>)}
                  {projRows.length === 0 && <tr><td colSpan={stages.length + 1} className="!py-6 text-center !text-slate-500">{tx('אין הזדמנויות מכירה עדיין')}</td></tr>}
                  {projRows.length > 0 && <tr className="total"><td>{tx('סה"כ בכל הפרויקטים')}</td>{stages.map((x) => <td key={x.id}>{(opps.data ?? []).filter((o) => o.stage_id === x.id).length}</td>)}</tr>}
                </tbody>
              </table>
            </div>
          </>, ['summary', 'contacts', 'opportunities'])}

          {panel('calls', tx('שיחות'), tx('7 ימים אחרונים'), <div className="seg">{([['none', tx('לא טופל')], ['in', tx('שיחות נכנסות')], ['out', tx('יוצאות')], ['callme', 'Call Me']] as [typeof callTab, string][]).map(([k, l]) => <button key={k} data-on={callTab === k} onClick={() => setCallTab(k)}>{l}</button>)}</div>,
            callRows.length ? (
              <table className="tbl tbl-bar !min-w-0"><thead><tr><th>{tx('תאריך')}</th><th>{tx('שעה')}</th><th>{tx('מאת (מתעניין)')}</th><th>{tx('אל (נציג)')}</th></tr></thead>
                <tbody>{callRows.map((a) => <tr key={a.id} className="cursor-pointer" onClick={() => a.contact_id && openContact(a.contact_id)}><td>{fmtDate(a.start_at ?? a.created_at)}</td><td>{fmtTime(a.start_at ?? a.created_at)}</td><td className="font-medium !text-ink">{a.contact_name}</td><td>{userName(a.owner_id)}</td></tr>)}</tbody></table>
            ) : <p className="px-4 py-6 text-center text-sm text-slate-500">{callTab === 'none' ? tx('אין שיחות שלא נענו. "אין מענה" נרשם מכרטיס המתעניין.') : tx('אין שיחות להצגה. יומן שיחות מלא יגיע עם חיבור המרכזיה.')}</p>)}

          {panel('incoming', tx('לידים נכנסים'), tx('7 ימים אחרונים'), <div className="flex items-center gap-3">{radios(tx('לידים'), scope, setScope, [['mine', tx('שלי')], ['all', tx('הכל')]])}<Link to="/leads" className="text-xs text-brand hover:underline">{tx('לכל הלידים')}</Link></div>,
            incoming.isLoading ? <Spinner /> : incoming.data?.rows.length ? (
              <div className="overflow-x-auto"><table className="tbl tbl-bar !min-w-0"><thead><tr><th>{tx('תאריך')}</th><th>{tx('שם')}</th><th>{tx('מקור הגעה')}</th><th>{tx('נציג')}</th><th>{tx('טופל')}</th></tr></thead>
                <tbody>{incoming.data.rows.map((l) => (
                  <tr key={l.id} className="cursor-pointer" onClick={() => openContact(l.contact_id)}>
                    <td>{fmtDate(l.created_at)}</td><td className="font-medium !text-ink">{l.contact_name}</td><td>{lookups.media.find((m) => m.id === l.media_id)?.name}</td><td>{userName(l.rep_id)}</td>
                    <td><Badge color={l.status === 'new' ? '#ed1e79' : l.status === 'handled' ? '#8cc63f' : '#94a3b8'}>{leadStatusLabel[l.status]}</Badge></td>
                  </tr>
                ))}</tbody></table></div>
            ) : <Empty title={tx('לא נכנסו לידים ב-7 הימים האחרונים')} />, ['leads'])}
        </div>

        {panel('tasks', tx('משימות'), counts(tasks, lateTasks.length), repFilter('tasks') ?? <span className="text-xs text-slate-500">{userName(user.id)}</span>, todayT.isLoading || overdueT.isLoading ? <Spinner /> : <>
          {group(tx('משימות להיום'))}
          {tasks.length ? <ul className="divide-y divide-line">{tasks.map((a) => item(a, false, mt))}</ul> : <Empty title={tx('אין משימות להיום')} action={<Btn size="sm" onClick={() => openActivity({ kind: 'task' })}>{tx('הוספת משימה')}</Btn>} />}
          {lateTasks.length > 0 && <>{group(tx('משימות שלא עודכנו ({0})', lateTasks.length), 'text-alert')}<ul className="divide-y divide-line">{lateTasks.slice(0, allLate ? 500 : 30).map((a) => item(a, true, mt))}</ul>
            {lateTasks.length > 30 && <button className="w-full border-t border-line py-2 text-xs text-brand hover:bg-[#f4f6fb]" onClick={() => setAllLate(!allLate)}>{allLate ? tx('הצגת 30 הראשונות') : tx('הצגת כל {0} המשימות', lateTasks.length)}</button>}</>}
        </>)}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {panel('leadsChart', tx('דוח לידים'), `${fmtDate(sf)} – ${fmtDate(st)}`, null, <div className="p-4">{byDay.isLoading ? <Spinner /> : <Lines labels={dayLabels} series={[{ name: tx('סה"כ לידים'), color: '#8cc63f', values: dayTotal }, { name: tx('לידים חדשים'), color: '#29abe2', values: dayUnique }, { name: tx('לידים חוזרים'), color: '#f5a623', values: dayReturning, tooltipOnly: true }]} />}</div>, ['leads'])}
        {panel('media', tx('דו"ח מדיה'), `${fmtDate(sf)} – ${fmtDate(st)}`, null, byMedia.isLoading ? <Spinner /> : mediaRows.length === 0 ? <Empty title={tx('אין לידים בתקופה')} /> : (
          <div className="flex flex-col items-center gap-4 p-4 md:flex-row md:items-start">
            <div className="shrink-0 text-center">
              <Donut size={150} showPct label={String(mTot.leads)} sub={tx('לידים')} parts={mediaRows.map((r, i) => ({ name: r.key, value: r.leads, color: pal[i % pal.length] }))} />
              <div className="mt-1 flex max-w-44 flex-wrap justify-center gap-x-2 gap-y-0.5 text-[10px] italic text-slate-600">{mediaRows.map((r, i) => <span key={r.key} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: pal[i % pal.length] }} />{r.key}</span>)}</div>
            </div>
            <div className="min-w-0 flex-1 overflow-x-auto">
              <table className="tbl tbl-bar !min-w-0 [&_td]:!py-1.5"><thead><tr><th>{tx('מדיה')}</th><th>{tx('לידים חדשים')}</th><th>{tx('לידים חוזרים')}</th><th>{tx('סה"כ לידים')}</th></tr></thead>
                <tbody>
                  {mediaRows.map((r) => <tr key={r.key}><td>{r.key}</td><td>{r.leads - r.returning_leads}</td><td>{r.returning_leads}</td><td>{r.leads}</td></tr>)}
                  <tr className="total"><td>{tx('סה"כ')}</td><td>{mTot.leads - mTot.ret}</td><td>{mTot.ret}</td><td>{mTot.leads}</td></tr>
                </tbody></table>
            </div>
          </div>
        ), ['leads'])}
        {panel('goals', tx('מכירות לפי יעדים'), `${month.slice(5)}/${month.slice(0, 4)}`, radios(tx('יעד'), goalMode, setGoalMode, [['money', tx('כסף (€)')], ['items', tx('פריטים')]]), (
          <div className="p-4">
            {goal ? <>
              <div className="mb-1.5 flex items-baseline justify-between text-sm"><span className="text-slate-600">{tx('כמות בפועל')}</span><span className="text-xl font-semibold text-ink">{goalMode === 'money' ? eur(actual) || '€0' : actual} <span className="text-sm font-normal text-slate-400">/ {goalMode === 'money' ? eur(Number(goal.target)) : goal.target}</span></span></div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-ok transition-all" style={{ width: `${Math.min(100, (actual / (Number(goal.target) || 1)) * 100)}%` }} /></div>
              <p className="mt-1.5 text-xs text-slate-500">{Math.round((actual / (Number(goal.target) || 1)) * 100)}{tx('% מהיעד, לפי עסקאות שנסגרו בתקופת הסטטיסטיקה.')}</p>
            </> : <p className="text-sm text-slate-500">{tx('לא הוגדר יעד')} {goalMode === 'money' ? tx('כספי') : tx('בפריטים')} {tx('לחודש הזה.')} <Link to="/settings" className="text-brand hover:underline">{tx('הגדרת יעדים')}</Link></p>}
          </div>
        ), ['goals', 'summary'])}
      </div>
    </div>
  )
}

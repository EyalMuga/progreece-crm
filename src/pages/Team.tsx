import { tx, txData } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Phone } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity, User } from '../lib/types'
import { endOfDay, fmtDateTime, kindLabel, roleLabel, startOfDay, timeAgo } from '../lib/util'
import { Badge, Btn, Empty, ErrorNote, Spinner } from '../components/ui'
import { Avatar, eur } from '../components/charts'

type Tab = 'tasks' | 'meetings' | 'leads' | 'opps'
const prio: Record<Activity['priority'], [string, string]> = { high: [tx('גבוהה'), '#ed1e79'], normal: [tx('רגילה'), '#64748b'], low: [tx('נמוכה'), '#94a3b8'] }

/** אנשי מכירות: לכל נציג המשימות, הפגישות, הלידים וההזדמנויות שלו, עם אפשרות להקצות ולהעביר */
export default function Team() {
  const { lookups, user, isManager, openContact, openActivity, openOpportunity, userName } = useApp()
  const qc = useQueryClient()
  const people = lookups.users.filter((u) => u.is_active && (isManager || u.id === user.id))
  const [sel, setSel] = useState(people.find((u) => u.id === user.id)?.id ?? people[0]?.id ?? '')
  const [tab, setTab] = useState<Tab>('tasks')
  const [showDone, setShowDone] = useState(false)
  const now = new Date(); const today0 = startOfDay(now).toISOString(), today1 = endOfDay(now).toISOString()
  const acts = useQuery({ queryKey: ['activities', 'team', showDone], queryFn: () => api.listActivities({ kinds: ['task', 'meeting'], status: showDone ? 'all' : 'open', from: showDone ? new Date(Date.now() - 30 * 864e5).toISOString() : '2000-01-01T00:00:00Z', to: new Date(Date.now() + 365 * 864e5).toISOString() }) })
  const leads = useQuery({ queryKey: ['leads', 'team'], queryFn: () => api.listLeads({ page: 0, pageSize: 500, status: 'new' }) })
  const opps = useQuery({ queryKey: ['opportunities', 'team'], queryFn: () => api.listOpportunities({ status: 'open' }) })
  const owned = useQueries({ queries: people.map((u) => ({ queryKey: ['contacts', 'ownedCount', u.id], queryFn: () => api.listContacts({ page: 0, pageSize: 1, ownerId: u.id, activeOnly: true }) })) })
  const refresh = () => { for (const k of ['activities', 'leads', 'opportunities', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const upd = useMutation({ mutationFn: ({ id, patch }: { id: string; patch: Partial<Activity> }) => api.updateActivity(id, patch), onSuccess: refresh })
  const moveLead = useMutation({ mutationFn: ({ id, rep }: { id: string; rep: string }) => api.updateLead(id, { rep_id: rep }), onSuccess: refresh })

  const stats = (u: User) => {
    const mine = (acts.data ?? []).filter((a) => a.owner_id === u.id && a.status === 'open')
    const t = mine.filter((a) => a.kind === 'task'), m = mine.filter((a) => a.kind === 'meeting')
    const o = (opps.data ?? []).filter((x) => x.owner_id === u.id)
    return {
      tasks: t.length, late: mine.filter((a) => a.start_at && a.start_at < today0).length,
      todayTasks: t.filter((a) => a.start_at && a.start_at >= today0 && a.start_at <= today1).length,
      meetingsToday: m.filter((a) => a.start_at && a.start_at >= today0 && a.start_at <= today1).length, meetings: m.length,
      leads: (leads.data?.rows ?? []).filter((l) => l.rep_id === u.id).length, opps: o.length, oppsValue: o.reduce((s, x) => s + (x.price ?? 0) - (x.discount ?? 0), 0),
      contacts: owned[people.indexOf(u)]?.data?.total,
    }
  }
  const cur = people.find((u) => u.id === sel)
  const mineAll = (acts.data ?? []).filter((a) => a.owner_id === sel)
  const rows = mineAll.filter((a) => a.kind === (tab === 'meetings' ? 'meeting' : 'task')).sort((a, b) => ((a.start_at ?? '') < (b.start_at ?? '') ? -1 : 1))
  const myLeads = (leads.data?.rows ?? []).filter((l) => l.rep_id === sel)
  const myOpps = (opps.data ?? []).filter((o) => o.owner_id === sel)
  const unassigned = (leads.data?.rows ?? []).filter((l) => !l.rep_id)
  const repSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <select aria-label={label} className="rounded-md border border-line bg-white px-1.5 py-1 text-xs text-slate-600" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} disabled={!isManager}>
      {!value && <option value="">{tx('לא משויך')}</option>}{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
    </select>
  )

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="page-title">{tx('אנשי מכירות')}</h1><p className="mt-0.5 text-sm text-slate-600">{tx('מי מטפל במה: משימות, פגישות, לידים והזדמנויות לכל נציג.')}</p></div>
        {cur && <Btn variant="primary" onClick={() => openActivity({ kind: 'task', ownerId: cur.id })}>{tx('משימה חדשה ל{0}', cur.full_name)}</Btn>}
      </div>
      {(acts.error ?? leads.error ?? opps.error) != null && <ErrorNote error={acts.error ?? leads.error ?? opps.error} />}

      {isManager && unassigned.length > 0 && (
        <div className="card flex flex-wrap items-center gap-3 border-alert/40 bg-[#fde6f0] px-4 py-2.5 text-sm text-[#a3124f]">
          <b>{unassigned.length} {tx('לידים בלי איש מכירות.')}</b>
          <span>{tx('משייכים מטבלת הלידים, או מפעילים סבב נציגים בהגדרות ← חברה.')}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {people.map((u) => {
          const s = stats(u)
          return (
            <button key={u.id} onClick={() => setSel(u.id)} className={`card p-4 text-start transition-shadow hover:shadow-pop ${sel === u.id ? '!border-brand ring-2 ring-brand/25' : ''}`}>
              <div className="flex items-center gap-3">
                <Avatar name={u.full_name} color={u.color} size={42} />
                <div className="min-w-0"><div className="truncate text-[1.12rem] font-normal text-[#2f3a43]">{u.full_name}</div><div className="text-xs text-slate-500">{roleLabel[u.role]}{u.team ? ` · ${u.team}` : ''}</div></div>
                {s.late > 0 && <span className="ms-auto rounded-full bg-alert px-2 py-0.5 text-[11px] font-bold text-white">{s.late} {tx('באיחור')}</span>}
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-x-2 gap-y-2 text-center">
                {([[tx('לידים לטיפול'), s.leads, s.leads ? 'text-alert' : ''], [tx('משימות פתוחות'), s.tasks, ''], [tx('משימות להיום'), s.todayTasks, ''], [tx('פגישות היום'), s.meetingsToday, ''], [tx('הזדמנויות'), s.opps, ''], [tx('מתעניינים'), s.contacts ?? '…', '']] as [string, number | string, string][]).map(([l, v, c]) => (
                  <div key={l} className="rounded-lg bg-sand px-1 py-1.5"><dd className={`text-lg font-bold leading-tight text-ink ${c}`}>{v}</dd><dt className="text-[10.5px] leading-tight text-slate-500">{l}</dt></div>
                ))}
              </dl>
              <div className="mt-2 text-xs text-slate-500">{tx('הזדמנויות פתוחות בשווי')} <b className="text-ink">{eur(s.oppsValue) || '€0'}</b></div>
            </button>
          )
        })}
      </div>

      {cur && (
        <section className="card overflow-hidden">
          <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
            <h2 className="text-[1.12rem] font-normal text-[#2f3a43]">{cur.full_name}</h2>
            <div className="seg">
              {([['tasks', tx('משימות ({0})', mineAll.filter((a) => a.kind === 'task' && a.status === 'open').length)], ['meetings', tx('פגישות ({0})', mineAll.filter((a) => a.kind === 'meeting' && a.status === 'open').length)], ['leads', tx('לידים לטיפול ({0})', myLeads.length)], ['opps', tx('הזדמנויות ({0})', myOpps.length)]] as [Tab, string][]).map(([k, l]) => <button key={k} data-on={tab === k} onClick={() => setTab(k)}>{l}</button>)}
            </div>
            {(tab === 'tasks' || tab === 'meetings') && <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />{tx('כולל בוצעו (30 יום)')}</label>}
            <div className="ms-auto flex gap-2">
              <Btn size="sm" onClick={() => openActivity({ kind: 'task', ownerId: cur.id })}>{tx('משימה')}</Btn>
              <Btn size="sm" onClick={() => openActivity({ kind: 'meeting', ownerId: cur.id })}>{tx('פגישה')}</Btn>
            </div>
          </header>
          {acts.isLoading || leads.isLoading ? <Spinner /> : (tab === 'tasks' || tab === 'meetings') ? (rows.length === 0 ? <Empty title={tab === 'tasks' ? tx('אין משימות פתוחות') : tx('אין פגישות פתוחות')} action={<Btn size="sm" onClick={() => openActivity({ kind: tab === 'tasks' ? 'task' : 'meeting', ownerId: cur.id })}>{tx('הוספה')}</Btn>} /> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th className="w-8" /><th>{tx('מועד')}</th><th>{tx('נושא')}</th><th>{tx('מתעניין')}</th><th>{tx('טלפון')}</th>{tab === 'meetings' && <th>{tx('מיקום')}</th>}<th>{tx('פירוט')}</th><th>{tx('עדיפות')}</th><th>{tx('מצב')}</th><th>{tx('נוצרה')}</th><th>{tx('איש מכירות')}</th></tr></thead>
              <tbody>{rows.map((a) => {
                const late = a.status === 'open' && !!a.start_at && a.start_at < today0
                return (
                  <tr key={a.id} className={a.status === 'done' ? 'opacity-55' : ''}>
                    <td><input type="checkbox" aria-label={tx('בוצע')} checked={a.status === 'done'} onChange={() => upd.mutate({ id: a.id, patch: { status: a.status === 'done' ? 'open' : 'done' } })} /></td>
                    <td className={late ? '!font-semibold !text-alert' : ''}><span className="num">{fmtDateTime(a.start_at)}</span>{late && <span className="ms-1.5 text-[11px]">{tx('באיחור')}</span>}</td>
                    <td><button className="font-semibold text-ink hover:text-brand" onClick={() => openActivity({ activity: a })}>{txData(a.subject) || kindLabel[a.kind]}</button>{a.custom?.auto ? <span className="ms-1.5 rounded bg-brand-soft px-1.5 text-[11px] text-[#1787b8]">{tx('אוטומטית')}</span> : null}</td>
                    <td>{a.contact_id ? <button className="hover:text-brand hover:underline" onClick={() => openContact(a.contact_id!)}>{a.contact_name}</button> : ''}</td>
                    <td>{a.contact_phone && <a href={`tel:${a.contact_phone}`} className="num inline-flex items-center gap-1 text-slate-600 hover:text-brand"><Phone size={12} />{a.contact_phone}</a>}</td>
                    {tab === 'meetings' && <td>{a.location}</td>}
                    <td><span className="block max-w-64 truncate" title={a.body ?? ''}>{a.body}</span></td>
                    <td><Badge color={prio[a.priority][1]}>{prio[a.priority][0]}</Badge></td>
                    <td>{a.status === 'done' ? tx('בוצע') : a.status === 'cancelled' ? tx('בוטל') : tx('פתוח')}</td>
                    <td className="!text-slate-500">{timeAgo(a.created_at)}</td>
                    <td>{repSelect(a.owner_id ?? '', (v) => upd.mutate({ id: a.id, patch: { owner_id: v } }), tx('העברה לנציג אחר'))}</td>
                  </tr>
                )
              })}</tbody></table></div>
          )) : tab === 'leads' ? (myLeads.length === 0 ? <Empty title={tx('אין לידים שמחכים לטיפול')} /> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('נכנס')}</th><th>{tx('שם')}</th><th>{tx('טלפון')}</th><th>{tx('מקור הגעה')}</th><th>{tx('מוצר')}</th><th>{tx('תוכן')}</th><th>{tx('ממתין')}</th><th>{tx('איש מכירות')}</th></tr></thead>
              <tbody>{myLeads.map((l) => (
                <tr key={l.id}>
                  <td><span className="num">{fmtDateTime(l.created_at)}</span></td>
                  <td><button className="font-semibold text-ink hover:text-brand" onClick={() => openContact(l.contact_id)}>{l.contact_name}</button></td>
                  <td>{l.contact_phone && <a href={`tel:${l.contact_phone}`} className="num hover:text-brand">{l.contact_phone}</a>}</td>
                  <td>{lookups.media.find((m) => m.id === l.media_id)?.name}</td><td>{lookups.projects.find((p) => p.id === l.project_id)?.name}</td>
                  <td><span className="block max-w-64 truncate" title={l.content ?? ''}>{l.content}</span></td>
                  <td className="!font-semibold !text-alert">{timeAgo(l.created_at).replace(tx('לפני '), '')}</td>
                  <td>{repSelect(l.rep_id ?? '', (v) => moveLead.mutate({ id: l.id, rep: v }), tx('העברת הליד לנציג אחר'))}</td>
                </tr>
              ))}</tbody></table></div>
          )) : (myOpps.length === 0 ? <Empty title={tx('אין הזדמנויות פתוחות')} /> : (
            <div className="overflow-x-auto"><table className="tbl">
              <thead><tr><th>{tx('מתעניין')}</th><th>{tx('פרויקט')}</th><th>{tx('יחידה')}</th><th>{tx('תחנה')}</th><th>{tx('מחיר סופי')}</th><th>{tx('צפי סגירה')}</th><th>{tx('עודכנה')}</th></tr></thead>
              <tbody>{myOpps.map((o) => {
                const st = lookups.stages.find((x) => x.id === o.stage_id)
                return (
                  <tr key={o.id} className="cursor-pointer" onClick={() => openOpportunity({ opp: o })}>
                    <td className="font-semibold !text-ink">{o.contact_name}</td><td>{o.project_name}</td><td>{o.unit_number}</td><td>{st && <Badge color={st.color}>{st.name}</Badge>}</td>
                    <td className="font-semibold !text-ink">{eur((o.price ?? 0) - (o.discount ?? 0))}</td><td>{o.expected_close}</td><td className="!text-slate-500">{timeAgo(o.updated_at)}</td>
                  </tr>
                )
              })}</tbody></table></div>
          ))}
          {(upd.error ?? moveLead.error) != null && <div className="p-3"><ErrorNote error={upd.error ?? moveLead.error} /></div>}
          <footer className="border-t border-line px-4 py-2 text-xs text-slate-500">{tx('ליד חדש פותח אוטומטית משימת "ליצור קשר" לאיש המכירות שלו.')} {isManager ? tx('אפשר להעביר משימה או ליד לנציג אחר מהעמודה האחרונה.') : tx('מוצגים הנתונים שלך ({0}).', userName(user.id))}</footer>
        </section>
      )}
    </div>
  )
}

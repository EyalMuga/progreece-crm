import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity } from '../lib/types'
import { endOfDay, fmtDateTime, fmtDay, fmtTime, kindLabel, startOfDay, timeAgo } from '../lib/util'
import { Btn, Empty, Spinner } from '../components/ui'

export default function Agenda() {
  const { user, openContact, openActivity, lookups } = useApp()
  const qc = useQueryClient()
  const now = new Date()
  const from = startOfDay(now).toISOString(), to = endOfDay(now).toISOString()
  const mine = { ownerIds: [user.id], kinds: ['task', 'meeting'] as Activity['kind'][] }
  const today = useQuery({ queryKey: ['activities', 'today', user.id, from], queryFn: () => api.listActivities({ ...mine, from, to, status: 'all' }) })
  const overdue = useQuery({ queryKey: ['activities', 'overdue', user.id, from], queryFn: () => api.listActivities({ ...mine, overdueBefore: from, status: 'open' }) })
  const fresh = useQuery({ queryKey: ['leads', 'unhandled', user.id], queryFn: () => api.listLeads({ page: 0, pageSize: 8, status: 'new', repIds: [user.id] }) })
  const done = useMutation({
    mutationFn: (a: Activity) => api.updateActivity(a.id, { status: a.status === 'done' ? 'open' : 'done' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  })
  const openToday = (today.data ?? []).filter((a) => a.status === 'open').length

  const item = (a: Activity, late = false) => (
    <li key={a.id} className="flex items-center gap-3 px-4 py-3">
      <button aria-label="סימון כבוצע" onClick={() => done.mutate(a)}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${a.status === 'done' ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300'}`}>{a.status === 'done' && <Check size={12} />}</button>
      <div className="num w-12 shrink-0 text-sm font-medium text-ink">{late ? '' : fmtTime(a.start_at)}</div>
      <button className="min-w-0 flex-1 text-right" onClick={() => (a.contact_id ? openContact(a.contact_id) : openActivity({ activity: a }))}>
        <div className={`truncate text-sm font-medium text-ink ${a.status === 'done' ? 'line-through opacity-50' : ''}`}>{a.subject || kindLabel[a.kind]}</div>
        <div className="truncate text-xs text-slate-500">{kindLabel[a.kind]}{a.contact_name ? ` · ${a.contact_name}` : ''}{a.location ? ` · ${a.location}` : ''}{late ? ` · ${fmtDateTime(a.start_at)}` : ''}</div>
      </button>
      <Btn size="sm" variant="ghost" onClick={() => openActivity({ activity: a })}>דחייה</Btn>
    </li>
  )

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-ink">שלום {user.full_name.split(' ')[0]}</h1>
          <p className="text-sm text-slate-600">{fmtDay(now)} · {openToday} פתוחות להיום{overdue.data?.length ? `, ${overdue.data.length} באיחור` : ''}</p>
        </div>
        <div className="flex gap-2"><Btn onClick={() => openActivity({ kind: 'task' })}>משימה</Btn><Btn variant="primary" onClick={() => openActivity({ kind: 'meeting' })}>פגישה</Btn></div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {!!overdue.data?.length && (
            <section className="card overflow-hidden border-red-200">
              <h2 className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm font-semibold text-red-800">באיחור ({overdue.data.length})</h2>
              <ul className="divide-y divide-line">{overdue.data.slice(0, 8).map((a) => item(a, true))}</ul>
            </section>
          )}
          <section className="card overflow-hidden">
            <h2 className="border-b border-line px-4 py-2.5 text-sm font-semibold text-ink">היום</h2>
            {today.isLoading ? <Spinner /> : today.data?.length ? <ul className="divide-y divide-line">{today.data.map((a) => item(a))}</ul>
              : <Empty title="אין משימות או פגישות להיום" action={<Btn size="sm" onClick={() => openActivity({ kind: 'task' })}>הוספת משימה</Btn>} />}
          </section>
        </div>
        <section className="card h-fit overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h2 className="text-sm font-semibold text-ink">לידים שלא טופלו {fresh.data ? `(${fresh.data.total})` : ''}</h2>
            <Link to="/leads" className="text-xs text-brand hover:underline">לכל הלידים</Link>
          </div>
          {fresh.isLoading ? <Spinner /> : fresh.data?.rows.length ? (
            <ul className="divide-y divide-line">
              {fresh.data.rows.map((l) => (
                <li key={l.id}><button className="block w-full px-4 py-2.5 text-right hover:bg-slate-50" onClick={() => openContact(l.contact_id)}>
                  <div className="flex justify-between gap-2"><span className="truncate text-sm font-medium text-ink">{l.contact_name}</span><span className="shrink-0 text-xs text-red-600">{timeAgo(l.created_at)}</span></div>
                  <div className="truncate text-xs text-slate-500">{lookups.media.find((m) => m.id === l.media_id)?.name ?? ''}{l.content ? ` · ${l.content}` : ''}</div>
                </button></li>
              ))}
            </ul>
          ) : <Empty title="כל הלידים שלך טופלו" />}
        </section>
      </div>
    </div>
  )
}

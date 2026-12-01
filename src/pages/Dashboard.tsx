import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import type { Goal } from '../lib/types'
import RangeBar, { initialRange, rangeIso } from '../components/RangeBar'
import { Bars, HBars, eur } from '../components/charts'
import { ErrorNote, Spinner } from '../components/ui'

const goalLabel: Record<string, string> = { leads: tx('לידים'), meetings: tx('פגישות'), won: tx('מכירות'), won_value: tx('היקף מכירות') }

export default function Dashboard() {
  const [range, setRange] = useState(initialRange(new Date().getDate() < 5 ? '30' : 'month'))
  const { from, to } = rangeIso(range)
  const s = useQuery({ queryKey: ['summary', from, to, range.reps], queryFn: () => api.summary(from, to, range.reps) })
  const byDay = useQuery({ queryKey: ['leads', 'report', 'day', from, to, range.reps], queryFn: () => api.report('day', from, to, range.reps) })
  const byMedia = useQuery({ queryKey: ['leads', 'report', 'media', from, to, range.reps], queryFn: () => api.report('media', from, to, range.reps) })
  const byRep = useQuery({ queryKey: ['leads', 'report', 'rep', from, to, range.reps], queryFn: () => api.report('rep', from, to, range.reps) })
  const goals = useQuery({ queryKey: ['goals'], queryFn: () => api.listRows<Goal>('goals') })
  const d = s.data
  const month = range.to.slice(0, 7)
  const monthGoals = (goals.data ?? []).filter((g) => g.month.slice(0, 7) === month && !g.user_id)

  // ציר ימים רציף, גם לימים בלי לידים
  const days: { label: string; value: number; title: string }[] = []
  const map = new Map((byDay.data ?? []).map((r) => [r.key, r.leads]))
  for (let t = new Date(range.from + 'T12:00:00'); t <= new Date(range.to + 'T12:00:00') && days.length < 120; t.setDate(t.getDate() + 1)) {
    const k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
    days.push({ label: `${t.getDate()}.${t.getMonth() + 1}`, value: map.get(k) ?? 0, title: `${t.getDate()}.${t.getMonth() + 1}` })
  }

  const kpi = (label: string, value: string | number | undefined, sub?: string, tone?: 'alert' | 'ok', to?: string) => {
    const body = <>
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`mt-1.5 text-[28px] font-bold leading-none ${tone === 'alert' ? 'text-alert' : tone === 'ok' ? 'text-ok' : 'text-ink'}`}>{value ?? '…'}</div>
      {sub && <div className="mt-1.5 text-xs text-slate-500">{sub}</div>}
    </>
    return to ? <Link to={to} className="card block p-4 transition-colors hover:border-brand">{body}</Link> : <div className="card p-4">{body}</div>
  }

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title">{tx('מרכז שליטה')}</h1>
      </div>
      <RangeBar value={range} onChange={setRange} />
      {s.error != null && <ErrorNote error={s.error} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {kpi(tx('לידים'), d?.leads.toLocaleString(), d ? tx('{0} לא טופלו', d.unhandled) : undefined, undefined, '/leads')}
        {kpi(tx('הזדמנויות מכירה'), d?.opps_created, tx('נפתחו בתקופה'), undefined, '/pipeline')}
        {kpi(tx('מכירות'), d?.won, d ? eur(d.won_value) : undefined, 'ok')}
        {kpi(tx('הזדמנויות פתוחות'), d?.opps_open, d ? eur(d.opps_open_value) : undefined, undefined, '/pipeline')}
        {kpi(tx('הזדמנויות מוזנחות'), d?.opps_neglected, tx('בלי עדכון 14 יום'), d?.opps_neglected ? 'alert' : undefined, '/pipeline')}
        {kpi(tx('צפי מכירות'), d ? eur(d.forecast_value) || '€0' : undefined, tx('סגירה צפויה בתקופה'))}
        {kpi(tx('עסקאות שבוטלו'), d?.cancelled, tx('הפסד או ביטול'))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="text-[1.05rem] font-normal text-[#2f3a43]">{tx('לידים לפי יום')}</h2>
            <span className="text-xs text-slate-500">{d ? tx('{0} פגישות · {1} מתעניינים חדשים · זמן תגובה {2}', d.meetings, d.new_contacts, d.avg_response_min == null ? '—' : d.avg_response_min < 60 ? tx('{0} דק׳', Math.round(d.avg_response_min)) : tx('{0} שע׳', (d.avg_response_min / 60).toFixed(1))) : ''}</span>
          </div>
          {byDay.isLoading ? <Spinner /> : <Bars data={days} />}
        </section>
        <section className="card p-5">
          <h2 className="mb-4 text-[1.05rem] font-normal text-[#2f3a43]">{tx('יעדי החודש')}</h2>
          {monthGoals.length === 0 ? <p className="text-sm text-slate-500">{tx('לא הוגדרו יעדים לחודש הזה.')} <Link to="/settings" className="text-brand hover:underline">{tx('הגדרת יעדים')}</Link></p> : (
            <ul className="space-y-4">
              {monthGoals.map((g) => {
                const actual = !d ? 0 : g.metric === 'leads' ? d.leads : g.metric === 'meetings' ? d.meetings : g.metric === 'won' ? d.won : d.won_value
                const pct = Math.min(100, Math.round((actual / (g.target || 1)) * 100))
                return (
                  <li key={g.id}>
                    <div className="mb-1 flex justify-between text-sm"><span className="text-slate-700">{goalLabel[g.metric] ?? g.metric}</span><span className="font-semibold text-ink">{g.metric === 'won_value' ? eur(actual) : actual} <span className="font-normal text-slate-400">/ {g.metric === 'won_value' ? eur(g.target) : g.target}</span></span></div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: pct >= 100 ? '#8cc63f' : '#29abe2' }} /></div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
        <section className="card p-5">
          <h2 className="mb-4 text-[1.05rem] font-normal text-[#2f3a43]">{tx('לידים לפי מדיה')}</h2>
          {byMedia.isLoading ? <Spinner /> : <HBars rows={(byMedia.data ?? []).slice(0, 7).map((r) => ({ label: r.key, value: r.leads, hint: tx('{0} פגישות', r.meetings) }))} />}
        </section>
        <section className="card overflow-hidden lg:col-span-2">
          <h2 className="px-5 pt-5 text-[1.05rem] font-normal text-[#2f3a43]">{tx('נציגים')}</h2>
          <div className="overflow-x-auto">
            <table className="tbl mt-2"><thead><tr><th>{tx('נציג')}</th><th>{tx('לידים')}</th><th>{tx('טופלו')}</th><th>{tx('לא טופלו')}</th><th>{tx('פגישות')}</th><th>{tx('מכירות')}</th><th>{tx('זמן תגובה ממוצע')}</th></tr></thead>
              <tbody>{(byRep.data ?? []).map((r) => (
                <tr key={r.key}><td className="font-medium !text-ink">{r.key}</td><td>{r.leads}</td><td>{r.handled}</td>
                  <td className={r.unhandled ? '!font-semibold !text-alert' : ''}>{r.unhandled}</td><td>{r.meetings}</td><td>{r.won}</td>
                  <td>{r.avg_response_min == null ? '—' : r.avg_response_min < 60 ? tx('{0} דק׳', Math.round(r.avg_response_min)) : tx('{0} שע׳', (r.avg_response_min / 60).toFixed(1))}</td></tr>
              ))}</tbody></table>
          </div>
        </section>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Printer, Search } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity } from '../lib/types'
import { addDays, fmtDate, fmtTime, kindLabel, sameDay } from '../lib/util'
import { KindIcon } from './icons'
import { ContactLink, Empty, ErrorNote } from './ui'

const dayNames = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳']
const daysWord = (n: number) => (n === 1 ? 'יום אחד' : n === 2 ? 'יומיים' : n === 7 ? 'שבוע' : `${n} ימים`)

/** יומן משימות במבנה של Bmby: רשימה לפי ימים, סימון "בוצע" בלחיצה, ודחייה מהירה בכמה ימים */
export default function TaskLog({ events, days, loading }: { events: Activity[]; days: Date[]; loading: boolean }) {
  const { userName, lookups, user, openActivity, openContact } = useApp()
  const qc = useQueryClient()
  const [q, setQ] = useState(''); const [kind, setKind] = useState<'' | 'task' | 'meeting'>('')
  const [menu, setMenu] = useState<string | null>(null); const [custom, setCustom] = useState('')
  const refresh = () => { for (const k of ['activities', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const done = useMutation({
    mutationFn: (a: Activity) => api.updateActivity(a.id, a.status === 'done' ? { status: 'open', completed_at: null } : { status: 'done', completed_at: new Date().toISOString() }),
    onSuccess: refresh,
  })
  // דחייה: מזיזים את המועד (מהיום, אם המשימה כבר באיחור) ומוסיפים הערה בתיק המתעניין
  const postpone = useMutation({
    mutationFn: async ({ a, n }: { a: Activity; n: number }) => {
      const s = a.start_at ? new Date(a.start_at) : new Date()
      const dur = a.end_at && a.start_at ? new Date(a.end_at).getTime() - s.getTime() : 30 * 6e4
      const now = new Date(); const late = s < now && !sameDay(s, now)
      const base = late ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), s.getHours(), s.getMinutes()) : s
      const start = addDays(base, n)
      await api.updateActivity(a.id, { start_at: start.toISOString(), end_at: new Date(start.getTime() + dur).toISOString() })
      const what = a.kind === 'meeting' ? 'פגישה נדחתה' : 'משימה נדחתה'
      await api.createActivity({ kind: 'note', contact_id: a.contact_id, owner_id: user.id, status: 'done',
        body: `${what} ב-${daysWord(n)}: מ-${fmtDate(s.toISOString())} ל-${fmtDate(start.toISOString())}${a.subject || a.body ? ` (${a.subject ?? a.body})` : ''}` })
    },
    onSuccess: () => { setMenu(null); setCustom(''); refresh() },
  })
  const s = q.trim().toLowerCase()
  const list = events.filter((a) => (!kind || a.kind === kind) && (!s || [a.contact_name, a.contact_phone, a.subject, a.body, userName(a.owner_id)].some((x) => (x ?? '').toLowerCase().includes(s))))
  const now = new Date()
  const count = (k: string) => list.filter((a) => a.kind === k).length
  return (
    <div className="card flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5 text-[13px]">
        <b className="text-ink">יומן משימות</b>
        <span className="text-slate-600">פגישות: <b>{count('meeting')}</b> / משימות: <b>{count('task')}</b> / פתוחות: <b>{list.filter((a) => a.status === 'open').length}</b></span>
        <button onClick={() => window.print()} aria-label="הדפסה" title="הדפסה" className="rounded p-1 text-[#9aa5ae] hover:bg-slate-100"><Printer size={16} /></button>
        <div className="seg mr-auto text-xs">{([['', 'הכל'], ['task', 'משימות'], ['meeting', 'פגישות']] as const).map(([k, l]) => <button key={k} data-on={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        <label className="relative"><Search size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field !w-52 !py-1.5 !pr-8 text-xs" placeholder="חיפוש בשבוע המסומן" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {(done.error ?? postpone.error) != null && <div className="px-4 pt-2"><ErrorNote error={done.error ?? postpone.error} /></div>}
      <div id="print-area" className="min-h-0 flex-1 overflow-auto">
        {!loading && list.length === 0 && <Empty title="אין משימות או פגישות בתקופה הזאת" />}
        {days.map((d) => {
          const rows = list.filter((a) => a.start_at && sameDay(new Date(a.start_at), d))
          if (!rows.length) return null
          return (
            <section key={d.toISOString()}>
              <h3 className={`sticky top-0 z-[1] border-y border-line bg-[#eef1f7] px-4 py-1.5 text-[13px] font-semibold ${sameDay(d, now) ? 'text-brand' : 'text-ink'}`}><span className="num">{fmtDate(d.toISOString())}</span> {dayNames[d.getDay()]} <span className="font-normal text-slate-500">· {rows.length}</span></h3>
              <table className="tbl w-full text-[13px]">
                <tbody>
                  {rows.map((a) => {
                    const late = a.status === 'open' && new Date(a.start_at!) < now
                    const st = lookups.statuses.find((x) => x.id === a.contact_status_id)
                    const tone = a.status === 'done' ? 'text-slate-400' : late ? '!text-alert' : ''
                    return (
                      <tr key={a.id} className={a.status === 'done' ? 'opacity-70' : ''}>
                        <td className="w-9 !text-center"><input type="checkbox" aria-label="בוצע" title={a.status === 'done' ? 'בוצע (לחיצה מחזירה לפתוח)' : 'סימון כבוצע'} checked={a.status === 'done'} disabled={done.isPending} onChange={() => done.mutate(a)} /></td>
                        <td className={`num w-28 whitespace-nowrap ${tone}`}>{fmtTime(a.start_at)} - {fmtTime(a.end_at)}</td>
                        <td className="w-8 !text-center"><KindIcon kind={a.kind} title={kindLabel[a.kind]} /></td>
                        <td className={`w-36 whitespace-nowrap ${tone}`}>{userName(a.owner_id)}</td>
                        <td className="w-44">{a.contact_id ? <ContactLink id={a.contact_id} onOpen={openContact} className={`font-semibold ${tone || 'text-ink'}`}>{a.contact_name || 'ללא שם'}</ContactLink> : <span className="text-slate-400">ללא מתעניין</span>}</td>
                        <td className={`w-40 ${tone}`}>{st?.name}</td>
                        <td className={`!whitespace-normal ${tone}`}><button className={`text-right hover:underline ${a.status === 'done' ? 'line-through' : ''}`} onClick={() => openActivity({ activity: a })}>
                          {a.contact_phone && <><bdi dir="ltr" className="num">{a.contact_phone}</bdi>{', '}</>}{[a.subject, a.body].filter(Boolean).join(' · ') || kindLabel[a.kind]}</button></td>
                        <td className="relative w-24 whitespace-nowrap !text-left">
                          {a.status === 'open' && <button onClick={() => setMenu(menu === a.id ? null : a.id)} aria-haspopup="menu" title="דחיית המשימה בכמה ימים" className="inline-flex items-center gap-1 rounded border border-line bg-white px-2 py-0.5 text-xs text-slate-600 hover:border-brand hover:text-brand"><CalendarClock size={13} />דחייה</button>}
                          {menu === a.id && (
                            <div role="menu" className="anim-pop absolute left-2 top-full z-20 mt-1 w-44 rounded border border-line bg-white p-1.5 text-right text-[13px] shadow-pop">
                              {[1, 2, 3, 7, 14].map((n) => <button key={n} disabled={postpone.isPending} onClick={() => postpone.mutate({ a, n })} className="block w-full rounded px-2 py-1 text-right hover:bg-[#e9f6fc]">{n === 1 ? 'למחר' : `ב-${daysWord(n)}`}</button>)}
                              <form className="mt-1 flex items-center gap-1 border-t border-line pt-1.5" onSubmit={(e) => { e.preventDefault(); const n = Number(custom); if (n > 0) postpone.mutate({ a, n }) }}>
                                <input className="field !w-16 !px-1.5 !py-1 text-xs" type="number" min={1} max={365} placeholder="ימים" value={custom} onChange={(e) => setCustom(e.target.value)} />
                                <button className="rounded bg-brand px-2 py-1 text-xs text-white disabled:opacity-50" disabled={!(Number(custom) > 0) || postpone.isPending}>דחייה</button>
                              </form>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )
        })}
      </div>
    </div>
  )
}

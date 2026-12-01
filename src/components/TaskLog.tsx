import { tx, LOCALE, txData } from '../lib/i18n'
import { Fragment, useState } from 'react'
import { checkNextStep } from '../lib/nextStep'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, Printer, Search } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity } from '../lib/types'
import { addDays, fmtDate, fmtTime, kindLabel, sameDay } from '../lib/util'
import { KindIcon } from './icons'
import { ContactLink, Empty, ErrorNote } from './ui'

const dayNames = [tx('א׳'), tx('ב׳'), tx('ג׳'), tx('ד׳'), tx('ה׳'), tx('ו׳'), tx('ש׳')]
const daysWord = (n: number) => (n === 1 ? tx('יום אחד') : n === 2 ? tx('יומיים') : n === 7 ? tx('שבוע') : tx('{0} ימים', n))

/** יומן משימות במבנה של Bmby: רשימה לפי ימים, סימון "בוצע" בלחיצה, ודחייה מהירה בכמה ימים */
/** לוח חודש קטן: לחיצה על שורה בוחרת את השבוע שלה, כמו ביומן של Bmby */
function WeekPicker({ cursor, onPick }: { cursor: Date; onPick: (d: Date) => void }) {
  const [m, setM] = useState(() => new Date(cursor.getFullYear(), cursor.getMonth(), 1))
  const first = addDays(m, -m.getDay()); const today = new Date()
  const wk = (d: Date) => addDays(d, -d.getDay()).toDateString()
  const title = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(m)
  const nav = (n: number) => setM(new Date(m.getFullYear(), m.getMonth() + n, 1))
  return (
    <div className="w-full shrink-0 border-line bg-[#f7f8fc] p-3 lg:w-[218px] lg:border-e">
      <div className="mb-2 flex items-center justify-between text-[12.5px] font-semibold text-ink">
        <button aria-label={tx('חודש קודם')} className="rounded px-1.5 hover:bg-white" onClick={() => nav(-1)}>›</button>{title}
        <button aria-label={tx('חודש הבא')} className="rounded px-1.5 hover:bg-white" onClick={() => nav(1)}>‹</button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-slate-500">{dayNames.map((n) => <span key={n}>{n}</span>)}</div>
      {Array.from({ length: 6 }, (_, w) => {
        const start = addDays(first, w * 7); const on = wk(start) === wk(cursor)
        return (
          <button key={w} onClick={() => onPick(start)} title={tx('בחירת השבוע')} className={`mt-0.5 grid w-full grid-cols-7 rounded text-center text-[12px] leading-6 [font-variant-numeric:tabular-nums] ${on ? 'bg-brand font-semibold text-white' : 'hover:bg-white'}`}>
            {Array.from({ length: 7 }, (_, i) => { const d = addDays(start, i); return <span key={i} className={`${!on && d.getMonth() !== m.getMonth() ? 'text-slate-300' : ''} ${!on && sameDay(d, today) ? 'font-bold text-brand' : ''}`}>{d.getDate()}</span> })}
          </button>
        )
      })}
      <div className="mt-2 flex gap-1 text-[11.5px]">
        <button className="flex-1 rounded border border-line bg-white py-1 hover:border-brand" onClick={() => { const t = addDays(cursor, -7); onPick(t); setM(new Date(t.getFullYear(), t.getMonth(), 1)) }}>{tx('שבוע קודם')}</button>
        <button className="flex-1 rounded border border-line bg-white py-1 hover:border-brand" onClick={() => { onPick(today); setM(new Date(today.getFullYear(), today.getMonth(), 1)) }}>{tx('השבוע')}</button>
        <button className="flex-1 rounded border border-line bg-white py-1 hover:border-brand" onClick={() => { const t = addDays(cursor, 7); onPick(t); setM(new Date(t.getFullYear(), t.getMonth(), 1)) }}>{tx('שבוע הבא')}</button>
      </div>
    </div>
  )
}

export default function TaskLog({ events, days, loading, cursor, onWeek }: { events: Activity[]; days: Date[]; loading: boolean; cursor: Date; onWeek: (d: Date) => void }) {
  const { userName, lookups, user, openActivity, openContact } = useApp()
  const qc = useQueryClient()
  const [q, setQ] = useState(''); const [kind, setKind] = useState<'' | 'task' | 'meeting'>('')
  const [menu, setMenu] = useState<string | null>(null); const [custom, setCustom] = useState('')
  const refresh = () => { for (const k of ['activities', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const done = useMutation({
    mutationFn: (a: Activity) => api.updateActivity(a.id, a.status === 'done' ? { status: 'open', completed_at: null } : { status: 'done', completed_at: new Date().toISOString() }),
    onSuccess: (_d, a) => { refresh(); if (a.status !== 'done') void checkNextStep(a.contact_id) },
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
      const what = a.kind === 'meeting' ? tx('פגישה נדחתה') : tx('משימה נדחתה')
      await api.createActivity({ kind: 'note', contact_id: a.contact_id, owner_id: user.id, status: 'done',
        body: tx('{0} ב-{1}: מ-{2} ל-{3}{4}', what, daysWord(n), fmtDate(s.toISOString()), fmtDate(start.toISOString()), a.subject || a.body ? ` (${a.subject ?? a.body})` : '') })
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
        <b className="text-ink">{tx('יומן משימות')}</b>
        <span className="text-slate-600">{tx('פגישות:')} <b>{count('meeting')}</b> {tx('/ משימות:')} <b>{count('task')}</b> {tx('/ פתוחות:')} <b>{list.filter((a) => a.status === 'open').length}</b></span>
        <button onClick={() => window.print()} aria-label={tx('הדפסה')} title={tx('הדפסה')} className="rounded p-1 text-[#9aa5ae] hover:bg-slate-100"><Printer size={16} /></button>
        <div className="seg ms-auto text-xs">{([['', tx('הכל')], ['task', tx('משימות')], ['meeting', tx('פגישות')]] as const).map(([k, l]) => <button key={k} data-on={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        <label className="relative"><Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field !w-52 !py-1.5 !ps-8 text-xs" placeholder={tx('חיפוש בשבוע המסומן')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      {(done.error ?? postpone.error) != null && <div className="px-4 pt-2"><ErrorNote error={done.error ?? postpone.error} /></div>}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <WeekPicker cursor={cursor} onPick={onWeek} />
      <div id="print-area" className="min-h-0 min-w-0 flex-1 overflow-auto">
        {!loading && list.length === 0 && <Empty title={tx('אין משימות או פגישות בשבוע הזה')} hint={tx('בוחרים שבוע אחר בלוח שמימין.')} />}
        <table className="tasklog w-full table-fixed border-collapse text-[12px] leading-[1.35]">
          <colgroup><col className="w-8" /><col className="w-[92px]" /><col className="w-7" /><col className="w-[112px]" /><col className="w-[150px]" /><col className="w-[128px]" /><col /><col className="w-[66px]" /></colgroup>
          <thead className="sticky top-0 z-[2]"><tr className="bg-white text-[11px] text-slate-500 shadow-[0_1px_0_#dfe3ea]">{['', tx('שעה'), '', tx('נציג'), tx('שם המתעניין'), tx('סטטוס'), tx('תוכן'), ''].map((h, k) => <th key={k} className="px-2 py-1.5 text-start font-semibold">{h}</th>)}</tr></thead>
          <tbody>
        {days.map((d) => {
          const rows = list.filter((a) => a.start_at && sameDay(new Date(a.start_at), d))
          if (!rows.length) return null
          return (
            <Fragment key={d.toISOString()}>
              <tr><td colSpan={8} className={`border-y border-line bg-[#eef1f7] px-3 py-1 text-[12px] font-semibold ${sameDay(d, now) ? 'text-brand' : 'text-ink'}`}>{tx('יום')} {dayNames[d.getDay()]} <span className="num">{fmtDate(d.toISOString())}</span> <span className="font-normal text-slate-500">· {rows.length} · {rows.filter((a) => a.status === 'open').length} {tx('פתוחות')}</span></td></tr>
                  {rows.map((a) => {
                    const late = a.status === 'open' && new Date(a.start_at!) < now
                    const st = lookups.statuses.find((x) => x.id === a.contact_status_id)
                    const tone = a.status === 'done' ? 'text-slate-400' : late ? '!text-alert' : ''
                    return (
                      <tr key={a.id} className={`border-b border-[#eceff4] align-top hover:bg-[#f4f9fd] [&>td]:px-2 [&>td]:py-[5px] ${a.status === 'done' ? 'opacity-60' : ''}`}>
                        <td className="text-center"><input type="checkbox" aria-label={tx('בוצע')} title={a.status === 'done' ? tx('בוצע (לחיצה מחזירה לפתוח)') : tx('סימון כבוצע')} checked={a.status === 'done'} disabled={done.isPending} onChange={() => done.mutate(a)} /></td>
                        <td className={`num whitespace-nowrap ${tone}`}>{fmtTime(a.start_at)} - {fmtTime(a.end_at)}</td>
                        <td className="text-center"><KindIcon kind={a.kind} size={14} title={kindLabel[a.kind]} /></td>
                        <td className={`truncate ${tone}`} title={[a.owner_id, ...a.participants].map((u) => userName(u)).filter(Boolean).join(', ')}>{userName(a.owner_id)}{a.participants.length > 0 && <span className="text-slate-500"> +{a.participants.length}</span>}</td>
                        <td className="truncate">{a.contact_id ? <ContactLink id={a.contact_id} onOpen={openContact} className={`font-semibold ${tone || 'text-ink'}`}>{a.contact_name || tx('ללא שם')}</ContactLink> : <span className="text-slate-400">{tx('ללא מתעניין')}</span>}</td>
                        <td className={`truncate ${tone || 'text-slate-600'}`} title={st?.name}>{st?.name}</td>
                        <td className={tone}><button title={[txData(a.subject), a.body].filter(Boolean).join(' · ')} className={`line-clamp-2 text-start hover:underline ${a.status === 'done' ? 'line-through' : ''}`} onClick={() => openActivity({ activity: a })}>
                          {a.contact_phone && <><bdi dir="ltr" className="num">{a.contact_phone}</bdi>{', '}</>}{[txData(a.subject), a.body].filter(Boolean).join(' · ') || kindLabel[a.kind]}</button></td>
                        <td className="relative whitespace-nowrap text-end">
                          {a.status === 'open' && <button onClick={() => setMenu(menu === a.id ? null : a.id)} aria-haspopup="menu" title={tx('דחיית המשימה בכמה ימים')} className="inline-flex items-center gap-1 rounded border border-line bg-white px-1.5 py-px text-[11px] text-slate-600 hover:border-brand hover:text-brand"><CalendarClock size={12} />{tx('דחייה')}</button>}
                          {menu === a.id && (
                            <div role="menu" className="anim-pop absolute end-2 top-full z-20 mt-1 w-44 rounded border border-line bg-white p-1.5 text-start text-[13px] shadow-pop">
                              {[1, 2, 3, 7, 14].map((n) => <button key={n} disabled={postpone.isPending} onClick={() => postpone.mutate({ a, n })} className="block w-full rounded px-2 py-1 text-start hover:bg-[#e9f6fc]">{n === 1 ? tx('למחר') : tx('ב-{0}', daysWord(n))}</button>)}
                              <form className="mt-1 flex items-center gap-1 border-t border-line pt-1.5" onSubmit={(e) => { e.preventDefault(); const n = Number(custom); if (n > 0) postpone.mutate({ a, n }) }}>
                                <input className="field !w-16 !px-1.5 !py-1 text-xs" type="number" min={1} max={365} placeholder={tx('ימים')} value={custom} onChange={(e) => setCustom(e.target.value)} />
                                <button className="rounded bg-brand px-2 py-1 text-xs text-white disabled:opacity-50" disabled={!(Number(custom) > 0) || postpone.isPending}>{tx('דחייה')}</button>
                              </form>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
            </Fragment>
          )
        })}
          </tbody>
        </table>
      </div>
      </div>
    </div>
  )
}

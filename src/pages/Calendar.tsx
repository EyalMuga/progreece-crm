import { tx, LOCALE, txData } from '../lib/i18n'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity } from '../lib/types'
import { addDays, endOfDay, fmtTime, kindLabel, sameDay, startOfDay, startOfWeek } from '../lib/util'
import { Btn, ErrorNote } from '../components/ui'
import TaskLog, { type LogShow, type LogSpan } from '../components/TaskLog'
import CalendarSync from '../components/CalendarSync'

type View = 'log' | 'day' | 'week' | 'month' | 'agenda'
const H0 = 7, H1 = 21, HOUR = 52
const dayNames = [tx('ראשון'), tx('שני'), tx('שלישי'), tx('רביעי'), tx('חמישי'), tx('שישי'), tx('שבת')]
const monthFmt = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' })
const shortFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'numeric' })

export default function Calendar() {
  const { lookups, user, isManager, openActivity } = useApp()
  const [sync, setSync] = useState(false)
  const [view, setView] = useState<View>(() => (window.innerWidth < 768 ? 'day' : 'log'))
  const [cursor, setCursor] = useState(() => startOfDay(new Date()))
  const [owners, setOwners] = useState<string[]>([user.id])
  const [show, setShow] = useState<LogShow>('all')
  const [span, setSpan] = useState<LogSpan>('week')   // ביומן המשימות: יומי, שבועי או חודשי

  const [from, to] = useMemo((): [Date, Date] => {
    if (view === 'day' || (view === 'log' && span === 'day')) return [cursor, endOfDay(cursor)]
    if (view === 'log' && span === 'month') return [new Date(cursor.getFullYear(), cursor.getMonth(), 1), endOfDay(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0))]
    if (view === 'week' || view === 'log') { const s = startOfWeek(cursor); return [s, endOfDay(addDays(s, 6))] }
    if (view === 'agenda') return [cursor, endOfDay(addDays(cursor, 13))]
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1); const s = startOfWeek(first)
    return [s, endOfDay(addDays(s, 41))]
  }, [view, cursor, span])
  const q = useQuery({
    queryKey: ['activities', 'cal', from.toISOString(), to.toISOString(), owners, show],
    queryFn: () => api.listActivities({ from: from.toISOString(), to: to.toISOString(), ownerIds: owners.length ? owners : undefined, kinds: ['task', 'meeting', 'service'], status: show }),
  })
  const events = q.data ?? []
  const color = (a: Activity) => lookups.users.find((u) => u.id === a.owner_id)?.color ?? '#64748b'
  const logSpan = view === 'log' ? span : null
  const step = (dir: number) => setCursor(view === 'month' || logSpan === 'month' ? new Date(cursor.getFullYear(), cursor.getMonth() + dir, 1) : addDays(cursor, dir * (view === 'day' || logSpan === 'day' ? 1 : view === 'week' || logSpan === 'week' ? 7 : 14)))
  const days = view === 'day' || (view === 'log' && span === 'day') ? [cursor]
    : view === 'log' && span === 'month' ? Array.from({ length: new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate() }, (_, i) => new Date(cursor.getFullYear(), cursor.getMonth(), i + 1))
    : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(cursor), i))
  const title = view === 'month' ? monthFmt.format(cursor) : view === 'day' ? tx('יום {0}, {1}', dayNames[cursor.getDay()], shortFmt.format(cursor)) : `${shortFmt.format(from)} – ${shortFmt.format(to)}`
  const today = new Date()

  // גרירה לשינוי מועד: שומרים על משך האירוע
  const qc = useQueryClient()
  const [drag, setDrag] = useState<Activity | null>(null)
  const move = useMutation({
    mutationFn: ({ a, start }: { a: Activity; start: Date }) => {
      const dur = a.end_at && a.start_at ? new Date(a.end_at).getTime() - new Date(a.start_at).getTime() : 30 * 6e4
      return api.updateActivity(a.id, { start_at: start.toISOString(), end_at: new Date(start.getTime() + dur).toISOString() })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['activities'] }),
  })
  const chip = (a: Activity, compact = false) => (
    <button key={a.id} draggable onDragStart={() => setDrag(a)} onDragEnd={() => setDrag(null)} onClick={(e) => { e.stopPropagation(); openActivity({ activity: a }) }} title={`${a.subject ?? ''} ${a.contact_name ?? ''}`}
      className={`block w-full truncate rounded px-1.5 py-0.5 text-start text-[11px] leading-tight text-white ${a.status === 'done' ? 'opacity-45 line-through' : ''}`} style={{ background: color(a) }}>
      {!compact && <span className="num">{fmtTime(a.start_at)} </span>}{txData(a.subject) || kindLabel[a.kind]}{a.contact_name ? ` · ${a.contact_name}` : ''}
    </button>
  )

  return (
    <div className="flex h-full flex-col p-4 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="page-title me-2">{tx('יומן')}</h1>
        <Btn size="sm" onClick={() => setCursor(startOfDay(new Date()))}>{tx('היום')}</Btn>
        <div className="flex"><button aria-label={tx('הקודם')} className="rounded-lg p-1.5 hover:bg-white" onClick={() => step(-1)}><ChevronRight size={18} className="ltr:-scale-x-100" /></button>
          <button aria-label={tx('הבא')} className="rounded-lg p-1.5 hover:bg-white" onClick={() => step(1)}><ChevronLeft size={18} className="ltr:-scale-x-100" /></button></div>
        <span className="text-sm font-medium text-slate-700">{title}</span>
        <div className="seg ms-auto">
          {([['log', tx('יומן משימות')], ['day', tx('יום')], ['week', tx('שבוע')], ['month', tx('חודש')], ['agenda', tx('אג׳נדה')]] as [View, string][]).map(([k, l]) => <button key={k} data-on={view === k} onClick={() => setView(k)}>{l}</button>)}
        </div>
        <Btn size="sm" onClick={() => setSync(true)}>{tx('סנכרון ליומן')}</Btn>
        <Btn size="sm" variant="primary" onClick={() => openActivity({ kind: 'meeting', start: new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 10) })}>{tx('הוספת פגישה')}</Btn>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {lookups.users.filter((u) => u.is_active && (isManager || u.id === user.id)).map((u) => {
          const on = owners.includes(u.id)
          return <button key={u.id} onClick={() => setOwners(on ? owners.filter((x) => x !== u.id) : [...owners, u.id])}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${on ? 'border-transparent text-white' : 'border-line bg-white text-slate-600'}`} style={on ? { background: u.color } : undefined}>
            <span className="h-2 w-2 rounded-full" style={{ background: on ? '#fff' : u.color }} />{u.full_name}</button>
        })}
        <select aria-label={tx('סינון לפי מצב')} className="field ms-auto !w-auto !py-1 text-xs" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          <option value="all">{tx('הכול')}</option><option value="open">{tx('פתוחים')}</option><option value="done">{tx('בוצעו')}</option><option value="cancelled">{tx('בוטלו')}</option>
        </select>
      </div>
      {(q.error ?? move.error) != null && <ErrorNote error={q.error ?? move.error} />}

      {sync && <CalendarSync onClose={() => setSync(false)} />}
      {view === 'log' && <TaskLog events={events} days={days} loading={q.isLoading} cursor={cursor} onWeek={(d) => setCursor(startOfDay(d))} span={span} onSpan={setSpan} show={show} onShow={setShow} />}

      {(view === 'week' || view === 'day') && (
        <div className="card min-h-0 flex-1 overflow-auto">
          <div className="grid min-w-max" style={{ gridTemplateColumns: `44px repeat(${days.length}, minmax(${view === 'day' ? 240 : 112}px, 1fr))` }}>
            <div className="sticky top-0 z-10 border-b border-line bg-white" />
            {days.map((d) => (
              <div key={d.toISOString()} className={`sticky top-0 z-10 border-b border-s border-line bg-white px-2 py-1.5 text-center text-xs ${sameDay(d, today) ? 'font-semibold text-brand' : 'text-slate-600'}`}>
                {dayNames[d.getDay()]} <span className="num">{shortFmt.format(d)}</span>
              </div>
            ))}
            <div className="relative" style={{ height: (H1 - H0) * HOUR }}>
              {Array.from({ length: H1 - H0 - 1 }, (_, i) => <div key={i} style={{ top: (i + 1) * HOUR - 7 }} className="num absolute inset-x-0 pe-1 text-end text-[10px] leading-none text-slate-400">{String(H0 + i + 1).padStart(2, '0')}:00</div>)}
            </div>
            {days.map((d) => {
              const list = events.filter((a) => a.start_at && sameDay(new Date(a.start_at), d))
              return (
                <div key={d.toISOString()} className={`relative border-s border-line ${sameDay(d, today) ? 'bg-brand-soft/40' : ''}`} style={{ height: (H1 - H0) * HOUR }}
                  onDragOver={(e) => { if (drag) e.preventDefault() }}
                  onDrop={(e) => {
                    if (!drag) return
                    const r = e.currentTarget.getBoundingClientRect(); const mins = Math.max(0, Math.round(((e.clientY - r.top) / HOUR) * 4) * 15 - 15)
                    move.mutate({ a: drag, start: new Date(d.getFullYear(), d.getMonth(), d.getDate(), H0, mins) }); setDrag(null)
                  }}
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect(); const mins = Math.floor(((e.clientY - r.top) / HOUR) * 2) * 30
                    openActivity({ kind: 'meeting', start: new Date(d.getFullYear(), d.getMonth(), d.getDate(), H0, mins) })
                  }}>
                  {Array.from({ length: H1 - H0 }, (_, i) => <div key={i} className="border-b border-line/70" style={{ height: HOUR }} />)}
                  {list.map((a, i) => {
                    const s = new Date(a.start_at!); const e = a.end_at ? new Date(a.end_at) : new Date(s.getTime() + 30 * 6e4)
                    const top = Math.max(0, (s.getHours() + s.getMinutes() / 60 - H0) * HOUR)
                    const height = Math.max(22, ((e.getTime() - s.getTime()) / 36e5) * HOUR - 2)
                    // אירועים חופפים מוצגים זה לצד זה
                    const overlap = list.filter((b) => b.start_at! < (a.end_at ?? a.start_at!) && (b.end_at ?? b.start_at!) > a.start_at!)
                    const idx = overlap.indexOf(a); const w = 100 / overlap.length
                    return (
                      <button key={a.id} draggable onDragStart={() => setDrag(a)} onDragEnd={() => setDrag(null)} title={tx('גרירה לשינוי מועד')} onClick={(ev) => { ev.stopPropagation(); openActivity({ activity: a }) }}
                        className={`absolute overflow-hidden rounded-md px-1.5 py-0.5 text-start text-[11px] leading-tight text-white shadow-sm ${a.status === 'done' ? 'opacity-45' : ''}`}
                        style={{ top, height, insetInlineStart: `calc(${idx * w}% + 2px)`, width: `calc(${w}% - 4px)`, background: color(a), zIndex: i + 1 }}>
                        <div className="num pg-start opacity-90">{fmtTime(a.start_at)}</div>
                        <div className="truncate font-medium">{txData(a.subject) || kindLabel[a.kind]}</div>
                        {height > 44 && <div className="truncate opacity-90">{a.contact_name}</div>}
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {view === 'month' && (
        <div className="card grid min-h-0 flex-1 grid-cols-7 overflow-auto">
          {dayNames.map((n) => <div key={n} className="border-b border-line bg-slate-50 px-2 py-1.5 text-center text-xs text-slate-500">{n}</div>)}
          {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => {
            const list = events.filter((a) => a.start_at && sameDay(new Date(a.start_at), d))
            return (
              <div key={d.toISOString()} onClick={() => { setCursor(d); setView('day') }}
                onDragOver={(e) => { if (drag) e.preventDefault() }}
                onDrop={() => { if (!drag?.start_at) return; const t = new Date(drag.start_at); move.mutate({ a: drag, start: new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.getHours(), t.getMinutes()) }); setDrag(null) }}
                className={`min-h-24 cursor-pointer space-y-0.5 border-b border-s border-line p-1 ${d.getMonth() !== cursor.getMonth() ? 'bg-slate-50/70 text-slate-400' : ''}`}>
                <div className={`num pg-start text-xs ${sameDay(d, today) ? 'font-bold text-brand' : ''}`}>{d.getDate()}</div>
                {list.slice(0, 3).map((a) => chip(a))}
                {list.length > 3 && <div className="text-[11px] text-slate-500">+{list.length - 3} {tx('נוספים')}</div>}
              </div>
            )
          })}
        </div>
      )}

      {view === 'agenda' && (
        <div className="card min-h-0 flex-1 divide-y divide-line overflow-auto">
          {Array.from({ length: 14 }, (_, i) => addDays(cursor, i)).map((d) => {
            const list = events.filter((a) => a.start_at && sameDay(new Date(a.start_at), d))
            if (!list.length) return null
            return (
              <div key={d.toISOString()} className="flex gap-4 px-4 py-3">
                <div className={`w-24 shrink-0 text-sm ${sameDay(d, today) ? 'font-semibold text-brand' : 'text-slate-600'}`}>{dayNames[d.getDay()]}<div className="num pg-start text-xs">{shortFmt.format(d)}</div></div>
                <div className="min-w-0 flex-1 space-y-1">{list.map((a) => chip(a))}</div>
              </div>
            )
          })}
          {events.length === 0 && !q.isLoading && <p className="px-4 py-10 text-center text-sm text-slate-500">{tx('אין אירועים בשבועיים הקרובים')}</p>}
        </div>
      )}
    </div>
  )
}

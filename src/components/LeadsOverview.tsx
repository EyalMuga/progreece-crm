import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { addDays, startOfDay, toDateInput } from '../lib/util'
import { hue } from './charts'

type Preset = 'today' | '7' | '30' | 'month' | 'custom'
const presets: [Preset, string][] = [['today', 'היום'], ['7', '7 ימים'], ['30', '30 יום'], ['month', 'החודש'], ['custom', 'תאריכים']]
const NONE = 'none'
const dayFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' })
const longFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })
const iso = (d: Date) => toDateInput(d)

/** כמה לידים נכנסו בתקופה, לפי ימים ולפי מקור הגעה. מעבר עם העכבר על עמודה מציג את המספרים. */
export default function LeadsOverview() {
  const { lookups, project } = useApp()
  const nav = useNavigate()
  const today = startOfDay(new Date())
  const [preset, setPreset] = useState<Preset>(() => { try { return (localStorage.getItem('home.leads.preset') as Preset) || '7' } catch { return '7' } })
  const [cFrom, setCFrom] = useState(iso(addDays(today, -6))); const [cTo, setCTo] = useState(iso(today))
  const [picked, setPicked] = useState<string[]>([])   // ריק = כל המקורות
  const [hover, setHover] = useState<number | null>(null)
  const pick = (p: Preset) => { setPreset(p); try { localStorage.setItem('home.leads.preset', p) } catch { /* אין אחסון */ } }

  const [from, to] = useMemo<[string, string]>(() => {
    if (preset === 'today') return [iso(today), iso(today)]
    if (preset === '7') return [iso(addDays(today, -6)), iso(today)]
    if (preset === '30') return [iso(addDays(today, -29)), iso(today)]
    if (preset === 'month') return [iso(new Date(today.getFullYear(), today.getMonth(), 1)), iso(today)]
    return cFrom <= cTo ? [cFrom, cTo] : [cTo, cFrom]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, cFrom, cTo, today.getTime()])

  const q = useQuery({
    queryKey: ['leads', 'by-day', from, to, project],
    queryFn: () => api.leadsByDay(new Date(from + 'T00:00:00').toISOString(), new Date(to + 'T23:59:59.999').toISOString(), project || undefined),
  })
  const rows = useMemo(() => q.data ?? [], [q.data])
  const mediaName = (id: string) => (id === NONE ? 'ללא מקור' : lookups.media.find((m) => m.id === id)?.name ?? 'מקור שנמחק')

  // סיכום לפי מקור, על כל התקופה (לא תלוי בסינון, כדי שאפשר יהיה לבחור)
  const bySource = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) m.set(r.media_id ?? NONE, (m.get(r.media_id ?? NONE) ?? 0) + r.leads)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])
  const on = (id: string) => picked.length === 0 || picked.includes(id)
  const total = bySource.filter(([id]) => on(id)).reduce((t, [, n]) => t + n, 0)

  // עמודות: יום, שבוע או חודש, לפי אורך התקופה
  const buckets = useMemo(() => {
    const start = new Date(from + 'T00:00:00'), end = new Date(to + 'T00:00:00')
    const days = Math.round((end.getTime() - start.getTime()) / 864e5) + 1
    const mode = days <= 45 ? 'day' : days <= 200 ? 'week' : 'month'
    const out: { key: string; label: string; title: string; total: number; parts: Map<string, number> }[] = []
    const index = new Map<string, number>()
    const keyOf = (d: Date) => mode === 'day' ? iso(d) : mode === 'month' ? `${d.getFullYear()}-${d.getMonth()}` : String(Math.floor((d.getTime() - start.getTime()) / (7 * 864e5)))
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      const k = keyOf(d)
      if (index.has(k)) continue
      index.set(k, out.length)
      const last = mode === 'week' ? new Date(Math.min(addDays(d, 6).getTime(), end.getTime())) : d
      out.push({
        key: k, total: 0, parts: new Map(),
        label: mode === 'month' ? new Intl.DateTimeFormat('he-IL', { month: 'short' }).format(d) : dayFmt.format(d),
        title: mode === 'day' ? longFmt.format(d) : mode === 'week' ? `${dayFmt.format(d)} עד ${dayFmt.format(last)}` : new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' }).format(d),
      })
    }
    for (const r of rows) {
      const id = r.media_id ?? NONE
      if (!on(id)) continue
      const b = out[index.get(keyOf(new Date(r.day + 'T00:00:00'))) ?? -1]
      if (!b) continue
      b.total += r.leads; b.parts.set(id, (b.parts.get(id) ?? 0) + r.leads)
    }
    return out
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, from, to, picked])
  const max = Math.max(1, ...buckets.map((b) => b.total))
  const step = Math.ceil(buckets.length / 8)
  const hb = hover != null ? buckets[hover] : null

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div>
          <h2 className="text-sm font-bold text-ink">לידים שנכנסו</h2>
          <div className="flex items-baseline gap-2">
            <span className="text-[2rem] font-bold leading-none text-ink">{q.isLoading ? '…' : total.toLocaleString('en-US')}</span>
            <button type="button" className="text-xs text-[#1787b8] hover:underline" onClick={() => nav('/leads')}>לטבלת הלידים</button>
          </div>
        </div>
        <div className="seg mr-auto">
          {presets.map(([k, l]) => <button key={k} type="button" data-on={preset === k} onClick={() => pick(k)}>{l}</button>)}
        </div>
        {preset === 'custom' && (
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="date" aria-label="מתאריך" className="field !w-auto !py-1 text-xs" value={cFrom} max={cTo} onChange={(e) => e.target.value && setCFrom(e.target.value)} />
            <span>עד</span>
            <input type="date" aria-label="עד תאריך" className="field !w-auto !py-1 text-xs" value={cTo} min={cFrom} onChange={(e) => e.target.value && setCTo(e.target.value)} />
          </div>
        )}
      </div>

      {/* מקורות הגעה: לחיצה מסננת, אפשר לבחור כמה */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={picked.length === 0} onClick={() => setPicked([])} className={`rounded-full border px-2.5 py-1 text-xs ${picked.length === 0 ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>כל המקורות</button>
        {bySource.map(([id, n]) => {
          const sel = picked.includes(id)
          return (
            <button key={id} type="button" aria-pressed={sel} title={`${mediaName(id)}: ${n.toLocaleString('en-US')} לידים בתקופה`}
              onClick={() => setPicked(sel ? picked.filter((x) => x !== id) : [...picked, id])}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${sel ? 'border-brand bg-brand-soft text-ink' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: hue(mediaName(id)) }} />{mediaName(id)}<b className="font-semibold text-ink">{n.toLocaleString('en-US')}</b>
            </button>
          )
        })}
        {!q.isLoading && bySource.length === 0 && <span className="text-xs text-slate-500">לא נכנסו לידים בתקופה הזו.</span>}
      </div>

      {/* גרף עמודות. מעבר עם העכבר (או נגיעה) מציג את המספר ואת הפירוט לפי מקור */}
      <div className="relative mt-4" onMouseLeave={() => setHover(null)}>
        <div className="flex h-36 items-end gap-[3px]" role="img" aria-label={`לידים לפי תאריך, סה"כ ${total}`}>
          {buckets.map((b, i) => (
            <button key={b.key} type="button" aria-label={`${b.title}: ${b.total} לידים`} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onClick={() => setHover(i)}
              className="group flex h-full min-w-0 flex-1 flex-col justify-end outline-none">
              {buckets.length <= 16 && b.total > 0 && <span className="mb-0.5 text-center text-[10px] font-semibold text-slate-600">{b.total}</span>}
              <span className={`w-full rounded-t-[3px] transition-colors ${hover === i ? 'bg-ink' : 'bg-brand group-focus-visible:bg-ink'}`} style={{ height: `${b.total ? Math.max(3, (b.total / max) * (buckets.length <= 16 ? 86 : 100)) : 0}%`, minHeight: b.total ? 3 : 1, background: b.total ? undefined : '#e3e7ed' }} />
            </button>
          ))}
        </div>
        <div className="mt-1 flex gap-[3px]" aria-hidden="true">
          {buckets.map((b, i) => <span key={b.key} className="min-w-0 flex-1 whitespace-nowrap text-center text-[10px] text-slate-500">{i % step === 0 ? b.label : ''}</span>)}
        </div>
        {hb && (
          <div className="pointer-events-none absolute bottom-full z-10 mb-1 w-48 rounded-lg border border-line bg-white p-2.5 text-xs shadow-pop"
            style={{ right: `clamp(0px, calc(${((hover! + 0.5) / buckets.length) * 100}% - 6rem), calc(100% - 12rem))` }}>
            <div className="font-semibold text-ink">{hb.title}</div>
            <div className="mb-1 text-[13px]"><b className="text-base text-ink">{hb.total.toLocaleString('en-US')}</b> לידים</div>
            {[...hb.parts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, n]) => (
              <div key={id} className="flex items-center gap-1.5 text-slate-600"><span className="h-2 w-2 shrink-0 rounded-full" style={{ background: hue(mediaName(id)) }} /><span className="truncate">{mediaName(id)}</span><b className="mr-auto font-semibold text-ink">{n}</b></div>
            ))}
            {hb.parts.size > 6 && <div className="text-slate-500">ועוד {hb.parts.size - 6} מקורות</div>}
          </div>
        )}
      </div>
    </section>
  )
}

import { tx, LOCALE, isEn } from '../lib/i18n'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { addDays, startOfDay, toDateInput } from '../lib/util'
import { LeadsDialog } from './DealsDialog'
import { Spinner } from './ui'

type Preset = 'today' | '7' | '30' | 'month' | 'custom'
const presets: [Preset, string][] = [['today', tx('היום')], ['7', tx('7 ימים')], ['30', tx('30 יום')], ['month', tx('החודש')], ['custom', tx('תאריכים')]]
const NONE = 'none'
// צבע קבוע לכל מקור הגעה, לפי סדר הגודל שלו בתקופה. המקורות הקטנים מעבר לפלטה מקבלים אפור
const palette = ['#29abe2', '#8cc63f', '#f5a623', '#a763c9', '#ed1e79', '#1b75bc', '#12a89d', '#e2574c', '#7a8f2a', '#5b5fe3']
const dayFmt = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'numeric' })
const longFmt = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' })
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
  const [hoverSrc, setHoverSrc] = useState<string | null>(null)
  const [open, setOpen] = useState<{ title: string; from: string; to: string } | null>(null)   // העמודה שנפתחה לרשימת הלידים
  const [tapped, setTapped] = useState<number | null>(null)   // במגע: הקשה ראשונה מציגה מספרים, שנייה פותחת את הרשימה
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
  const mediaName = (id: string) => (id === NONE ? tx('ללא מקור') : lookups.media.find((m) => m.id === id)?.name ?? tx('מקור שנמחק'))

  // סיכום לפי מקור, על כל התקופה (לא תלוי בסינון, כדי שאפשר יהיה לבחור)
  const bySource = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) m.set(r.media_id ?? NONE, (m.get(r.media_id ?? NONE) ?? 0) + r.leads)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])
  const colorOf = (id: string) => { const i = bySource.findIndex(([x]) => x === id); return i >= 0 && i < palette.length ? palette[i] : '#aab4bf' }
  const on = (id: string) => picked.length === 0 || picked.includes(id)
  const total = bySource.filter(([id]) => on(id)).reduce((t, [, n]) => t + n, 0)

  // עמודות: יום, שבוע או חודש, לפי אורך התקופה
  const buckets = useMemo(() => {
    const start = new Date(from + 'T00:00:00'), end = new Date(to + 'T00:00:00')
    const days = Math.round((end.getTime() - start.getTime()) / 864e5) + 1
    const mode = days <= 45 ? 'day' : days <= 200 ? 'week' : 'month'
    const out: { key: string; label: string; title: string; total: number; parts: Map<string, number>; from: string; to: string }[] = []
    const index = new Map<string, number>()
    const keyOf = (d: Date) => mode === 'day' ? iso(d) : mode === 'month' ? `${d.getFullYear()}-${d.getMonth()}` : String(Math.floor((d.getTime() - start.getTime()) / (7 * 864e5)))
    for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
      const k = keyOf(d)
      if (index.has(k)) continue
      index.set(k, out.length)
      const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0)
      const last = mode === 'day' ? d : new Date(Math.min((mode === 'week' ? addDays(d, 6) : monthEnd).getTime(), end.getTime()))
      out.push({
        key: k, total: 0, parts: new Map(), from: iso(d), to: iso(last),
        label: mode === 'month' ? new Intl.DateTimeFormat(LOCALE, { month: 'short' }).format(d) : dayFmt.format(d),
        title: mode === 'day' ? longFmt.format(d) : mode === 'week' ? tx('{0} עד {1}', dayFmt.format(d), dayFmt.format(last)) : new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' }).format(d),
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
          <h2 className="text-sm font-bold text-ink">{tx('לידים שנכנסו')}</h2>
          <div className="flex items-baseline gap-2">
            <span className="text-[2rem] font-bold leading-none text-ink">{q.isLoading ? '…' : total.toLocaleString('en-US')}</span>
            <button type="button" className="text-xs text-[#1787b8] hover:underline" onClick={() => nav('/leads')}>{tx('לטבלת הלידים')}</button>
          </div>
        </div>
        <div className="seg ms-auto">
          {presets.map(([k, l]) => <button key={k} type="button" data-on={preset === k} onClick={() => pick(k)}>{l}</button>)}
        </div>
        {preset === 'custom' && (
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <input type="date" aria-label={tx('מתאריך')} className="field !w-auto !py-1 text-xs" value={cFrom} max={cTo} onChange={(e) => e.target.value && setCFrom(e.target.value)} />
            <span>{tx('עד')}</span>
            <input type="date" aria-label={tx('עד תאריך')} className="field !w-auto !py-1 text-xs" value={cTo} min={cFrom} onChange={(e) => e.target.value && setCTo(e.target.value)} />
          </div>
        )}
      </div>

      {/* מקורות הגעה: לחיצה מסננת, אפשר לבחור כמה */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <button type="button" aria-pressed={picked.length === 0} onClick={() => setPicked([])} className={`rounded-full border px-2.5 py-1 text-xs ${picked.length === 0 ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>{tx('כל המקורות')}</button>
        {bySource.map(([id, n]) => {
          const sel = picked.includes(id)
          return (
            <button key={id} type="button" aria-pressed={sel} title={tx('{0}: {1} לידים בתקופה', mediaName(id), n.toLocaleString('en-US'))}
              onClick={() => setPicked(sel ? picked.filter((x) => x !== id) : [...picked, id])}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${sel ? 'border-brand bg-brand-soft text-ink' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: colorOf(id) }} />{mediaName(id)}<b className="font-semibold text-ink">{n.toLocaleString('en-US')}</b>
            </button>
          )
        })}
        {!q.isLoading && bySource.length === 0 && <span className="text-xs text-slate-500">{tx('לא נכנסו לידים בתקופה הזו.')}</span>}
      </div>

      {/* גרף עמודות מוערמות: כל צבע הוא מקור הגעה. מעבר עם העכבר (או נגיעה) מציג את המספרים לפי מקור */}
      <div className="relative mt-4" dir="ltr" onPointerLeave={(e) => { if (e.pointerType === 'mouse') { setHover(null); setHoverSrc(null) } }}>
        <div className="relative h-40">
          {[1, 0.5].map((f) => (
            <div key={f} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#e3e7ed]" style={{ bottom: `${f * 88}%` }}>
              <span className="absolute -top-2 left-0 bg-white pr-1 text-[10px] text-slate-400">{Math.round(max * f)}</span>
            </div>
          ))}
          <div className="absolute inset-0 flex items-end justify-around gap-[3px] border-b border-[#cfd6de]" role="img" aria-label={tx('לידים לפי תאריך ומקור הגעה, סה"כ {0}', total)}>
            {buckets.map((b, i) => {
              const parts = [...b.parts.entries()].sort((x, y) => bySource.findIndex(([k]) => k === x[0]) - bySource.findIndex(([k]) => k === y[0]))
              return (
                <button key={b.key} type="button" aria-label={tx('{0}: {1} לידים', b.title, b.total)} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)}
                  onClick={(e) => {
                    setHover(i)
                    if (!b.total) return
                    // במגע אין מעבר עכבר: ההקשה הראשונה מציגה את המספרים, השנייה פותחת את הרשימה
                    if ((e.nativeEvent as PointerEvent).pointerType === 'touch' && tapped !== i) { setTapped(i); return }
                    setOpen({ title: b.title, from: b.from, to: b.to })
                  }}
                  className={`flex h-full min-w-0 max-w-[72px] flex-1 flex-col justify-end outline-none ${b.total ? 'cursor-pointer' : 'cursor-default'}`}>
                  {buckets.length <= 16 && b.total > 0 && <span className="mb-1 text-center text-[11px] font-semibold text-[#3a454e]">{b.total}</span>}
                  <span className={`flex w-full flex-col-reverse overflow-hidden rounded-t-[5px] transition-opacity ${hover != null && hover !== i ? 'opacity-45' : ''}`} style={{ height: `${b.total ? Math.max(3, (b.total / max) * 88) : 0}%`, minHeight: b.total ? 4 : 0 }}>
                    {parts.map(([id, n]) => (
                      <span key={id} onMouseEnter={() => setHoverSrc(id)} onMouseLeave={() => setHoverSrc(null)} className="block w-full border-t border-white/70 first:border-t-0" style={{ flexGrow: n, flexBasis: 0, background: colorOf(id), filter: hover === i && hoverSrc === id ? 'brightness(0.86)' : undefined }} />
                    ))}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="mt-1 flex justify-around gap-[3px]" aria-hidden="true">
          {buckets.map((b, i) => <span key={b.key} className="min-w-0 max-w-[72px] flex-1 whitespace-nowrap text-center text-[10px] text-slate-500">{i % step === 0 ? b.label : ''}</span>)}
        </div>
        {hb && (
          <div className="pointer-events-none absolute bottom-full z-10 mb-1 w-56 rounded-lg border border-line bg-white p-2.5 text-xs shadow-pop" dir={isEn ? 'ltr' : 'rtl'}
            style={{ insetInlineStart: `clamp(0px, calc(${((hover! + 0.5) / buckets.length) * 100}% - 7rem), calc(100% - 14rem))` }}>
            <div className="font-semibold text-ink">{hb.title}</div>
            <div className="mb-1 text-[13px]"><b className="text-base text-ink">{hb.total.toLocaleString('en-US')}</b> {tx('לידים')}</div>
            {[...hb.parts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => (
              <div key={id} className={`flex items-center gap-1.5 rounded px-1 ${hoverSrc === id ? 'bg-[#f1f4f8] font-semibold text-ink' : 'text-slate-600'}`}><span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: colorOf(id) }} /><span className="truncate">{mediaName(id)}</span><b className="ms-auto font-semibold text-ink">{n}</b><span className="w-8 text-end text-[10px] text-slate-400">{Math.round((n / Math.max(1, hb.total)) * 100)}%</span></div>
            ))}
            {hb.parts.size > 8 && <div className="px-1 text-slate-500">{tx('ועוד')} {hb.parts.size - 8} {tx('מקורות')}</div>}
            {hb.total > 0 && <div className="mt-1.5 border-t border-line px-1 pt-1.5 text-[11px] text-[#1787b8]">{tapped === hover ? tx('הקשה נוספת מציגה מי הלידים') : tx('לחיצה מציגה מי הלידים')}</div>}
          </div>
        )}
      </div>
      {open && <BucketLeads {...open} picked={picked} sources={picked.map(mediaName)} onClose={() => { setOpen(null); setTapped(null) }} />}
    </section>
  )
}

/** הלידים שמאחורי עמודה בגרף: שמות, טלפון, מקור, נציג וסטטוס. לחיצה על שורה פותחת את כרטיס המתעניין */
function BucketLeads({ title, from, to, picked, sources, onClose }: { title: string; from: string; to: string; picked: string[]; sources: string[]; onClose: () => void }) {
  const q = useQuery({
    queryKey: ['leads', 'home-bucket', from, to],
    queryFn: () => api.listLeads({ page: 0, pageSize: 1000, from: new Date(from + 'T00:00:00').toISOString(), to: new Date(to + 'T23:59:59.999').toISOString() }),
  })
  if (q.isLoading) return <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/30"><Spinner /></div>
  const leads = (q.data?.rows ?? []).filter((l) => picked.length === 0 || picked.includes(l.media_id ?? NONE))
  const sub = sources.length ? tx('{0} לידים, {1}', leads.length, sources.length <= 2 ? tx('מקור: {0}', sources.join(', ')) : tx('{0} מקורות שנבחרו', sources.length)) : undefined
  return <LeadsDialog title={tx('לידים שנכנסו: {0}', title)} sub={sub} leads={leads} onClose={onClose} />
}

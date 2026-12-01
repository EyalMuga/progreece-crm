import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { tx } from '../lib/i18n'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { downloadCsv, fmtDate } from '../lib/util'
import type { ConvRow } from '../lib/types'
import { Shell } from './DealsDialog'
import { Btn, ContactLink, Empty, ErrorNote, Spinner } from './ui'

const DAY = 864e5
const days = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / DAY
/** טווחי הימים של ההתפלגות: [תווית, עד כמה ימים (לא כולל)] */
const timeBuckets: [string, number][] = [
  [tx('אותו יום'), 1], [tx('1 עד 3 ימים'), 4], [tx('4 עד 7 ימים'), 8], [tx('8 עד 14 ימים'), 15], [tx('15 עד 30 יום'), 31],
  [tx('חודש עד חודשיים'), 61], [tx('2 עד 3 חודשים'), 91], [tx('3 עד 6 חודשים'), 181], [tx('חצי שנה עד שנה'), 366], [tx('מעל שנה'), Infinity],
]
const fmtDays = (d: number | null) => (d == null ? '—' : d < 1 ? tx('פחות מיום') : d < 60 ? tx('{0} ימים', Math.round(d)) : d < 730 ? tx('{0} חודשים', (d / 30.4).toFixed(1)) : tx('{0} שנים', (d / 365).toFixed(1)))
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const avg = (a: number[]) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null)
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')

type Item = { r: ConvRow; toMeet: number | null; meetToWon: number | null; toWon: number | null }
type Group = { label: string; items: Item[] }
type Open = { title: string; items: Item[] }

/** זמני המרה: כמה זמן עובר מהכניסה למערכת עד פגישה ועד רכישה, וכמה פגישות ופניות יש בדרך */
export default function ConversionTimes({ from, to, reps }: { from: string; to: string; reps?: string[] }) {
  const { lookups, userName } = useApp()
  const q = useQuery({ queryKey: ['contacts', 'conversion-times', from, to, reps], queryFn: () => api.conversionTimes(from, to, reps?.length ? reps : undefined) })
  const [open, setOpen] = useState<Open | null>(null)
  const [by, setBy] = useState<'media' | 'rep'>('media')

  const d = useMemo(() => {
    const inR = (x: string | null) => !!x && x >= from && x <= to
    const all: Item[] = (q.data ?? []).map((r) => ({
      r,
      toMeet: r.first_meet && r.first_meet >= r.entered ? days(r.entered, r.first_meet) : null,
      meetToWon: r.first_meet && r.first_won && r.first_won >= r.first_meet ? days(r.first_meet, r.first_won) : null,
      toWon: r.first_won && r.first_won >= r.entered ? days(r.entered, r.first_won) : null,
    }))
    const met = all.filter((i) => inR(i.r.first_meet))     // נפגשו לראשונה בתקופה
    const won = all.filter((i) => inR(i.r.first_won))      // רכשו לראשונה בתקופה
    return {
      met, won,
      metOk: met.filter((i) => i.toMeet != null), wonOk: won.filter((i) => i.toWon != null), wonAfterMeet: won.filter((i) => i.meetToWon != null),
      wonBeforeEntry: won.filter((i) => i.toWon == null), wonNoMeet: won.filter((i) => !i.r.first_meet), wonBeforeMeet: won.filter((i) => i.r.first_meet && i.meetToWon == null),
    }
  }, [q.data, from, to])

  if (q.error != null) return <ErrorNote error={q.error} />
  if (q.isLoading) return <Spinner />
  if (!d.met.length && !d.won.length) return <div className="card"><Empty title={tx('אין פגישות ראשונות או רכישות בתקופה שנבחרה')} hint={tx('הדוח הזה עובד הכי טוב על תקופה ארוכה: שנה, או "כל הזמן".')} /></div>

  const byTime = (items: Item[], get: (i: Item) => number): Group[] => timeBuckets.map(([label, lt], k) => ({ label, items: items.filter((i) => get(i) < lt && get(i) >= (k ? timeBuckets[k - 1][1] : 0)) }))
  const byCount = (items: Item[], get: (i: Item) => number, labels: string[], start: number): Group[] => labels.map((label, k) => ({ label, items: items.filter((i) => (k === labels.length - 1 ? get(i) >= start + k : get(i) === start + k)) }))
  const mediaName = (id: string | null) => lookups.media.find((m) => m.id === id)?.name ?? tx('ללא מקור')
  const keyOf = (i: Item) => (by === 'media' ? mediaName(i.r.media_id) : userName(i.r.owner_id) || tx('לא משויך'))
  const groups = [...new Set([...d.met, ...d.won].map(keyOf))].map((k) => {
    const met = d.metOk.filter((i) => keyOf(i) === k), won = d.wonOk.filter((i) => keyOf(i) === k), wm = d.wonAfterMeet.filter((i) => keyOf(i) === k), allWon = d.won.filter((i) => keyOf(i) === k)
    return { k, met, won, wm, allWon }
  }).sort((a, b) => b.met.length + b.won.length * 3 - (a.met.length + a.won.length * 3))

  const tile = (label: string, items: Item[], get: (i: Item) => number, sub: string) => {
    const v = items.map(get)
    return (
      <button type="button" onClick={() => setOpen({ title: label, items })} title={tx('לחיצה מציגה את הרשימה')} className="card p-4 text-start hover:ring-1 hover:ring-brand">
        <div className="text-xs text-slate-500">{label}</div>
        <div className="mt-1.5 text-[1.7rem] font-bold leading-none text-ink">{fmtDays(median(v))}</div>
        <div className="mt-1.5 text-xs text-slate-500">{tx('חציון')} · {tx('ממוצע {0}', fmtDays(avg(v)))}</div>
        <div className="mt-0.5 text-xs text-slate-400">{sub}</div>
      </button>
    )
  }
  const num = (label: string, n: number, items: Item[]) => (n ? <button className="rounded px-1.5 text-brand underline decoration-dotted underline-offset-4 hover:bg-brand-soft" title={tx('לחיצה מציגה את הרשימה')} onClick={() => setOpen({ title: label, items })}>{n}</button> : <>0</>)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {tile(tx('מכניסה למערכת עד פגישה ראשונה'), d.metOk, (i) => i.toMeet!, tx('{0} מתעניינים שנפגשו לראשונה בתקופה', d.metOk.length))}
        {tile(tx('מפגישה ראשונה עד רכישה'), d.wonAfterMeet, (i) => i.meetToWon!, tx('{0} רוכשים שנפגשו לפני הרכישה', d.wonAfterMeet.length))}
        {tile(tx('מכניסה למערכת עד רכישה'), d.wonOk, (i) => i.toWon!, tx('{0} רוכשים בתקופה', d.wonOk.length))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Dist title={tx('תוך כמה זמן מגיעים לפגישה')} note={tx('מהכניסה למערכת עד הפגישה הראשונה. לפי פגישות ראשונות שהתקיימו בתקופה.')} groups={byTime(d.metOk, (i) => i.toMeet!)} color="#29abe2" cumulative onOpen={setOpen} />
        <Dist title={tx('תוך כמה זמן רוכשים אחרי הפגישה')} note={tx('מהפגישה הראשונה עד הרכישה. לפי רכישות בתקופה.')} groups={byTime(d.wonAfterMeet, (i) => i.meetToWon!)} color="#8cc63f" cumulative onOpen={setOpen} />
        <Dist title={tx('תוך כמה זמן רוכשים מהכניסה למערכת')} note={tx('מהכניסה למערכת עד הרכישה הראשונה. לפי רכישות בתקופה.')} groups={byTime(d.wonOk, (i) => i.toWon!)} color="#a763c9" cumulative onOpen={setOpen} />
        <Dist title={tx('כמה פגישות היו עד הרכישה')} note={tx('פגישות שהתקיימו עד מועד הרכישה, לכל רוכש בתקופה.')} groups={byCount(d.won, (i) => i.r.meets, [tx('בלי פגישה'), tx('פגישה אחת'), tx('2 פגישות'), tx('3 פגישות'), tx('4 פגישות ויותר')], 0)} color="#f5a623" onOpen={setOpen} />
        <Dist title={tx('כמה פעמים השאירו פרטים עד הפגישה')} note={tx('מספר הלידים של המתעניין עד הפגישה הראשונה שלו.')} groups={byCount(d.met.filter((i) => i.r.leads_to_meet > 0), (i) => i.r.leads_to_meet, [tx('פעם אחת'), tx('פעמיים'), tx('3 פעמים'), tx('4 פעמים ויותר')], 1)} color="#1b75bc" onOpen={setOpen} />
        <Dist title={tx('כמה פעמים השאירו פרטים עד הרכישה')} note={tx('מספר הלידים של המתעניין עד הרכישה הראשונה שלו.')} groups={byCount(d.won.filter((i) => i.r.leads_to_won > 0), (i) => i.r.leads_to_won, [tx('פעם אחת'), tx('פעמיים'), tx('3 פעמים'), tx('4 פעמים ויותר')], 1)} color="#12a89d" onOpen={setOpen} />
      </div>

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <h2 className="text-[1.05rem] font-semibold text-[#2f3a43]">{tx('זמנים לפי')}</h2>
          <div className="seg"><button data-on={by === 'media'} onClick={() => setBy('media')}>{tx('מקור הגעה')}</button><button data-on={by === 'rep'} onClick={() => setBy('rep')}>{tx('איש מכירות')}</button></div>
        </div>
        <div className="overflow-x-auto">
          <table className="tbl tbl-center w-full text-[13px]">
            <thead><tr>{[by === 'media' ? tx('מקור הגעה') : tx('איש מכירות'), tx('פגישות ראשונות'), tx('חציון עד פגישה'), tx('רכישות'), tx('חציון מפגישה לרכישה'), tx('חציון עד רכישה'), tx('ממוצע פגישות לרכישה')].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{groups.slice(0, 25).map((g) => (
              <tr key={g.k}><td className="font-medium !text-ink">{g.k}</td>
                <td>{num(tx('פגישות ראשונות: {0}', g.k), g.met.length, g.met)}</td><td>{fmtDays(median(g.met.map((i) => i.toMeet!)))}</td>
                <td>{num(tx('רכישות: {0}', g.k), g.allWon.length, g.allWon)}</td><td>{fmtDays(median(g.wm.map((i) => i.meetToWon!)))}</td><td>{fmtDays(median(g.won.map((i) => i.toWon!)))}</td>
                <td>{g.allWon.length ? (g.allWon.reduce((t, i) => t + i.r.meets, 0) / g.allWon.length).toFixed(1) : '—'}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      {(d.wonBeforeEntry.length > 0 || d.wonNoMeet.length > 0 || d.wonBeforeMeet.length > 0) && (
        <p className="text-xs leading-relaxed text-slate-500">
          {tx('מה לא נכנס לחישוב הזמנים:')}{' '}
          {d.wonBeforeEntry.length > 0 && <>{num(tx('רכשו לפני שנרשמו במערכת'), d.wonBeforeEntry.length, d.wonBeforeEntry)} {tx('רכשו לפני שנרשמו במערכת (למשל רכישות ישנות שהוזנו בדיעבד).')}{' '}</>}
          {d.wonNoMeet.length > 0 && <>{num(tx('רכשו בלי פגישה רשומה'), d.wonNoMeet.length, d.wonNoMeet)} {tx('רכשו בלי פגישה רשומה.')}{' '}</>}
          {d.wonBeforeMeet.length > 0 && <>{num(tx('הפגישה הראשונה נרשמה אחרי הרכישה'), d.wonBeforeMeet.length, d.wonBeforeMeet)} {tx('שהפגישה הראשונה שלהם נרשמה אחרי הרכישה.')}</>}
        </p>
      )}
      {open && <ListDialog {...open} onClose={() => setOpen(null)} />}
    </div>
  )
}

/** התפלגות: שורה לכל טווח, עם כמות, אחוז ואחוז מצטבר. לחיצה על שורה מציגה מי בה */
function Dist({ title, note, groups, color, cumulative, onOpen }: { title: string; note: string; groups: Group[]; color: string; cumulative?: boolean; onOpen: (o: Open) => void }) {
  const total = groups.reduce((t, g) => t + g.items.length, 0)
  const max = Math.max(1, ...groups.map((g) => g.items.length))
  let run = 0
  return (
    <section className="card p-4">
      <h2 className="text-[1.05rem] font-semibold text-[#2f3a43]">{title}</h2>
      <p className="mb-3 text-xs text-slate-500">{note} {tx('סה"כ {0}.', total)}</p>
      {total === 0 ? <p className="py-6 text-center text-sm text-slate-400">{tx('אין נתונים בתקופה שנבחרה')}</p> : (
        <ul className="space-y-1">
          {groups.map((g) => {
            run += g.items.length
            const n = g.items.length
            return (
              <li key={g.label}>
                <button type="button" disabled={!n} onClick={() => onOpen({ title: `${title}: ${g.label}`, items: g.items })} title={n ? tx('לחיצה מציגה את הרשימה') : undefined}
                  className="grid w-full grid-cols-[7.5rem_1fr_2.4rem_2.6rem_auto] items-center gap-2 rounded px-1 py-1 text-start text-[13px] enabled:hover:bg-[#f1f6fb] disabled:opacity-60">
                  <span className="truncate text-slate-700">{g.label}</span>
                  <span className="h-3.5 overflow-hidden rounded-[3px] bg-slate-100"><span className="block h-full rounded-[3px]" style={{ width: `${(n / max) * 100}%`, background: color }} /></span>
                  <b className="num text-end font-semibold text-ink">{n}</b>
                  <span className="num text-end text-slate-500">{pct(n, total)}</span>
                  {cumulative && <span className="num w-[5.2rem] text-end text-[11px] text-slate-400" title={tx('אחוז מצטבר: כמה הגיעו עד הטווח הזה')}>{tx('מצטבר {0}', pct(run, total))}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** מי המתעניינים שמאחורי מספר בדוח, עם המועדים שלהם וקישור לתיק */
function ListDialog({ title, items, onClose }: Open & { onClose: () => void }) {
  const { lookups, userName, openContact } = useApp()
  const media = (i: Item) => lookups.media.find((m) => m.id === i.r.media_id)?.name ?? ''
  const d = (n: number | null) => (n == null ? '' : n < 1 ? '0' : String(Math.round(n)))
  const rows = [...items].sort((a, b) => (b.r.first_won ?? b.r.first_meet ?? '').localeCompare(a.r.first_won ?? a.r.first_meet ?? ''))
  const head = [tx('שם המתעניין'), tx('טלפון'), tx('מקור הגעה'), tx('איש מכירות'), tx('נכנס למערכת'), tx('פגישה ראשונה'), tx('רכישה'), tx('ימים עד פגישה'), tx('ימים מפגישה לרכישה'), tx('ימים עד רכישה'), tx('פגישות')]
  const cells = (i: Item) => [i.r.name, i.r.phone ?? '', media(i), userName(i.r.owner_id), fmtDate(i.r.entered), fmtDate(i.r.first_meet), fmtDate(i.r.first_won), d(i.toMeet), d(i.meetToWon), d(i.toWon), i.r.meets]
  return (
    <Shell title={title} sub={tx('{0} מתעניינים', rows.length)} onClose={onClose} tools={<Btn size="sm" onClick={() => downloadCsv(`${title}.csv`, [head, ...rows.map(cells)])}><Download size={14} />Excel</Btn>}>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="tbl tbl-center w-full text-[13px]">
          <thead className="sticky top-0"><tr><th>#</th>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((i, k) => (
            <tr key={i.r.id} className="cursor-pointer" onClick={() => openContact(i.r.id)}><td className="!text-slate-400">{k + 1}</td>
              <td><ContactLink id={i.r.id} onOpen={openContact} className="font-semibold text-ink">{i.r.name || tx('ללא שם')}</ContactLink></td>
              {cells(i).slice(1).map((c, j) => <td key={j} className={j === 0 || j >= 3 ? 'num' : ''}>{c}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </Shell>
  )
}

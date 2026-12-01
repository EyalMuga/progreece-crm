import { tx, txData } from '../lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { Download, Search, X } from 'lucide-react'
import { useApp } from '../lib/store'
import type { Activity, LeadRow, Opportunity } from '../lib/types'
import { downloadCsv, fmtDate, fmtDateTime, leadStatusLabel } from '../lib/util'
import { money } from './charts'
import { Btn, ContactLink, Empty } from './ui'

const net = (o: Opportunity) => (o.price ?? 0) - (o.discount ?? 0)
const stLabel: Record<Opportunity['status'], string> = { open: tx('פתוחה'), won: tx('רכש'), lost: tx('הפסד'), cancelled: tx('בוטלה') }
const stTone: Record<Opportunity['status'], string> = { open: 'bg-[#e6f5fc] text-[#1787b8]', won: 'bg-[#eff8e2] text-[#4f8212]', lost: 'bg-slate-100 text-slate-600', cancelled: 'bg-[#fde6f0] text-alert' }
export const productsOf = (o: Opportunity) => {
  const items = (o.custom?.items ?? []).map((i) => i.product).filter(Boolean)
  return items.length ? items.join(', ') : o.custom?.products ?? [o.project_name, o.unit_number].filter(Boolean).join(' · ')
}
/** סכום לפי מטבע: עסקאות באירו ובשקל לא מחוברות זו לזו */
export function sumByCur(list: Opportunity[]) {
  const m: Record<string, number> = {}
  for (const o of list) m[o.currency] = (m[o.currency] ?? 0) + net(o)
  return m
}
export const moneyAll = (m: Record<string, number>, empty = '€0') => Object.entries(m).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([c, n]) => money(n, c)).join(' + ') || empty

export function Shell({ title, sub, onClose, children, tools }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode; tools?: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && document.querySelectorAll('[role=dialog][aria-modal=true]:not([data-list])').length === 0 && onClose()
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-ink/45 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" data-list aria-label={title} className="anim-pop flex max-h-[94dvh] w-full flex-col rounded-t-2xl bg-white shadow-pop sm:max-w-[1180px] sm:rounded-2xl">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <div className="min-w-0"><h2 className="text-[1.2rem] font-semibold text-[#2f3a43]">{title}</h2>{sub && <div className="text-xs text-slate-500">{sub}</div>}</div>
          <div className="ms-auto flex items-center gap-2">{tools}<button onClick={onClose} aria-label={tx('סגירה')} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
        </div>
        {children}
      </div>
    </div>
  )
}

/** חלון פנימי עם רשימת הזדמנויות / עסקאות: מי, מה, כמה ומתי, עם סיכומים, חיפוש וייצוא */
export function DealsDialog({ title, sub, opps, onClose }: { title: string; sub?: string; opps: Opportunity[]; onClose: () => void }) {
  const { userName, openContact, openOpportunity } = useApp()
  const [q, setQ] = useState(''); const [group, setGroup] = useState<'none' | 'project' | 'owner' | 'month'>('none')
  const [sort, setSort] = useState<{ k: 'date' | 'amount' | 'name'; d: 1 | -1 }>({ k: 'date', d: -1 })
  const dateOf = (o: Opportunity) => o.closed_at ?? o.created_at
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    const f = opps.filter((o) => !s || [o.contact_name, productsOf(o), userName(o.owner_id), o.contact_phone].some((x) => (x ?? '').toLowerCase().includes(s)))
    return f.sort((a, b) => sort.d * (sort.k === 'amount' ? net(a) - net(b) : sort.k === 'name' ? (a.contact_name ?? '').localeCompare(b.contact_name ?? '', 'he') : dateOf(a) < dateOf(b) ? -1 : 1))
  }, [opps, q, sort, userName])
  const total = sumByCur(rows); const paid = rows.reduce((t, o) => t + (o.custom?.paid ?? 0), 0)
  const keyOf = (o: Opportunity) => group === 'project' ? o.project_name ?? tx('ללא פרויקט') : group === 'owner' ? userName(o.owner_id) || tx('לא משויך') : dateOf(o).slice(0, 7).split('-').reverse().join('/')
  const groups = group === 'none' ? [['', rows] as [string, Opportunity[]]] : [...rows.reduce((m, o) => m.set(keyOf(o), [...(m.get(keyOf(o)) ?? []), o]), new Map<string, Opportunity[]>())].sort((a, b) => (group === 'month' ? 0 : b[1].length - a[1].length))
  const byProject = [...rows.reduce((m, o) => m.set(o.project_name ?? tx('ללא פרויקט'), (m.get(o.project_name ?? tx('ללא פרויקט')) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, 6)
  const th = (label: string, k?: 'date' | 'amount' | 'name') => <th className={k ? 'cursor-pointer select-none' : ''} onClick={() => k && setSort({ k, d: sort.k === k ? (sort.d === 1 ? -1 : 1) : -1 })}>{label}{k && sort.k === k ? (sort.d === 1 ? ' ▲' : ' ▼') : ''}</th>
  const csv = () => downloadCsv(`${title}.csv`, [[tx('שם המתעניין'), tx('טלפון'), tx('תאריך הצעה'), tx('תאריך סטטוס'), tx('איש מכירות'), tx('סטטוס'), tx('מוצרים'), tx('סכום'), tx('מטבע'), tx('שולם'), tx('צפי לסגירה')],
    ...rows.map((o) => [o.contact_name ?? '', o.contact_phone ?? '', fmtDate(o.created_at), o.closed_at ? fmtDate(o.closed_at) : '', userName(o.owner_id), o.custom?.status_label ?? stLabel[o.status], productsOf(o), net(o), o.currency, o.custom?.paid ?? '', o.expected_close ? fmtDate(o.expected_close) : ''])])
  return (
    <Shell title={title} sub={sub} onClose={onClose} tools={<Btn size="sm" onClick={csv}><Download size={14} />Excel</Btn>}>
      <div className="grid gap-3 border-b border-line bg-[#f7f8fc] px-5 py-3 sm:grid-cols-4">
        {([[tx('עסקאות / הזדמנויות'), String(rows.length)], [tx('סכום כולל'), moneyAll(total)], [tx('ממוצע לעסקה'), moneyAll(Object.fromEntries(Object.entries(total).map(([c, n]) => [c, n / Math.max(1, rows.filter((o) => o.currency === c).length)])))], [tx('שולם עד כה'), paid ? Math.round(paid).toLocaleString('en-US') : '—']] as [string, string][]).map(([l, v]) => (
          <div key={l} className="rounded-lg bg-white px-3 py-2 shadow-card"><div className="text-[11px] text-slate-500">{l}</div><div className="num text-[1.05rem] font-semibold text-ink">{v}</div></div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-5 py-2.5">
        <label className="relative"><Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field !w-56 !py-1.5 !ps-8 text-xs" placeholder={tx('שם, מוצר או איש מכירות')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="seg text-xs">{([['none', tx('רשימה')], ['month', tx('לפי חודש')], ['project', tx('לפי פרויקט')], ['owner', tx('לפי איש מכירות')]] as const).map(([k, l]) => <button key={k} data-on={group === k} onClick={() => setGroup(k)}>{l}</button>)}</div>
        <div className="ms-auto flex flex-wrap gap-1.5">{byProject.map(([p, n]) => <button key={p} onClick={() => setQ(q === p ? '' : p)} className={`rounded-full border px-2 py-0.5 text-[11px] ${q === p ? 'border-brand bg-brand-soft text-brand' : 'border-line text-slate-600 hover:border-slate-400'}`}>{p} · {n}</button>)}</div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? <Empty title={tx('אין רשומות להצגה')} /> : (
          <table className="tbl tbl-center w-full text-[13px]">
            <thead className="sticky top-0 z-10"><tr><th>#</th>{th(tx('שם המתעניין'), 'name')}{th(tx('תאריך הצעה'))}{th(tx('תאריך סטטוס'), 'date')}{th(tx('איש מכירות'))}{th(tx('סטטוס'))}{th(tx('מוצרים'))}{th(tx('סכום'), 'amount')}{th(tx('שולם'))}{th(tx('צפי לסגירה'))}</tr></thead>
            <tbody>
              {groups.map(([g, list]) => [
                g && <tr key={'g' + g}><td colSpan={10} className="!bg-[#eef1f7] !text-start !font-semibold !text-ink">{g} <span className="font-normal text-slate-500">· {list.length} · {moneyAll(sumByCur(list))}</span></td></tr>,
                ...list.map((o, i) => (
                  <tr key={o.id} className="cursor-pointer" onClick={() => openOpportunity({ opp: o })}>
                    <td className="!text-slate-400">{i + 1}</td>
                    <td><ContactLink id={o.contact_id} onOpen={openContact} className="font-semibold text-ink">{o.contact_name || tx('ללא שם')}</ContactLink></td>
                    <td className="num">{fmtDate(o.created_at)}</td>
                    <td className="num">{o.closed_at ? fmtDate(o.closed_at) : ''}</td>
                    <td>{userName(o.owner_id)}</td>
                    <td><span className={`rounded px-1.5 py-0.5 text-[12px] ${stTone[o.status]}`}>{o.custom?.status_label ?? stLabel[o.status]}</span></td>
                    <td className="!whitespace-normal">{productsOf(o) || '—'}</td>
                    <td className="num font-semibold text-ink">{money(net(o), o.currency)}</td>
                    <td className="num">{o.custom?.paid ? money(o.custom.paid, o.custom.paid_currency ?? o.currency) : ''}</td>
                    <td className="num">{o.expected_close ? fmtDate(o.expected_close).slice(3) : ''}</td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        )}
      </div>
    </Shell>
  )
}

/** חלון פנימי עם רשימת פגישות: עם מי, מתי, מי הנציג ומה הסטטוס */
export function MeetingsDialog({ title, sub, meetings, onClose }: { title: string; sub?: string; meetings: Activity[]; onClose: () => void }) {
  const { userName, openContact } = useApp()
  const st: Record<string, string> = { open: tx('מתוכננת'), done: tx('התקיימה'), cancelled: tx('בוטלה') }
  const rows = [...meetings].sort((a, b) => ((a.start_at ?? '') < (b.start_at ?? '') ? 1 : -1))
  return (
    <Shell title={title} sub={sub} onClose={onClose} tools={<Btn size="sm" onClick={() => downloadCsv(`${title}.csv`, [[tx('שם המתעניין'), tx('טלפון'), tx('מועד'), tx('נציג'), tx('סטטוס'), tx('נושא')], ...rows.map((m) => [m.contact_name ?? '', m.contact_phone ?? '', fmtDateTime(m.start_at), userName(m.owner_id), st[m.status] ?? m.status, m.subject ?? m.body ?? ''])])}><Download size={14} />Excel</Btn>}>
      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? <Empty title={tx('אין פגישות להצגה')} /> : (
          <table className="tbl tbl-center w-full text-[13px]">
            <thead className="sticky top-0"><tr><th>#</th><th>{tx('שם המתעניין')}</th><th>{tx('טלפון')}</th><th>{tx('מועד')}</th><th>{tx('נציג')}</th><th>{tx('סטטוס')}</th><th>{tx('נושא / תוכן')}</th></tr></thead>
            <tbody>{rows.map((m, i) => (
              <tr key={m.id}><td className="!text-slate-400">{i + 1}</td>
                <td>{m.contact_id ? <ContactLink id={m.contact_id} onOpen={openContact} className="font-semibold text-ink">{m.contact_name || tx('ללא שם')}</ContactLink> : m.contact_name}</td>
                <td className="num">{m.contact_phone}</td><td className="num">{fmtDateTime(m.start_at)}</td><td>{userName(m.owner_id)}</td><td>{st[m.status] ?? m.status}</td>
                <td className="!whitespace-normal !text-start">{txData(m.subject) || m.body}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </Shell>
  )
}

/** חלון פנימי עם רשימת לידים: מי הם, מאיפה הגיעו, מי מטפל ומה הסטטוס */
export function LeadsDialog({ title, sub, leads, onClose }: { title: string; sub?: string; leads: LeadRow[]; onClose: () => void }) {
  const { userName, openContact, lookups } = useApp()
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const media = (l: LeadRow) => lookups.media.find((m) => m.id === l.media_id)?.name ?? ''
  const cst = (l: LeadRow) => lookups.statuses.find((x) => x.id === l.contact_status_id)?.name ?? ''
  const rows = leads.filter((l) => !s || [l.contact_name, l.contact_phone, media(l), userName(l.rep_id), l.campaign].some((x) => (x ?? '').toLowerCase().includes(s)))
  return (
    <Shell title={title} sub={sub ?? tx('{0} לידים', rows.length)} onClose={onClose} tools={<>
      <label className="relative"><Search size={14} className="absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" /><input className="field !w-48 !py-1.5 !ps-8 text-xs" placeholder={tx('חיפוש')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <Btn size="sm" onClick={() => downloadCsv(`${title}.csv`, [[tx('שם המתעניין'), tx('טלפון'), tx('תאריך ליד'), tx('מקור הגעה'), tx('קמפיין'), tx('נציג'), tx('סטטוס מתעניין'), tx('סטטוס ליד'), tx('סיבת לא רלוונטי')], ...rows.map((l) => [l.contact_name, l.contact_phone ?? '', fmtDateTime(l.created_at), media(l), l.campaign ?? l.utm_campaign ?? '', userName(l.rep_id), cst(l), leadStatusLabel[l.status], l.custom?.not_relevant_reason ?? ''])])}><Download size={14} />Excel</Btn></>}>
      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length === 0 ? <Empty title={tx('אין לידים להצגה')} /> : (
          <table className="tbl tbl-center w-full text-[13px]">
            <thead className="sticky top-0"><tr>{['#', tx('שם המתעניין'), tx('טלפון'), tx('תאריך ליד'), tx('מקור הגעה'), tx('קמפיין'), tx('נציג'), tx('סטטוס מתעניין'), tx('סטטוס ליד')].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((l, i) => (
              <tr key={l.id} className="cursor-pointer" onClick={() => openContact(l.contact_id)}><td className="!text-slate-400">{i + 1}</td>
                <td><ContactLink id={l.contact_id} onOpen={openContact} className="font-semibold text-ink">{l.contact_name || tx('ללא שם')}</ContactLink>{l.is_returning && <span className="ms-1 text-[11px] text-violet">{tx('חוזר')}</span>}</td>
                <td className="num">{l.contact_phone}</td><td className="num">{fmtDateTime(l.created_at)}</td><td>{media(l)}</td><td className="max-w-40 truncate">{l.campaign ?? l.utm_campaign}</td><td>{userName(l.rep_id)}</td><td>{cst(l)}</td>
                <td>{leadStatusLabel[l.status]}{l.status === 'not_relevant' && l.custom?.not_relevant_reason ? `: ${l.custom.not_relevant_reason}` : ''}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </Shell>
  )
}

import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, CalendarDays, Check, Crown, Flag, MessageCircle, Search, X } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { addDays, endOfDay, fmtDate, fmtTime, startOfDay } from '../lib/util'

type Kind = 'wa' | 'meeting' | 'lead' | 'task'
interface Note { id: string; kind: Kind; at: string; title: string; lines: string[]; contactId: string | null; urgent?: boolean; tab?: 'whatsapp' }
const KEY = 'crm.notes.read'
const loadRead = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number> } catch { return {} } }
const icons = { wa: MessageCircle, meeting: CalendarDays, lead: Crown, task: Flag }
const when = (iso: string) => { const d = new Date(iso); return d.toDateString() === new Date().toDateString() ? fmtTime(iso) : `${fmtTime(iso)} ${fmtDate(iso)}` }

/** מרכז התראות: הודעות וואטסאפ נכנסות, פגישות חדשות, לידים חדשים וחוזרים ומשימות באיחור. לחיצה פותחת את תיק הלקוח */
export default function NotificationCenter() {
  const { user, isManager, openContact, lookups, userName, account } = useApp()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'all' | Kind>('all'); const [unreadOnly, setUnreadOnly] = useState(false)
  const [q, setQ] = useState(''); const [searching, setSearching] = useState(false)
  const [read, setRead] = useState<Record<string, number>>(loadRead)
  const since = useMemo(() => addDays(startOfDay(new Date()), -7).toISOString(), [])
  const today = useMemo(() => startOfDay(new Date()).toISOString(), [])
  const mine = isManager ? undefined : [user.id]
  const leads = useQuery({ queryKey: ['leads', 'notes', since, isManager], queryFn: () => api.listLeads({ page: 0, pageSize: 40, from: since, repIds: mine }), refetchInterval: 60_000 })
  const meets = useQuery({ queryKey: ['activities', 'notes', since, isManager], queryFn: () => api.listActivities({ ownerIds: mine, kinds: ['meeting'], from: since, to: endOfDay(addDays(new Date(), 30)).toISOString(), status: 'all' }) })
  const late = useQuery({ queryKey: ['activities', 'overdue', user.id, today], queryFn: () => api.listActivities({ ownerIds: [user.id], kinds: ['task', 'meeting'], overdueBefore: today, status: 'open' }) })
  const chats = useQuery({ queryKey: ['messages', 'chats', 'notes'], queryFn: () => api.listChats(), refetchInterval: 60_000 })
  const alertOn = account.settings?.lead_alert?.on === true; const alertMin = account.settings?.lead_alert?.minutes ?? 15

  const notes = useMemo(() => {
    const out: Note[] = []
    for (const c of chats.data ?? []) if (c.last_direction === 'in' && c.last_at >= since && (isManager || !c.owner_id || c.owner_id === user.id))
      out.push({ id: `wa:${c.chat_id}:${c.last_at}`, kind: 'wa', at: c.last_at, title: 'הודעת WhatsApp נכנסת', lines: [`שם המתעניין: ${c.name}`, c.last_body ?? (c.last_media ? 'קובץ מצורף' : '')], contactId: c.contact_id, urgent: c.unread > 0 })
    for (const m of meets.data ?? []) if (m.created_at >= since && m.status !== 'cancelled')
      out.push({ id: `m:${m.id}`, kind: 'meeting', at: m.created_at, title: 'נוצרה פגישה חדשה', lines: [`נושא: ${m.subject ?? m.body ?? 'פגישה'}${m.contact_name ? ` · ${m.contact_name}` : ''}`, `נקבע ל-${fmtDate(m.start_at)} בשעה ${fmtTime(m.start_at)}${isManager ? ` · ${userName(m.owner_id)}` : ''}`], contactId: m.contact_id })
    for (const l of leads.data?.rows ?? []) {
      const stuck = alertOn && l.status === 'new' && Date.now() - new Date(l.created_at).getTime() > alertMin * 6e4
      out.push({ id: `l:${l.id}`, kind: 'lead', at: l.created_at, title: l.is_returning ? 'ליד חוזר נקלט במערכת' : 'ליד חדש נקלט במערכת',
        lines: [`מתעניין: ${l.contact_name}`, `מקור הגעה: ${lookups.media.find((x) => x.id === l.media_id)?.name ?? 'לא צוין'}${isManager ? ` · ${userName(l.rep_id) || 'לא משויך'}` : ''}${stuck ? ` · מחכה מעל ${alertMin} דקות` : l.status === 'new' ? ' · לא טופל' : ''}`], contactId: l.contact_id, urgent: l.status === 'new' })
    }
    for (const a of late.data ?? [])
      out.push({ id: `t:${a.id}`, kind: 'task', at: a.start_at ?? a.created_at, title: a.kind === 'meeting' ? 'פגישה שלא עודכנה' : 'משימה באיחור', lines: [`${a.subject ?? a.body ?? ''}`, a.contact_name ? `מתעניין: ${a.contact_name}` : ''], contactId: a.contact_id, urgent: true })
    return out.sort((a, b) => (a.at < b.at ? 1 : -1))
  }, [chats.data, meets.data, leads.data, late.data, since, isManager, user.id, lookups.media, userName, alertOn, alertMin])

  const isRead = (n: Note) => !!read[n.id]
  const save = (r: Record<string, number>) => { setRead(r); try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(r).slice(-600)))) } catch { /* אין אחסון */ } }
  const unread = notes.filter((n) => !isRead(n)).length
  const s = q.trim().toLowerCase()
  const shown = notes.filter((n) => (tab === 'all' || n.kind === tab) && (!unreadOnly || !isRead(n)) && (!s || [n.title, ...n.lines].join(' ').toLowerCase().includes(s)))
  const go = (n: Note) => { save({ ...read, [n.id]: Date.now() }); if (n.contactId) { setOpen(false); openContact(n.contactId) } }
  const tabs: ['all' | Kind, string][] = [['all', 'הכל'], ['wa', 'WhatsApp'], ['meeting', 'פגישות'], ['lead', 'לידים'], ['task', 'משימות']]
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={`התראות: ${unread} שלא נקראו`} title="מרכז התראות" className="relative rounded-full p-1.5 text-[#222] hover:bg-slate-100">
        <Bell size={21} strokeWidth={1.8} />
        {unread > 0 && <span className="num absolute -left-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#5b5fe3] px-1 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} />
          <aside role="dialog" aria-modal="true" aria-label="מרכז התראות" className="anim-drawer absolute inset-y-0 left-0 flex w-full max-w-[440px] flex-col bg-white shadow-pop">
            <div className="flex items-center gap-2 px-5 pb-2 pt-4">
              <h2 className="text-[1.45rem] text-[#222]">מרכז התראות</h2>
              <button className="mr-auto text-[13px] text-[#5b5fe3] hover:underline disabled:text-slate-300" disabled={!unread} onClick={() => save({ ...read, ...Object.fromEntries(notes.map((n) => [n.id, Date.now()])) })}>סמן הכל כנקרא</button>
              <button aria-label="חיפוש" title="חיפוש" onClick={() => { setSearching(!searching); setQ('') }} className={`rounded p-1.5 hover:bg-slate-100 ${searching ? 'text-[#5b5fe3]' : 'text-[#333]'}`}><Search size={19} /></button>
              <button aria-label="סגירה" onClick={() => setOpen(false)} className="rounded p-1.5 text-[#333] hover:bg-slate-100"><X size={20} /></button>
            </div>
            {searching && <div className="px-5 pb-2"><input autoFocus className="field !py-1.5 text-sm" placeholder="חיפוש בהתראות" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
            <div className="flex gap-5 border-b border-line px-5 text-[14px]">
              {tabs.map(([k, l]) => { const c = notes.filter((n) => (k === 'all' || n.kind === k) && !isRead(n)).length
                return <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-[3px] pb-2 pt-1 ${tab === k ? 'border-[#5b5fe3] text-[#5b5fe3]' : 'border-transparent text-slate-600 hover:text-ink'}`}>{l}{c > 0 && <span className="num mr-1 text-[11px] text-slate-400">{c}</span>}</button> })}
            </div>
            <div className="flex gap-2 px-5 py-3">
              {([[false, 'הכל'], [true, 'לא נקרא']] as const).map(([v, l]) => <button key={l} onClick={() => setUnreadOnly(v)} className={`inline-flex items-center gap-1 rounded-lg border px-3.5 py-1.5 text-[13px] ${unreadOnly === v ? 'border-transparent bg-[#e4e4f9] text-[#5b5fe3]' : 'border-[#d7dbe3] text-slate-700 hover:bg-slate-50'}`}>{unreadOnly === v && <Check size={14} />}{l}</button>)}
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-5">
              {shown.length === 0 && <p className="py-12 text-center text-sm text-slate-500">{leads.isLoading || chats.isLoading ? 'טוען…' : 'אין התראות להצגה.'}</p>}
              {shown.map((n) => { const I = icons[n.kind]; const r = isRead(n)
                return (
                  <button key={n.id} onClick={() => go(n)} title={n.contactId ? 'פתיחת תיק הלקוח' : undefined} className={`flex w-full gap-3 rounded-xl px-3.5 py-3 text-right transition ${r ? 'bg-[#f4f5f8] hover:bg-[#eceef3]' : 'bg-[#e4e4f9] hover:bg-[#d9d9f6]'}`}>
                    <I size={20} className={`mt-0.5 shrink-0 ${n.kind === 'wa' ? 'text-[#128c4a]' : n.kind === 'task' ? 'text-[#f15a24]' : 'text-[#333]'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><span className={`truncate text-[14.5px] text-[#222] ${r ? '' : 'font-semibold'}`}>{n.title}</span><span className="num shrink-0 text-[12px] text-slate-600">{when(n.at)}</span></span>
                      {n.lines.filter(Boolean).map((l, i) => <span key={i} className="block truncate text-[13px] text-slate-700">{l}</span>)}
                    </span>
                  </button>
                ) })}
            </div>
            <p className="border-t border-line px-5 py-2 text-[11px] text-slate-400">7 הימים האחרונים. לחיצה על התראה פותחת את תיק הלקוח ומסמנת אותה כנקראה.</p>
          </aside>
        </div>
      )}
    </>
  )
}

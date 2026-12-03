import { tx } from '../lib/i18n'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bell, CalendarDays, Check, Crown, Eye, Flag, MessageCircle, Search, X } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { addDays, endOfDay, fmtDate, fmtTime, startOfDay } from '../lib/util'

type Kind = 'wa' | 'meeting' | 'lead' | 'task' | 'view'
interface Note { id: string; kind: Kind; at: string; title: string; lines: string[]; contactId: string | null; urgent?: boolean; tab?: 'whatsapp' }
const KEY = 'crm.notes.read'
const loadRead = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number> } catch { return {} } }
const icons = { wa: MessageCircle, meeting: CalendarDays, lead: Crown, task: Flag, view: Eye }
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
  // לקוח פתח קישור אישי לדף הזמינות / להצעת המחיר
  const views = useQuery({ queryKey: ['activities', 'share-views', since, isManager], queryFn: () => api.listActivities({ ownerIds: mine, kinds: ['note', 'task'], from: since, status: 'all' }), refetchInterval: 60_000, staleTime: 0 })
  const chats = useQuery({ queryKey: ['messages', 'chats', 'notes'], queryFn: () => api.listChats(), refetchInterval: 60_000 })
  const alertOn = account.settings?.lead_alert?.on === true; const alertMin = account.settings?.lead_alert?.minutes ?? 15

  const notes = useMemo(() => {
    const out: Note[] = []
    for (const c of chats.data ?? []) if (c.last_direction === 'in' && c.last_at >= since && (isManager || !c.owner_id || c.owner_id === user.id))
      out.push({ id: `wa:${c.chat_id}:${c.last_at}`, kind: 'wa', at: c.last_at, title: tx('הודעת WhatsApp נכנסת'), lines: [tx('שם המתעניין: {0}', c.name), c.last_body ?? (c.last_media ? tx('קובץ מצורף') : '')], contactId: c.contact_id, urgent: c.unread > 0 })
    for (const m of meets.data ?? []) if (m.created_at >= since && m.status !== 'cancelled')
      out.push({ id: `m:${m.id}`, kind: 'meeting', at: m.created_at, title: tx('נוצרה פגישה חדשה'), lines: [tx('נושא: {0}{1}', m.subject ?? m.body ?? tx('פגישה'), m.contact_name ? ` · ${m.contact_name}` : ''), tx('נקבע ל-{0} בשעה {1}{2}', fmtDate(m.start_at), fmtTime(m.start_at), isManager ? ` · ${userName(m.owner_id)}` : '')], contactId: m.contact_id })
    for (const l of leads.data?.rows ?? []) {
      const stuck = alertOn && l.status === 'new' && Date.now() - new Date(l.created_at).getTime() > alertMin * 6e4
      out.push({ id: `l:${l.id}`, kind: 'lead', at: l.created_at, title: l.is_returning ? tx('ליד חוזר נקלט במערכת') : tx('ליד חדש נקלט במערכת'),
        lines: [tx('מתעניין: {0}', l.contact_name), tx('מקור הגעה: {0}{1}{2}', lookups.media.find((x) => x.id === l.media_id)?.name ?? tx('לא צוין'), isManager ? ` · ${userName(l.rep_id) || tx('לא משויך')}` : '', stuck ? tx(' · מחכה מעל {0} דקות', alertMin) : l.status === 'new' ? tx(' · לא טופל') : '')], contactId: l.contact_id, urgent: l.status === 'new' })
    }
    for (const a of late.data ?? [])
      out.push({ id: `t:${a.id}`, kind: 'task', at: a.start_at ?? a.created_at, title: a.kind === 'meeting' ? tx('פגישה שלא עודכנה') : tx('משימה באיחור'), lines: [`${a.subject ?? a.body ?? ''}`, a.contact_name ? tx('מתעניין: {0}', a.contact_name) : ''], contactId: a.contact_id, urgent: true })
    for (const v of views.data ?? []) if (v.custom?.share_link)
      out.push({ id: `v:${v.id}`, kind: 'view', at: v.start_at ?? v.created_at, urgent: !!v.custom?.share_request,
        title: v.custom?.share_request ? tx('לקוח ביקש לשריין דירה') : tx('לקוח פתח את הקישור ששלחת'), lines: [v.contact_name ?? '', v.custom?.share_request ? v.subject ?? '' : '', v.body ?? ''].filter(Boolean), contactId: v.contact_id })
    return out.sort((a, b) => (a.at < b.at ? 1 : -1))
  }, [views.data, chats.data, meets.data, leads.data, late.data, since, isManager, user.id, lookups.media, userName, alertOn, alertMin])

  const isRead = (n: Note) => !!read[n.id]
  const save = (r: Record<string, number>) => { setRead(r); try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(r).slice(-600)))) } catch { /* אין אחסון */ } }
  const unread = notes.filter((n) => !isRead(n)).length
  const s = q.trim().toLowerCase()
  const shown = notes.filter((n) => (tab === 'all' || n.kind === tab) && (!unreadOnly || !isRead(n)) && (!s || [n.title, ...n.lines].join(' ').toLowerCase().includes(s)))
  const go = (n: Note) => { save({ ...read, [n.id]: Date.now() }); if (n.contactId) { setOpen(false); openContact(n.contactId) } }
  const tabs: ['all' | Kind, string][] = [['all', tx('הכל')], ['wa', 'WhatsApp'], ['meeting', tx('פגישות')], ['lead', tx('לידים')], ['task', tx('משימות')], ['view', tx('צפיות')]]
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={tx('התראות: {0} שלא נקראו', unread)} title={tx('מרכז התראות')} className="relative rounded-full p-1.5 text-[#222] hover:bg-slate-100">
        <Bell size={21} strokeWidth={1.8} />
        {unread > 0 && <span className="num absolute -end-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-badge px-1 text-[10px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} />
          <aside role="dialog" aria-modal="true" aria-label={tx('מרכז התראות')} className="anim-drawer absolute inset-y-0 end-0 flex w-full max-w-[440px] flex-col bg-white shadow-pop">
            <div className="flex items-center gap-2 px-5 pb-2 pt-4">
              <h2 className="text-[1.45rem] text-[#222]">{tx('מרכז התראות')}</h2>
              <button className="ms-auto text-[13px] text-[#5b5fe3] hover:underline disabled:text-slate-300" disabled={!unread} onClick={() => save({ ...read, ...Object.fromEntries(notes.map((n) => [n.id, Date.now()])) })}>{tx('סמן הכל כנקרא')}</button>
              <button aria-label={tx('חיפוש')} title={tx('חיפוש')} onClick={() => { setSearching(!searching); setQ('') }} className={`rounded p-1.5 hover:bg-slate-100 ${searching ? 'text-[#5b5fe3]' : 'text-[#333]'}`}><Search size={19} /></button>
              <button aria-label={tx('סגירה')} onClick={() => setOpen(false)} className="rounded p-1.5 text-[#333] hover:bg-slate-100"><X size={20} /></button>
            </div>
            {searching && <div className="px-5 pb-2"><input autoFocus className="field !py-1.5 text-sm" placeholder={tx('חיפוש בהתראות')} value={q} onChange={(e) => setQ(e.target.value)} /></div>}
            <div className="flex gap-5 border-b border-line px-5 text-[14px]">
              {tabs.map(([k, l]) => { const c = notes.filter((n) => (k === 'all' || n.kind === k) && !isRead(n)).length
                return <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-[3px] pb-2 pt-1 ${tab === k ? 'border-[#5b5fe3] text-[#5b5fe3]' : 'border-transparent text-slate-600 hover:text-ink'}`}>{l}{c > 0 && <span className="num ms-1 text-[11px] text-slate-400">{c}</span>}</button> })}
            </div>
            <div className="flex gap-2 px-5 py-3">
              {([[false, tx('הכל')], [true, tx('לא נקרא')]] as const).map(([v, l]) => <button key={l} onClick={() => setUnreadOnly(v)} className={`inline-flex items-center gap-1 rounded-lg border px-3.5 py-1.5 text-[13px] ${unreadOnly === v ? 'border-transparent bg-[#e4e4f9] text-[#5b5fe3]' : 'border-line text-slate-700 hover:bg-slate-50'}`}>{unreadOnly === v && <Check size={14} />}{l}</button>)}
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-5">
              {shown.length === 0 && <p className="py-12 text-center text-sm text-slate-500">{leads.isLoading || chats.isLoading ? tx('טוען…') : tx('אין התראות להצגה.')}</p>}
              {shown.map((n) => { const I = icons[n.kind]; const r = isRead(n)
                return (
                  <button key={n.id} onClick={() => go(n)} title={n.contactId ? tx('פתיחת תיק הלקוח') : undefined} className={`flex w-full gap-3 rounded-xl px-3.5 py-3 text-start transition ${r ? 'bg-[#f4f5f8] hover:bg-[#eceef3]' : 'bg-[#e4e4f9] hover:bg-[#d9d9f6]'}`}>
                    <I size={20} className={`mt-0.5 shrink-0 ${n.kind === 'wa' ? 'text-[#128c4a]' : n.kind === 'task' ? 'text-[#f15a24]' : 'text-[#333]'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><span className={`truncate text-[14.5px] text-[#222] ${r ? '' : 'font-semibold'}`}>{n.title}</span><span className="num shrink-0 text-[12px] text-slate-600">{when(n.at)}</span></span>
                      {n.lines.filter(Boolean).map((l, i) => <span key={i} className="block truncate text-[13px] text-slate-700">{l}</span>)}
                    </span>
                  </button>
                ) })}
            </div>
            <p className="border-t border-line px-5 py-2 text-[11px] text-slate-400">{tx('7 הימים האחרונים. לחיצה על התראה פותחת את תיק הלקוח ומסמנת אותה כנקראה.')}</p>
          </aside>
        </div>
      )}
    </>
  )
}

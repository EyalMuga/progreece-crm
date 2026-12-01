import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3, Bell, Building2, HelpCircle, CalendarDays, ClipboardList, Gauge as GaugeIcon, HandCoins, LogOut, Mail, Megaphone, Menu, MessageCircle,
  MoreHorizontal, PhoneCall, Plus, Search, Send, Settings as Cog, UserCheck, Users, X, type LucideIcon,
} from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { endOfDay, roleLabel, startOfDay, timeAgo } from '../lib/util'
import { Badge } from './ui'
import { Avatar } from './charts'

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean }
// סדר ושמות התפריט כמו ב-Bmby
const groups: { title?: string; items: Item[] }[] = [
  { items: [
    { to: '/', label: 'סדר יום', icon: ClipboardList, end: true },
    { to: '/calendar', label: 'יומן', icon: CalendarDays },
    { to: '/dashboard', label: 'מרכז שליטה', icon: GaugeIcon },
  ] },
  { title: 'פרסום ושיווק', items: [{ to: '/leads', label: 'לידים', icon: Megaphone }] },
  { title: 'מתעניינים ומכירות', items: [
    { to: '/contacts', label: 'מתעניינים', icon: Users },
    { to: '/team', label: 'אנשי מכירות', icon: UserCheck },
    { to: '/pipeline', label: 'הזדמנויות מכירה', icon: HandCoins },
    { to: '/inventory', label: 'פרויקטים ומלאי', icon: Building2 },
  ] },
  { items: [{ to: '/reports', label: 'דוחות', icon: BarChart3 }] },
]
const later: Item[] = [
  { to: '/soon/telephony', label: 'טלפוניה', icon: PhoneCall },
  { to: '/soon/mail', label: 'דואר', icon: Mail },
  { to: '/soon/mailing', label: 'דיוור ישיר', icon: Send },
]
const bottom: Item[] = [groups[0].items[0], groups[1].items[0], groups[2].items[0], groups[0].items[1]]

export default function Layout({ children }: { children: ReactNode }) {
  const { user, account } = useApp()
  const [menu, setMenu] = useState(false)

  const link = (n: Item, muted = false) => (
    <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setMenu(false)}
      className={({ isActive }) => `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors ${isActive ? 'bg-white/10 font-medium text-white' : muted ? 'text-white/40 hover:bg-white/5 hover:text-white/70' : 'text-white/70 hover:bg-white/6 hover:text-white'}`}>
      {({ isActive }) => <>
        {isActive && <span className="absolute inset-y-1.5 -right-3 w-1 rounded-l bg-brand" />}
        <n.icon size={17} strokeWidth={1.75} />{n.label}
        {muted && <span className="mr-auto rounded bg-white/8 px-1.5 py-px text-[10px] text-white/45">בקרוב</span>}
      </>}
    </NavLink>
  )

  const sidebar = (
    <div className="flex h-full flex-col overflow-y-auto bg-ink px-3 py-4">
      <div className="mb-5 flex items-center gap-2.5 px-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-base font-bold text-ink">{account.name.slice(0, 1)}</div>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-white">{account.name}</div>
          <div className="text-[11px] text-white/45">ניהול לידים ומכירות</div>
        </div>
      </div>
      {groups.map((g, i) => (
        <div key={i} className="mb-3">
          {g.title && <div className="mb-1 px-3 text-[11px] font-medium text-white/35">{g.title}</div>}
          <nav className="space-y-0.5">{g.items.map((n) => link(n))}</nav>
        </div>
      ))}
      <div className="mb-1 mt-1 px-3 text-[11px] font-medium text-white/35">תקשורת</div>
      <nav className="space-y-0.5">{later.map((n) => link(n, true))}</nav>
      <div className="mt-auto space-y-0.5 border-t border-white/10 pt-3">
        {link({ to: '/settings', label: 'הגדרות', icon: Cog })}
        <div className="flex items-center gap-2.5 px-2 pt-2">
          <Avatar name={user.full_name} color="#ffffff" size={30} />
          <div className="min-w-0 flex-1 text-xs"><div className="truncate text-white">{user.full_name}</div><div className="text-white/45">{roleLabel[user.role]}</div></div>
          <button onClick={() => api.signOut()} aria-label="יציאה" title="יציאה" className="rounded-lg p-1.5 text-white/55 hover:bg-white/10 hover:text-white"><LogOut size={16} /></button>
        </div>
      </div>
    </div>
  )

  // סרגל צד צר עם אייקון מעל שם המסך, כמו ב-Bmby
  const railItems: Item[] = [...groups.flatMap((g) => g.items), ...later, { to: '/settings', label: 'הגדרות', icon: Cog }]
  const short: Record<string, string> = { '/leads': 'פרסום ושיווק', '/pipeline': 'מכירות', '/inventory': 'מלאי', '/team': 'אנשי מכירות' }
  const rail = (
    <nav aria-label="תפריט ראשי" className="flex h-full flex-col items-stretch gap-0.5 overflow-y-auto bg-ink py-3">
      <div className="mx-auto mb-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-base font-bold text-ink">{account.name.slice(0, 1)}</div>
      {railItems.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} title={n.label}
          className={({ isActive }) => `group mx-2 flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-[10.5px] font-medium leading-tight transition-colors ${isActive ? 'bg-white/10 text-white' : n.to.startsWith('/soon') ? 'text-white/35 hover:text-white/70' : 'text-white/65 hover:bg-white/5 hover:text-white'}`}>
          {({ isActive }) => <><span className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${isActive ? 'bg-brand text-white shadow-[0_4px_12px_rgb(41_171_226/0.5)]' : ''}`}><n.icon size={19} strokeWidth={1.7} /></span>{short[n.to] ?? n.label}</>}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="flex h-full">
      <aside className="hidden w-[88px] shrink-0 lg:block">{rail}</aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-ink/50" />
          <div className="absolute inset-y-0 right-0 w-64" onClick={(e) => e.stopPropagation()}>{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {api.mode === 'demo' && (
          <div className="bg-[#fdf3d7] px-4 py-1 text-center text-[11px] text-[#7a5a10]">מצב הדגמה: נתוני דוגמה, שום דבר לא נשמר. ליד חדש נכנס בערך כל דקה.</div>
        )}
        <header className="flex items-center gap-2 border-b border-line bg-white/90 px-3 py-2.5 backdrop-blur sm:px-6">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="תפריט" onClick={() => setMenu(true)}><Menu size={20} /></button>
          <div className="hidden items-center gap-3 lg:flex lg:w-56">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">{user.full_name.slice(0, 1)}</span>
            <span className="min-w-0 leading-tight"><span className="block truncate text-sm font-medium text-ink">{user.full_name}</span><span className="block truncate text-xs text-slate-500">{account.name}</span></span>
          </div>
          <div className="flex min-w-0 flex-1 justify-center"><GlobalSearch /></div>
          <div className="flex items-center justify-end gap-0.5 sm:gap-1 lg:w-56">
            <NavLink to="/soon/whatsapp" aria-label="וואטסאפ" title="וואטסאפ" className="hidden rounded-full p-2 text-slate-600 hover:bg-slate-100 sm:block"><MessageCircle size={19} strokeWidth={1.75} /></NavLink>
            <Notifications />
            <NavLink to="/soon/help" aria-label="עזרה" title="עזרה" className="hidden rounded-full p-2 text-slate-600 hover:bg-slate-100 sm:block"><HelpCircle size={19} strokeWidth={1.75} /></NavLink>
            <NavLink to="/settings" aria-label="הגדרות" title="הגדרות" className="hidden rounded-full p-2 text-slate-600 hover:bg-slate-100 sm:block"><Cog size={19} strokeWidth={1.75} /></NavLink>
            <AddMenu />
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 lg:pb-0">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {bottom.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'font-semibold text-brand' : 'text-slate-500'}`}>
              <n.icon size={20} strokeWidth={1.75} />{n.label}
            </NavLink>
          ))}
          <button onClick={() => setMenu(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500"><MoreHorizontal size={20} strokeWidth={1.75} />עוד</button>
        </nav>
      </div>
    </div>
  )
}

function useOutside(fn: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) fn() }
    window.addEventListener('mousedown', click); return () => window.removeEventListener('mousedown', click)
  }) // eslint-disable-line react-hooks/exhaustive-deps
  return ref
}

/** התראות: לידים שלא טופלו + משימות באיחור של המשתמש */
function Notifications() {
  const { user, openContact, lookups } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useOutside(() => setOpen(false))
  const nav = useNavigate()
  const today = startOfDay(new Date()).toISOString()
  const leads = useQuery({ queryKey: ['leads', 'unhandled', user.id], queryFn: () => api.listLeads({ page: 0, pageSize: 8, status: 'new', repIds: [user.id] }) })
  const late = useQuery({ queryKey: ['activities', 'overdue', user.id, today], queryFn: () => api.listActivities({ ownerIds: [user.id], kinds: ['task', 'meeting'], overdueBefore: today, status: 'open' }) })
  const soon = useQuery({ queryKey: ['activities', 'todayOpen', user.id, today], queryFn: () => api.listActivities({ ownerIds: [user.id], kinds: ['meeting'], from: new Date().toISOString(), to: endOfDay(new Date()).toISOString(), status: 'open' }) })
  const { isManager, userName } = useApp()
  const twoH = new Date(Math.floor(Date.now() / 6e5) * 6e5 - 2 * 36e5).toISOString()
  const stuck = useQuery({ queryKey: ['leads', 'stuck', twoH], queryFn: () => api.listLeads({ page: 0, pageSize: 8, status: 'new', to: twoH, sort: { col: 'created_at', dir: 'asc' } }), enabled: isManager })
  const count = (leads.data?.total ?? 0) + (late.data?.length ?? 0) + (isManager ? stuck.data?.rows.filter((l) => l.rep_id !== user.id).length ?? 0 : 0)
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-label={`התראות: ${count}`} className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100">
        <Bell size={19} strokeWidth={1.75} />
        {count > 0 && <span className="num absolute -left-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ed1e79] px-1 text-[10px] font-bold text-white">{count > 99 ? '99+' : count}</span>}
      </button>
      {open && (
        <div className="anim-pop absolute left-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-line bg-white shadow-pop">
          <div className="border-b border-line px-4 py-2.5 text-sm font-semibold text-ink">התראות</div>
          <div className="max-h-[60vh] overflow-y-auto">
            {count === 0 && !soon.data?.length && <p className="px-4 py-8 text-center text-sm text-slate-500">אין התראות. הכול מטופל.</p>}
            {!!leads.data?.total && <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-medium text-slate-500">לידים שלא טופלו ({leads.data.total})</div>}
            {leads.data?.rows.map((l) => (
              <button key={l.id} onClick={() => { setOpen(false); openContact(l.contact_id) }} className="flex w-full items-center justify-between gap-2 px-4 py-2 text-right hover:bg-slate-50">
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{l.contact_name}</span><span className="block truncate text-xs text-slate-500">{lookups.media.find((m) => m.id === l.media_id)?.name ?? 'ללא מקור'}</span></span>
                <span className="shrink-0 text-xs text-alert">{timeAgo(l.created_at)}</span>
              </button>
            ))}
            {isManager && !!stuck.data?.total && <div className="bg-[#fde6f0] px-4 py-1.5 text-[11px] font-medium text-[#a3124f]">לידים שמחכים מעל שעתיים, כל הנציגים ({stuck.data.total})</div>}
            {isManager && stuck.data?.rows.map((l) => (
              <button key={'s' + l.id} onClick={() => { setOpen(false); openContact(l.contact_id) }} className="flex w-full items-center justify-between gap-2 px-4 py-2 text-right hover:bg-slate-50">
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{l.contact_name}</span><span className="block truncate text-xs text-slate-500">{userName(l.rep_id) || 'לא משויך'}</span></span>
                <span className="shrink-0 text-xs text-alert">{timeAgo(l.created_at)}</span>
              </button>
            ))}
            {!!late.data?.length && <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-medium text-slate-500">משימות ופגישות באיחור ({late.data.length})</div>}
            {late.data?.slice(0, 6).map((a) => (
              <button key={a.id} onClick={() => { setOpen(false); if (a.contact_id) openContact(a.contact_id); else nav('/') }} className="block w-full px-4 py-2 text-right hover:bg-slate-50">
                <span className="block truncate text-sm font-medium text-ink">{a.subject}</span><span className="block truncate text-xs text-slate-500">{a.contact_name} · {timeAgo(a.start_at)}</span>
              </button>
            ))}
            {!!soon.data?.length && <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-medium text-slate-500">פגישות בהמשך היום ({soon.data.length})</div>}
            {soon.data?.slice(0, 4).map((a) => (
              <button key={a.id} onClick={() => { setOpen(false); if (a.contact_id) openContact(a.contact_id) }} className="block w-full px-4 py-2 text-right hover:bg-slate-50">
                <span className="block truncate text-sm font-medium text-ink">{a.subject}</span><span className="block truncate text-xs text-slate-500">{a.contact_name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function GlobalSearch() {
  const { openContact, lookups } = useApp()
  const [q, setQ] = useState(''); const [debounced, setDebounced] = useState(''); const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<{ id: string; name: string }[]>([])
  const box = useOutside(() => setOpen(false)); const input = useRef<HTMLInputElement>(null)
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 120); return () => clearTimeout(t) }, [q])
  const res = useQuery({ queryKey: ['contacts', 'search', debounced], queryFn: () => api.searchContacts(debounced), enabled: debounced.trim().length >= 2, placeholderData: (p) => p })
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus() } }
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key)
  }, [])
  const searching = debounced.trim().length >= 2
  const rows = searching ? res.data ?? [] : []
  const go = (id: string, name: string) => {
    openContact(id); setOpen(false); setQ(''); input.current?.blur()
    setRecent((r) => [{ id, name }, ...r.filter((x) => x.id !== id)].slice(0, 6))
  }
  return (
    <div ref={box} className="relative w-full min-w-0 sm:max-w-sm">
      <Search size={16} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input ref={input} value={q} role="combobox" aria-expanded={open} aria-label="חיפוש מתעניין"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          if (e.key === 'Enter' && rows[active]) go(rows[active].id, rows[active].full_name)
          if (e.key === 'Escape') { setOpen(false); input.current?.blur() }
        }}
        placeholder="חיפוש מתעניין או חברה" className="field !rounded-full !border-transparent !bg-sand !pr-10 !pl-14 focus:!border-brand focus:!bg-white" />
      {q ? <button aria-label="ניקוי" onClick={() => setQ('')} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><X size={15} /></button>
        : <kbd className="pointer-events-none absolute left-3 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-white px-1.5 text-[10px] text-slate-400 sm:block">Ctrl K</kbd>}
      {open && (searching || recent.length > 0) && (
        <div className="anim-pop absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-pop">
          {!searching && <>
            <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-medium text-slate-500">נצפו לאחרונה</div>
            {recent.map((r) => <button key={r.id} onClick={() => go(r.id, r.name)} className="block w-full px-4 py-2 text-right text-sm text-ink hover:bg-brand-soft">{r.name}</button>)}
          </>}
          {searching && rows.length === 0 && <div className="px-4 py-3 text-sm text-slate-500">{res.isFetching ? 'מחפש…' : 'לא נמצאו מתעניינים'}</div>}
          {rows.map((c, i) => {
            const st = lookups.statuses.find((s) => s.id === c.status_id)
            return (
              <button key={c.id} onMouseEnter={() => setActive(i)} onClick={() => go(c.id, c.full_name)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-right ${i === active ? 'bg-brand-soft' : ''}`}>
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{c.full_name || 'ללא שם'}</span>
                  <span className="num block text-right text-xs text-slate-500">{c.phone}{c.email ? ` · ${c.email}` : ''}</span></span>
                {st && <Badge color={st.color}>{st.name}</Badge>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function AddMenu() {
  const { openActivity, openNewContact, openOpportunity } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useOutside(() => setOpen(false))
  const item = (label: string, hint: string, fn: () => void) => (
    <button key={label} role="menuitem" onClick={() => { setOpen(false); fn() }} className="block w-full px-4 py-2 text-right hover:bg-slate-50">
      <span className="block text-sm font-medium text-ink">{label}</span><span className="block text-xs text-slate-500">{hint}</span>
    </button>
  )
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        className="mr-1 flex items-center gap-1.5 rounded-full bg-brand py-2 pl-4 pr-3 text-sm font-medium text-white shadow-[0_2px_8px_rgb(41_171_226/0.35)] hover:bg-ink-2">
        <Plus size={17} /><span className="hidden sm:inline">חדש</span>
      </button>
      {open && (
        <div role="menu" className="anim-pop absolute left-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-line bg-white py-1.5 shadow-pop">
          {item('מתעניין', 'כרטיס חדש, עם בדיקת כפילות', () => openNewContact(true))}
          {item('מטלפן', 'רישום מהיר משיחה נכנסת', () => openNewContact('caller'))}
          <div className="my-1 border-t border-line" />
          {item('משימה', 'תזכורת לטיפול', () => openActivity({ kind: 'task' }))}
          {item('פגישה', 'נכנסת ליומן', () => openActivity({ kind: 'meeting' }))}
          {item('הערה', 'תיעוד קצר', () => openActivity({ kind: 'note' }))}
          <div className="my-1 border-t border-line" />
          {item('הזדמנות מכירה', 'פרויקט, דירה ומחיר', () => openOpportunity({}))}
        </div>
      )}
    </div>
  )
}

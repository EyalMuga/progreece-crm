import { tx, lang, setLang, langName, type Lang } from '../lib/i18n'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Mark } from './Brand'
import { NavLink } from 'react-router-dom'
import NotificationCenter from './NotificationCenter'
import WaPanel, { readPinned } from './WaPanel'
import { useQuery } from '@tanstack/react-query'
import {
  BarChart3, Building2, HelpCircle, CalendarDays, ClipboardList, Gauge as GaugeIcon, HandCoins, LogOut, Mail, Megaphone, Menu, MessageCircle,
  MoreHorizontal, PhoneCall, Plus, PlusCircle, Search, Send, Settings as Cog, UserCheck, Users, X, type LucideIcon,
} from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { roleLabel } from '../lib/util'
import { Badge } from './ui'
import { Avatar } from './charts'
import { KindIcon } from './icons'

type Item = { to: string; label: string; icon: LucideIcon; end?: boolean }
// סדר ושמות התפריט כמו ב-Bmby
const groups: { title?: string; items: Item[] }[] = [
  { items: [
    { to: '/', label: tx('סדר יום'), icon: ClipboardList, end: true },
    { to: '/calendar', label: tx('יומן'), icon: CalendarDays },
    { to: '/dashboard', label: tx('מרכז שליטה'), icon: GaugeIcon },
  ] },
  { title: tx('פרסום ושיווק'), items: [{ to: '/leads', label: tx('לידים'), icon: Megaphone }] },
  { title: tx('מתעניינים ומכירות'), items: [
    { to: '/contacts', label: tx('מתעניינים'), icon: Users },
    { to: '/team', label: tx('אנשי מכירות'), icon: UserCheck },
    { to: '/pipeline', label: tx('הזדמנויות מכירה'), icon: HandCoins },
    { to: '/inventory', label: tx('פרויקטים ומלאי'), icon: Building2 },
  ] },
  { items: [{ to: '/reports', label: tx('דוחות'), icon: BarChart3 }] },
]
const later: Item[] = [
  { to: '/whatsapp', label: tx('וואטסאפ'), icon: MessageCircle },
  { to: '/soon/telephony', label: tx('טלפוניה'), icon: PhoneCall },
  { to: '/soon/mail', label: tx('דואר'), icon: Mail },
  { to: '/soon/mailing', label: tx('דיוור ישיר'), icon: Send },
]
const bottom: Item[] = [groups[0].items[0], groups[1].items[0], groups[2].items[0], groups[0].items[1]]

export default function Layout({ children }: { children: ReactNode }) {
  const { user, account } = useApp()
  const [menu, setMenu] = useState(false)
  const [waPinned, setWaPinned] = useState(readPinned)
  const [waOpen, setWaOpen] = useState(waPinned)

  const link = (n: Item, muted = false) => (
    <NavLink key={n.to} to={n.to} end={n.end} onClick={() => setMenu(false)}
      className={({ isActive }) => `group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors ${isActive ? 'bg-white/10 font-medium text-white' : muted ? 'text-white/40 hover:bg-white/5 hover:text-white/70' : 'text-white/70 hover:bg-white/6 hover:text-white'}`}>
      {({ isActive }) => <>
        {isActive && <span className="absolute inset-y-1.5 -start-3 w-1 rounded-e bg-brand" />}
        <n.icon size={17} strokeWidth={1.75} className={n.to === '/whatsapp' ? 'text-[#25d366]' : undefined} />{n.label}
        {muted && <span className="ms-auto rounded bg-white/8 px-1.5 py-px text-[10px] text-white/45">{tx('בקרוב')}</span>}
      </>}
    </NavLink>
  )

  const sidebar = (
    <div className="flex h-full flex-col overflow-y-auto bg-rail px-3 pb-4">
      <div className="sticky top-0 z-10 -mx-3 mb-3 flex items-center gap-2.5 bg-rail px-5 pb-3 pt-4">
        <div className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl bg-white text-base font-bold text-ink">{account.logo_url ? <img src={account.logo_url} alt="" className="max-h-full max-w-full object-contain" /> : account.name.slice(0, 1)}</div>
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-white">{account.name}</div>
          <div className="text-[11px] text-white/45" dir="ltr">Avelon CRM</div>
        </div>
      </div>
      {groups.map((g, i) => (
        <div key={i} className="mb-3">
          {g.title && <div className="mb-1 px-3 text-[11px] font-medium text-white/35">{g.title}</div>}
          <nav className="space-y-0.5">{g.items.map((n) => link(n))}</nav>
        </div>
      ))}
      <div className="mb-1 mt-1 px-3 text-[11px] font-medium text-white/35">{tx('תקשורת')}</div>
      <nav className="space-y-0.5">{later.map((n) => link(n, true))}</nav>
      <div className="mt-auto space-y-0.5 border-t border-white/10 pt-3">
        {link({ to: '/settings', label: tx('הגדרות'), icon: Cog })}
        <div className="flex items-center gap-2.5 px-2 pt-2">
          <Avatar name={user.full_name} color="#ffffff" size={30} />
          <div className="min-w-0 flex-1 text-xs"><div className="truncate text-white">{user.full_name}</div><div className="text-white/45">{roleLabel[user.role]}</div></div>
          <button onClick={() => switchLang(user.id, lang === 'he' ? 'en' : 'he')} title={tx('שפת הממשק')} className="rounded-lg px-1.5 py-1 text-[11px] font-semibold text-white/70 hover:bg-white/10 hover:text-white">{lang === 'he' ? 'EN' : 'עב'}</button>
          <button onClick={() => api.signOut()} className="flex items-center gap-1.5 rounded-lg border border-white/25 px-2.5 py-1.5 text-xs text-white hover:bg-white/10"><LogOut size={15} className="rtl:-scale-x-100" />{tx('יציאה')}</button>
        </div>
      </div>
    </div>
  )

  // סרגל צד צר עם אייקון מעל שם המסך, כמו ב-Bmby
  const railItems: Item[] = [...groups.flatMap((g) => g.items), ...later, { to: '/settings', label: tx('הגדרות'), icon: Cog }]
  const short: Record<string, string> = { '/leads': tx('פרסום ושיווק'), '/pipeline': tx('מכירות'), '/inventory': tx('מלאי'), '/team': tx('אנשי מכירות') }
  const rail = (
    <nav aria-label={tx('תפריט ראשי')} className="flex h-full flex-col items-stretch overflow-y-auto bg-rail [scrollbar-width:none]">
      <div className="sticky top-0 z-10 flex shrink-0 flex-col items-center gap-1.5 h-[64px] justify-center border-b border-black/15 bg-rail shadow-[0_1px_0_rgba(0,0,0,.12)]" title="Avelon CRM"><Mark size={26} /><span dir="ltr" className="text-[10px] font-semibold tracking-[0.14em] text-white/70" style={{ fontFamily: 'var(--font-brand)' }}>AVELON</span></div>
      {railItems.map((n) => (
        <NavLink key={n.to} to={n.to} end={n.end} title={n.label}
          className={({ isActive }) => `relative flex min-h-[74px] shrink-0 flex-col items-center justify-center gap-1 px-1 py-2 text-center text-[12px] font-normal leading-4 shadow-[inset_3px_0_4px_rgba(0,0,0,.1)] transition-colors ${isActive ? 'bg-rail-on text-white' : n.to.startsWith('/soon') ? 'text-white/40 hover:text-white/75' : 'text-white hover:bg-rail-on'}`}>
          {({ isActive }) => <>{isActive && <span className="absolute inset-y-0 start-0 w-[3px] bg-white/70" />}<n.icon size={24} strokeWidth={1.5} className={n.to === '/whatsapp' ? 'text-[#25d366]' : undefined} />{short[n.to] ?? n.label}</>}
        </NavLink>
      ))}
    </nav>
  )

  return (
    <div className="flex h-full">
      <aside className="hidden w-[84px] shrink-0 lg:block">{rail}</aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-ink/50" />
          <div className="absolute inset-y-0 start-0 w-64" onClick={(e) => e.stopPropagation()}>{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {api.mode === 'demo' && (
          <div className="bg-[#fdf3d7] px-4 py-1 text-center text-[11px] text-[#7a5a10]">{tx('מצב הדגמה: נתוני דוגמה, שום דבר לא נשמר. ליד חדש נכנס בערך כל דקה.')}</div>
        )}
        <header className="relative z-20 flex items-center gap-3 bg-white px-3 py-2 shadow-header sm:px-4 lg:h-[64px] lg:py-0">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label={tx('תפריט')} onClick={() => setMenu(true)}><Menu size={20} /></button>
          <div className="hidden shrink-0 items-center gap-4 lg:flex lg:min-w-64">
            <UserMenu />
            <span className="truncate text-[17px] leading-5 text-muted">{account.name}</span>
            <ProjectSwitch />
          </div>
          <div className="flex min-w-0 flex-1 justify-center"><GlobalSearch /></div>
          <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-2.5 lg:min-w-64 [&_svg]:lg:h-[24px] [&_svg]:lg:w-[24px]">
            {/* סדר כמו ב-Bmby: הגדרות, עזרה, חדש, התראות, וואטסאפ, לוגו */}
            <button type="button" onClick={() => api.signOut()} aria-label={tx('יציאה מהמערכת')} title={tx('יציאה מהמערכת')} className="hidden h-[40px] w-[40px] items-center justify-center rounded-full text-black hover:bg-[#fde6f0] hover:text-alert sm:flex"><LogOut size={21} strokeWidth={1.5} className="rtl:-scale-x-100" /></button>
            <NavLink to="/settings" aria-label={tx('הגדרות')} title={tx('הגדרות')} className="hidden h-[40px] w-[40px] items-center justify-center rounded-full text-black hover:bg-sand sm:flex"><Cog size={21} strokeWidth={1.5} /></NavLink>
            <NavLink to="/soon/help" aria-label={tx('עזרה')} title={tx('עזרה')} className="hidden h-[40px] w-[40px] items-center justify-center rounded-full text-black hover:bg-sand sm:flex"><HelpCircle size={21} strokeWidth={1.5} /></NavLink>
            <AddMenu />
            <NotificationCenter />
            <WaButton open={waOpen} onToggle={() => setWaOpen((v) => !v)} />
            {account.logo_url ? <img src={account.logo_url} alt={account.name} className="ms-3 hidden h-10 max-w-[120px] shrink-0 object-contain sm:block" /> : <span className="ms-3 hidden h-[40px] w-[40px] shrink-0 items-center justify-center rounded-[6px] bg-badge text-base font-bold text-white sm:flex" title={account.name}>{account.name.slice(0, 1)}</span>}
          </div>
        </header>
        <div className="relative flex min-h-0 flex-1">
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-16 lg:pb-0">{children}</main>
          {waOpen && <WaPanel pinned={waPinned} onPin={setWaPinned} onClose={() => setWaOpen(false)} />}
        </div>
        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {bottom.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'font-semibold text-brand' : 'text-slate-500'}`}>
              <n.icon size={20} strokeWidth={1.75} className={n.to === '/whatsapp' ? 'text-[#25d366]' : undefined} />{n.label}
            </NavLink>
          ))}
          <button onClick={() => setMenu(true)} className="flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] text-slate-500"><MoreHorizontal size={20} strokeWidth={1.75} />{tx('עוד')}</button>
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
  // כשאין התאמה מלאה, השרת מחזיר את השמות הקרובים ביותר; מסמנים את זה כדי שלא ייראה כמו תוצאה מדויקת
  const toks = debounced.toLowerCase().replace(/[(),."״׳']/g, ' ').split(/\s+/).filter(Boolean); const dg = debounced.replace(/\D/g, '').replace(/^0+/, '')
  const exact = (c: { full_name: string; email?: string | null; company?: string | null; phone_e164?: string | null }) => { const hay = `${c.full_name} ${c.email ?? ''} ${c.company ?? ''}`.toLowerCase(); return toks.every((t) => hay.includes(t)) || (dg.length >= 3 && (c.phone_e164 ?? '').includes(dg)) }
  const closest = rows.length > 0 && !res.isPlaceholderData && !rows.some(exact)
  const go = (id: string, name: string) => {
    openContact(id); setOpen(false); setQ(''); input.current?.blur()
    setRecent((r) => [{ id, name }, ...r.filter((x) => x.id !== id)].slice(0, 6))
  }
  return (
    <div ref={box} className="relative w-full min-w-0 sm:max-w-[340px]">
      <Search size={16} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input ref={input} value={q} role="combobox" aria-expanded={open} aria-label={tx('חיפוש מתעניין')}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          if (e.key === 'Enter' && rows[active]) go(rows[active].id, rows[active].full_name)
          if (e.key === 'Escape') { setOpen(false); input.current?.blur() }
        }}
        placeholder={tx('חפש מתעניין או חברה...')} className="field !rounded-[4px] !border-line !py-2 !ps-10 !pe-14 lg:!h-[38px] lg:!py-0 lg:!text-[14px]" />
      {q ? <button aria-label={tx('ניקוי')} onClick={() => setQ('')} className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400"><X size={15} /></button>
        : <kbd className="pointer-events-none absolute end-3 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-white px-1.5 text-[10px] text-slate-400 sm:block">Ctrl K</kbd>}
      {open && (searching || recent.length > 0) && (
        <div className="anim-pop absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-pop">
          {!searching && <>
            <div className="bg-slate-50 px-4 py-1.5 text-[11px] font-medium text-slate-500">{tx('נצפו לאחרונה')}</div>
            {recent.map((r) => <button key={r.id} onClick={() => go(r.id, r.name)} className="block w-full px-4 py-2 text-start text-sm text-ink hover:bg-brand-soft">{r.name}</button>)}
          </>}
          {searching && rows.length === 0 && <div className="px-4 py-3 text-sm text-slate-500">{res.isFetching ? tx('מחפש…') : tx('לא נמצאו מתעניינים')}</div>}
          {closest && <div className="bg-[#fdf6dc] px-4 py-1.5 text-[11.5px] text-[#7a5a10]">{tx('לא נמצאה התאמה מדויקת. השמות הקרובים ביותר:')}</div>}
          {rows.map((c, i) => {
            const st = lookups.statuses.find((s) => s.id === c.status_id)
            return (
              <button key={c.id} onMouseEnter={() => setActive(i)} onClick={() => go(c.id, c.full_name)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start ${i === active ? 'bg-brand-soft' : ''}`}>
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{c.full_name || tx('ללא שם')}</span>
                  <span className="num block pg-start text-xs text-slate-500">{c.phone}{c.email ? ` · ${c.email}` : ''}</span></span>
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
  const item = (label: string, hint: string, kind: Parameters<typeof KindIcon>[0]['kind'], fn: () => void) => (
    <button key={label} role="menuitem" onClick={() => { setOpen(false); fn() }} className="flex w-full items-center gap-3 px-4 py-2 text-start hover:bg-[#e9f6fc]">
      <KindIcon kind={kind} size={20} />
      <span className="min-w-0"><span className="block text-sm text-ink">{label}</span><span className="block text-[11px] text-slate-500">{hint}</span></span>
    </button>
  )

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        title={tx('חדש')} className="flex h-9 w-9 items-center justify-center rounded-full text-[#222] hover:bg-slate-100 max-sm:bg-brand max-sm:text-white">
        <PlusCircle size={22} strokeWidth={1.8} className="max-sm:hidden" /><Plus size={20} className="sm:hidden" />
      </button>
      {open && (
        <div role="menu" className="anim-pop absolute end-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-line bg-white py-1.5 shadow-pop">
          {item(tx('הוספת מתעניין'), tx('כרטיס חדש, עם בדיקת כפילות'), 'contact', () => openNewContact(true))}
          {item(tx('הוספת מטלפן'), tx('רישום מהיר משיחה נכנסת'), 'caller', () => openNewContact('caller'))}
          <div className="my-1 border-t border-line" />
          {item(tx('הוספת משימה'), tx('תזכורת לטיפול'), 'task', () => openActivity({ kind: 'task' }))}
          {item(tx('הוספת פגישה'), tx('נכנסת ליומן'), 'meeting', () => openActivity({ kind: 'meeting' }))}
          {item(tx('הוספת הערה'), tx('תיעוד קצר'), 'note', () => openActivity({ kind: 'note' }))}
          <div className="my-1 border-t border-line" />
          {item(tx('הזדמנות מכירה'), tx('פרויקט, דירה ומחיר'), 'opp', () => openOpportunity({}))}
        </div>
      )}
    </div>
  )
}

/** שומר את השפה למשתמש (כדי שתיפתח לו בכל מכשיר) ומחליף אותה מיד */
async function switchLang(userId: string, l: Lang) {
  if (l === lang) return
  try { await api.updateUser(userId, { lang: l }) } catch { /* גם אם השמירה נכשלה, מחליפים במכשיר הזה */ }
  setLang(l)
}

/** העיגול עם האות של המשתמש: שפת הממשק, הפרופיל ויציאה */
function UserMenu() {
  const { user } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h); return () => document.removeEventListener('mousedown', h)
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title={user.full_name} className="flex h-[40px] w-[40px] items-center justify-center rounded-full bg-[#5d4037] text-[18px] text-white hover:brightness-110">{user.full_name.slice(0, 1)}</button>
      {open && (
        <div role="menu" className="anim-pop absolute start-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-line bg-white py-2 shadow-pop">
          <div className="px-4 pb-2"><div className="truncate text-sm font-semibold text-ink">{user.full_name}</div><div className="text-xs text-slate-500">{roleLabel[user.role]}</div></div>
          <div className="border-t border-line px-4 py-2.5">
            <div className="mb-1.5 text-xs text-slate-500">{tx('שפת הממשק')}</div>
            <div className="seg w-full">{(['he', 'en'] as Lang[]).map((l) => <button key={l} type="button" role="menuitemradio" aria-checked={lang === l} data-on={lang === l} className="flex-1" onClick={() => switchLang(user.id, l)}>{langName[l]}</button>)}</div>
          </div>
          <NavLink to="/settings" role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-2.5 border-t border-line px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"><Cog size={16} />{tx('הגדרות')}</NavLink>
          <button role="menuitem" onClick={() => api.signOut()} className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"><LogOut size={16} />{tx('יציאה')}</button>
        </div>
      )}
    </div>
  )
}

/** בחירת פרויקט בסרגל העליון: מפריד את הלידים, ההזדמנויות וסדר היום לפרויקט אחד */
function ProjectSwitch() {
  const { lookups, project, setProject, user, isManager } = useApp()
  // פרויקט נפרד מוצג רק לצוות שלו ולמנהלים
  const list = lookups.projects.filter((p) => p.is_workspace && (p.status !== 'archived' || p.id === project) && (isManager || !p.separate_leads || (p.team_ids ?? []).includes(user.id)))
  if (list.length === 0) return null
  const cur = project === 'main' ? { name: tx('ראשי') } : list.find((p) => p.id === project)
  return (
    <label className={`flex items-center gap-1 rounded-[3px] border px-2 py-1 text-sm ${cur ? 'border-brand bg-brand-soft text-[#1787b8]' : 'border-[#c7c7c7] text-muted'}`}>
      <span className="sr-only">{tx('פרויקט')}</span>
      <Building2 size={15} className="shrink-0" />
      <select aria-label={tx('פרויקט')} value={project} onChange={(e) => setProject(e.target.value)} className="max-w-40 cursor-pointer bg-transparent font-semibold outline-none">
        <option value="">{tx('כל הפרויקטים')}</option>
        <option value="main">{tx('ראשי')}</option>
        {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </label>
  )
}

/** כפתור וואטסאפ בסרגל העליון, עם מספר ההודעות שלא נקראו */
function WaButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const chats = useQuery({ queryKey: ['messages', 'chats'], queryFn: () => api.listChats(), refetchInterval: 60_000, retry: false })
  const n = (chats.data ?? []).reduce((t, c) => t + c.unread, 0)
  return (
    <button type="button" onClick={onToggle} aria-pressed={open} aria-label={tx('וואטסאפ{0}', n ? tx(': {0} הודעות שלא נקראו', n) : '')} title={tx('וואטסאפ')} className={`relative hidden h-8 w-8 items-center justify-center rounded-full bg-[#25d366] text-white shadow-sm hover:bg-[#1ebe5b] sm:flex ${open ? 'ring-2 ring-[#25d366]/40 ring-offset-2' : ''}`}>
      <MessageCircle size={18} strokeWidth={2.2} />
      {n > 0 && <span className="num absolute -end-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-alert px-1 text-[10px] font-bold text-white ring-2 ring-white">{n > 99 ? '99+' : n}</span>}
    </button>
  )
}

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  CalendarDays, ClipboardList, Inbox, LogOut, Menu, PhoneCall, Plus, Search, Settings as Cog, Target, TrendingUp, Users, BarChart3, X,
} from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { roleLabel } from '../lib/util'
import { Badge } from './ui'

const nav = [
  { to: '/', label: 'סדר יום', icon: ClipboardList, end: true },
  { to: '/calendar', label: 'יומן', icon: CalendarDays },
  { to: '/leads', label: 'לידים', icon: Target },
  { to: '/contacts', label: 'מתעניינים', icon: Users },
]
const later = [
  { to: '/soon/sales', label: 'מכירות ומלאי', icon: TrendingUp },
  { to: '/soon/inbox', label: 'הודעות ודיוור', icon: Inbox },
  { to: '/soon/reports', label: 'דוחות', icon: BarChart3 },
  { to: '/soon/telephony', label: 'טלפוניה', icon: PhoneCall },
]

export default function Layout({ children }: { children: ReactNode }) {
  const { user, account } = useApp()
  const [menu, setMenu] = useState(false)

  const link = (n: (typeof nav)[number], muted = false) => (
    <NavLink key={n.to} to={n.to} end={'end' in n ? n.end : false} onClick={() => setMenu(false)}
      className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-white/12 font-medium text-white' : muted ? 'text-white/45 hover:bg-white/5 hover:text-white/70' : 'text-white/75 hover:bg-white/8 hover:text-white'}`}>
      <n.icon size={18} strokeWidth={1.75} />{n.label}
    </NavLink>
  )

  const sidebar = (
    <div className="flex h-full flex-col bg-ink px-3 py-4">
      <div className="mb-5 flex items-center gap-2.5 px-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-sm font-bold text-ink">{account.name.slice(0, 1)}</div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-white">{account.name}</div>
          <div className="text-[11px] text-white/50">CRM נדל"ן</div>
        </div>
      </div>
      <nav className="space-y-0.5">{nav.map((n) => link(n))}</nav>
      <div className="mb-1 mt-5 px-3 text-[11px] font-medium text-white/35">בשלבים הבאים</div>
      <nav className="space-y-0.5">{later.map((n) => link(n, true))}</nav>
      <div className="mt-auto space-y-0.5 border-t border-white/10 pt-3">
        {link({ to: '/settings', label: 'הגדרות', icon: Cog })}
        <button onClick={() => api.signOut()} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-white/75 hover:bg-white/8 hover:text-white">
          <LogOut size={18} strokeWidth={1.75} />יציאה
        </button>
        <div className="flex items-center gap-2.5 px-3 pt-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: user.color }}>{user.full_name.slice(0, 1)}</span>
          <div className="min-w-0 text-xs"><div className="truncate text-white">{user.full_name}</div><div className="text-white/45">{roleLabel[user.role]}</div></div>
        </div>
      </div>
    </div>
  )

  return (
    <div className="flex h-full">
      <aside className="hidden w-56 shrink-0 lg:block">{sidebar}</aside>
      {menu && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setMenu(false)}>
          <div className="absolute inset-0 bg-ink/50" />
          <div className="absolute inset-y-0 right-0 w-64" onClick={(e) => e.stopPropagation()}>{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {api.mode === 'demo' && (
          <div className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">מצב הדגמה: נתוני דוגמה, שום דבר לא נשמר. ליד חדש נכנס בערך כל דקה.</div>
        )}
        <header className="flex items-center gap-2 border-b border-line bg-white px-3 py-2.5 sm:px-5">
          <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="תפריט" onClick={() => setMenu(true)}><Menu size={20} /></button>
          <GlobalSearch />
          <AddMenu />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 lg:pb-0">{children}</main>
        <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${isActive ? 'font-medium text-brand' : 'text-slate-500'}`}>
              <n.icon size={20} strokeWidth={1.75} />{n.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}

function GlobalSearch() {
  const { openContact, lookups } = useApp()
  const [q, setQ] = useState(''); const [debounced, setDebounced] = useState(''); const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const box = useRef<HTMLDivElement>(null); const input = useRef<HTMLInputElement>(null)
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 120); return () => clearTimeout(t) }, [q])
  const res = useQuery({ queryKey: ['contacts', 'search', debounced], queryFn: () => api.searchContacts(debounced), enabled: debounced.trim().length >= 2, placeholderData: (p) => p })
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus() } }
    const click = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('keydown', key); window.addEventListener('mousedown', click)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('mousedown', click) }
  }, [])
  const rows = debounced.trim().length >= 2 ? res.data ?? [] : []
  const go = (id: string) => { openContact(id); setOpen(false); setQ(''); input.current?.blur() }
  return (
    <div ref={box} className="relative min-w-0 flex-1 sm:max-w-md">
      <Search size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input ref={input} value={q} role="combobox" aria-expanded={open} aria-label="חיפוש מתעניין"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, rows.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
          if (e.key === 'Enter' && rows[active]) go(rows[active].id)
          if (e.key === 'Escape') { setOpen(false); input.current?.blur() }
        }}
        placeholder="חיפוש לפי שם, טלפון או מייל" className="field !rounded-full !bg-sand !pr-9 !pl-14" />
      {q ? <button aria-label="ניקוי" onClick={() => setQ('')} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><X size={15} /></button>
        : <kbd className="pointer-events-none absolute left-3 top-1/2 hidden -translate-y-1/2 rounded border border-line bg-white px-1.5 text-[10px] text-slate-400 sm:block">Ctrl K</kbd>}
      {open && debounced.trim().length >= 2 && (
        <div className="anim-pop absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-line bg-white shadow-lg">
          {rows.length === 0 && <div className="px-4 py-3 text-sm text-slate-500">{res.isFetching ? 'מחפש…' : 'לא נמצאו מתעניינים'}</div>}
          {rows.map((c, i) => {
            const st = lookups.statuses.find((s) => s.id === c.status_id)
            return (
              <button key={c.id} onMouseEnter={() => setActive(i)} onClick={() => go(c.id)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-right ${i === active ? 'bg-brand-soft' : ''}`}>
                <span className="min-w-0"><span className="block truncate text-sm font-medium text-ink">{c.full_name || 'ללא שם'}</span>
                  <span className="num block text-xs text-slate-500">{c.phone}{c.email ? ` · ${c.email}` : ''}</span></span>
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
  const { openActivity, openNewContact } = useApp()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const click = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('mousedown', click); return () => window.removeEventListener('mousedown', click)
  }, [])
  const item = (label: string, fn: () => void) => (
    <button key={label} onClick={() => { setOpen(false); fn() }} className="block w-full px-4 py-2.5 text-right text-sm text-slate-700 hover:bg-slate-50">{label}</button>
  )
  return (
    <div ref={ref} className="relative mr-auto">
      <button onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-ink-2">
        <Plus size={16} /><span className="hidden sm:inline">חדש</span>
      </button>
      {open && (
        <div role="menu" className="anim-pop absolute left-0 top-full z-40 mt-1.5 w-44 overflow-hidden rounded-xl border border-line bg-white py-1 shadow-lg">
          {item('מתעניין', () => openNewContact(true))}
          {item('משימה', () => openActivity({ kind: 'task' }))}
          {item('פגישה', () => openActivity({ kind: 'meeting' }))}
          {item('הערה', () => openActivity({ kind: 'note' }))}
          <div className="my-1 border-t border-line" />
          {item('הגדרות', () => nav('/settings'))}
        </div>
      )}
    </div>
  )
}

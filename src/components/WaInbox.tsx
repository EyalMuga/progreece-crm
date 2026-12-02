import { tx, LOCALE } from '../lib/i18n'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Search, UserPlus } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { WaChat, WaNumber } from '../lib/types'
import { Avatar, hue } from './charts'
import { Btn, ErrorNote, Spinner } from './ui'

export const waWhen = (iso: string) => {
  const d = new Date(iso), t = new Date()
  if (d.toDateString() === t.toDateString()) return d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })
  const days = Math.floor((t.getTime() - d.getTime()) / 864e5)
  return days < 7 ? d.toLocaleDateString(LOCALE, { weekday: 'short' }) : d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'numeric' })
}
const media: Record<string, string> = { image: tx('📷 תמונה'), video: tx('🎥 סרטון'), audio: tx('🎤 הודעה קולית'), document: tx('📄 קובץ'), location: tx('📍 מיקום'), contact: tx('👤 איש קשר') }

/** מספרי הוואטסאפ של החברה: של החברה ושל אנשי המכירות, עם שם קצר לכל מספר */
export function useWaNumbers() {
  const { account, user, userName } = useApp()
  const status = useQuery({ queryKey: ['wa', 'status'], queryFn: () => api.waStatus(), staleTime: 60_000 })
  const numbers = status.data?.numbers ?? []
  const label = (n?: WaNumber | null) => !n ? '' : n.user_id ? (n.user_id === user.id ? tx('המספר שלי') : n.label || userName(n.user_id)) : account.name
  const byId = (id?: string | null) => (id ? numbers.find((n) => n.id === id) ?? null : null)
  const live = numbers.filter((n) => n.state === 'authorized')
  return { status, numbers, live, byId, label, mine: numbers.find((n) => n.user_id === user.id) ?? null, company: numbers.find((n) => !n.user_id) ?? null }
}

/** כל השיחות של כל המספרים (משותף לתיבת הוואטסאפ ולחלון הצד) */
export function useWaChats() {
  return useQuery({ queryKey: ['messages', 'chats'], queryFn: () => api.listChats(), refetchInterval: 30_000, retry: false })
}

/** מספר בלי כרטיס: יוצרים מתעניין ומשייכים אליו את השיחה */
export function useCreateFromChat() {
  const qc = useQueryClient()
  const { openContact } = useApp()
  return useMutation({
    mutationFn: async (c: WaChat) => {
      const local = c.phone_e164 ? '0' + c.phone_e164.replace(/^\+972/, '') : ''
      const [first, ...rest] = c.name.startsWith('+') ? ['', ''] : c.name.split(' ')
      const r = await api.ingestLead({ name: [first, ...rest].join(' ').trim() || local, phone: c.phone_e164?.startsWith('+972') ? local : c.phone_e164 ?? '', media: 'WhatsApp', content: c.last_body ?? undefined })
      await api.linkChat(c.chat_id, r.contact_id)
      return r.contact_id
    },
    onSuccess: (id) => { for (const k of ['messages', 'contacts', 'leads']) void qc.invalidateQueries({ queryKey: [k] }); openContact(id) },
  })
}

/** רשימת השיחות: חיפוש, סינון ושורה לכל שיחה */
export function WaChatList({ chats, loading, sel, onSelect, filters = ['all', 'unread', 'unknown'] }: {
  chats: WaChat[]; loading?: boolean; sel: string | null; onSelect: (chatId: string) => void; filters?: ('all' | 'unread' | 'unknown')[]
}) {
  const { userName } = useApp()
  const { numbers, label, byId } = useWaNumbers()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'unread' | 'unknown'>('all')
  const [num, setNum] = useState('')
  const labels = { all: tx('הכל'), unread: tx('לא נקראו'), unknown: tx('בלי כרטיס') }
  const list = useMemo(() => chats.filter((c) =>
    (!num || c.last_connection_id === num)
    && (filter === 'all' || (filter === 'unread' ? c.unread > 0 : !c.contact_id))
    && (!q.trim() || c.name.includes(q.trim()) || (c.phone_e164 ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))), [chats, q, filter, num])
  return (
    <>
      <div className="space-y-2 border-b border-line p-2">
        <label className="relative block"><Search size={15} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input aria-label={tx('חיפוש שיחה')} className="field !rounded-full !ps-8" placeholder={tx('חיפוש שם או טלפון')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <div className="seg w-full [&>button]:flex-1">
          {filters.map((k) => <button key={k} data-on={filter === k} onClick={() => setFilter(k)}>{labels[k]}</button>)}
        </div>
        {numbers.length > 1 && (
          <select aria-label={tx('מספר וואטסאפ')} className="field !h-8 !py-0 text-[13px]" value={num} onChange={(e) => setNum(e.target.value)}>
            <option value="">{tx('כל המספרים')}</option>
            {numbers.map((n) => <option key={n.id} value={n.id}>{label(n)}</option>)}
          </select>
        )}
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto" aria-label={tx('שיחות')}>
        {loading ? <Spinner /> : list.length === 0 ? <li className="p-6 text-center text-sm text-slate-500">{chats.length ? tx('אין שיחות שמתאימות לסינון') : tx('עוד אין שיחות. הודעות נכנסות יופיעו כאן אחרי חיבור המספר.')}</li> : list.map((c) => (
          <li key={c.chat_id}>
            <button onClick={() => onSelect(c.chat_id)} aria-current={sel === c.chat_id}
              className={`flex w-full items-center gap-2.5 border-b border-[#eef0f4] px-3 py-2.5 text-start hover:bg-[#f5f6f8] ${sel === c.chat_id ? 'bg-[#e9f6fc]' : ''}`}>
              <Avatar name={c.name} color={hue(c.name)} size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-2"><span className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'} text-[#111b21]`}>{c.name}</span><span className={`ms-auto shrink-0 text-[11px] ${c.unread ? 'font-semibold text-[#00a884]' : 'text-slate-400'}`}>{waWhen(c.last_at)}</span></span>
                <span className="flex items-center gap-2">
                  <span className="truncate text-[13px] text-[#667781]">{c.last_direction === 'out' ? tx('את/ה: ') : ''}{c.last_body ?? (c.last_media ? media[c.last_media] : '')}</span>
                  {c.unread > 0 && <span className="ms-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#25d366] px-1 text-[11px] font-bold text-white">{c.unread}</span>}
                </span>
                <span className="block truncate text-[11px] text-slate-400">{c.contact_id ? (c.owner_id ? tx('בטיפול {0}', userName(c.owner_id)) : tx('לא משויך')) : tx('מספר בלי כרטיס')}{numbers.length > 1 && byId(c.last_connection_id) ? <> · <span className="text-[#1f8a70]">{label(byId(c.last_connection_id))}</span></> : null}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

/** כותרת של שיחה פתוחה: חזרה, שם, טלפון, וכרטיס מתעניין או יצירת מתעניין */
export function WaChatHeader({ chat, onBack, backAlways = false }: { chat: WaChat; onBack: () => void; backAlways?: boolean }) {
  const { openContact } = useApp()
  const create = useCreateFromChat()
  return (
    <>
      <header className="flex items-center gap-2 border-b border-line bg-[#f0f2f5] px-3 py-2">
        <button className={`rounded p-1 text-slate-500 hover:bg-white ${backAlways ? '' : 'md:hidden'}`} aria-label={tx('חזרה לשיחות')} onClick={onBack}><ArrowRight size={18} className="ltr:-scale-x-100" /></button>
        {chat.contact_id ? (
          <button type="button" onClick={() => openContact(chat.contact_id!)} title={tx('פתיחת כרטיס המתעניין')}
            className="group flex min-w-0 items-center gap-2 rounded-md p-0.5 text-start hover:bg-white">
            <Avatar name={chat.name} color={hue(chat.name)} size={36} />
            <span className="min-w-0"><span className="block truncate font-semibold text-[#111b21] group-hover:text-brand group-hover:underline">{chat.name}</span><span dir="ltr" className="num pg-start block text-xs text-slate-500">{chat.phone_e164}</span></span>
          </button>
        ) : (<>
          <Avatar name={chat.name} color={hue(chat.name)} size={36} />
          <div className="min-w-0"><div className="truncate font-semibold text-[#111b21]">{chat.name}</div><div dir="ltr" className="num pg-start text-xs text-slate-500">{chat.phone_e164}</div></div>
        </>)}
        <div className="ms-auto flex shrink-0 gap-2">
          {chat.contact_id
            ? <Btn size="sm" onClick={() => openContact(chat.contact_id!)}>{tx('כרטיס מתעניין')}</Btn>
            : <Btn size="sm" variant="primary" disabled={create.isPending} onClick={() => create.mutate(chat)}><UserPlus size={14} />{tx('יצירת מתעניין')}</Btn>}
        </div>
      </header>
      {create.error != null && <div className="p-2"><ErrorNote error={create.error} /></div>}
    </>
  )
}

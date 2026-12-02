import { tx, LOCALE } from '../lib/i18n'
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowRight, MessageCircle, RefreshCw, Search, UserPlus } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { WaChat } from '../lib/types'
import WhatsAppChat from '../components/WhatsAppChat'
import { Avatar, hue } from '../components/charts'
import { Btn, Empty, ErrorNote, Spinner } from '../components/ui'

const when = (iso: string) => {
  const d = new Date(iso), t = new Date()
  if (d.toDateString() === t.toDateString()) return d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })
  const days = Math.floor((t.getTime() - d.getTime()) / 864e5)
  return days < 7 ? d.toLocaleDateString(LOCALE, { weekday: 'short' }) : d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'numeric' })
}
const media: Record<string, string> = { image: tx('📷 תמונה'), video: tx('🎥 סרטון'), audio: tx('🎤 הודעה קולית'), document: tx('📄 קובץ'), location: tx('📍 מיקום'), contact: tx('👤 איש קשר') }

/** תיבת וואטסאפ: כל השיחות של המספר של החברה, ושיחה פתוחה לצידן */
export default function WhatsApp() {
  const { userName, openContact, isManager, user } = useApp()
  const [sync, setSync] = useState<{ done: number; total: number; imported: number; finished?: boolean } | null>(null)
  const syncAll = useMutation({
    mutationFn: async () => {
      let offset = 0, imported = 0
      setSync({ done: 0, total: 0, imported: 0 })
      for (let i = 0; i < 200; i++) {
        const r = await api.wa('sync_all', { offset }) as { imported: number; next: number; total: number; done: boolean }
        imported += r.imported; offset = r.next
        setSync({ done: r.next, total: r.total, imported, finished: r.done })
        if (r.done) break
      }
    },
    onSettled: () => { for (const k of ['messages', 'contacts']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const qc = useQueryClient()
  const chats = useQuery({ queryKey: ['messages', 'chats'], queryFn: () => api.listChats(), refetchInterval: 30_000 })
  const status = useQuery({ queryKey: ['wa', 'status'], queryFn: () => api.waStatus(), staleTime: 60_000 })
  const [sel, setSel] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | 'unread' | 'unknown'>('all')
  const list = useMemo(() => (chats.data ?? []).filter((c) =>
    (filter === 'all' || (filter === 'unread' ? c.unread > 0 : !c.contact_id))
    && (!q.trim() || c.name.includes(q.trim()) || (c.phone_e164 ?? '').replace(/\D/g, '').includes(q.replace(/\D/g, '') || '§'))), [chats.data, q, filter])
  const cur = (chats.data ?? []).find((c) => c.chat_id === sel) ?? null
  const unreadTotal = (chats.data ?? []).reduce((t, c) => t + c.unread, 0)

  // מספר בלי כרטיס: יוצרים מתעניין ומשייכים אליו את השיחה
  const create = useMutation({
    mutationFn: async (c: WaChat) => {
      const local = c.phone_e164 ? '0' + c.phone_e164.replace(/^\+972/, '') : ''
      const [first, ...rest] = c.name.startsWith('+') ? ['', ''] : c.name.split(' ')
      const r = await api.ingestLead({ name: [first, ...rest].join(' ').trim() || local, phone: c.phone_e164?.startsWith('+972') ? local : c.phone_e164 ?? '', media: 'WhatsApp', content: c.last_body ?? undefined })
      await api.linkChat(c.chat_id, r.contact_id)
      return r.contact_id
    },
    onSuccess: (id) => { for (const k of ['messages', 'contacts', 'leads']) void qc.invalidateQueries({ queryKey: [k] }); openContact(id) },
  })

  return (
    <div className="flex h-full flex-col p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="page-title flex items-center gap-2"><MessageCircle className="text-[#25d366]" />{tx('וואטסאפ')}</h1>
        {unreadTotal > 0 && <span className="rounded-full bg-[#25d366] px-2 py-0.5 text-xs font-bold text-white">{unreadTotal} {tx('לא נקראו')}</span>}
        <span className="text-sm text-muted">
          {status.data?.configured && status.data.state === 'authorized' ? <>{tx('מחובר')}{status.data.phone ? <> {tx('למספר')} <span dir="ltr" className="num">+{String(status.data.phone).replace(/^\+/, '')}</span></> : ''}</> : tx('לא מחובר')}
        </span>
        {user?.role === 'admin' && status.data?.state === 'authorized' && (
          <Btn className="ms-auto" disabled={syncAll.isPending} onClick={() => syncAll.mutate()} title={tx('מביא למערכת את כל השיחות שנשמרו מהטלפון (עד 90 יום אחורה). לידים לא נפתחים מהיסטוריה.')}>
            <RefreshCw size={15} className={syncAll.isPending ? 'animate-spin' : ''} />
            {syncAll.isPending && sync?.total ? tx('מסנכרן {0}/{1} שיחות', sync.done, sync.total) : sync?.finished ? tx('סונכרנו {0} הודעות', sync.imported) : tx('סנכרון כל השיחות מהטלפון')}
          </Btn>
        )}
        {syncAll.error && <span className="text-xs text-alert">{(syncAll.error as Error).message}</span>}
        {isManager && <Link to="/settings" state={{ section: 'whatsapp' }} className={`${user?.role === 'admin' && status.data?.state === 'authorized' ? '' : 'ms-auto '}text-sm text-brand hover:underline`}>{tx('הגדרות החיבור')}</Link>}
      </div>

      <div className="card flex min-h-0 flex-1 overflow-hidden">
        <aside className={`flex w-full flex-col border-e border-line md:w-80 md:shrink-0 ${sel ? 'hidden md:flex' : 'flex'}`}>
          <div className="space-y-2 border-b border-line p-2">
            <label className="relative block"><Search size={15} className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input aria-label={tx('חיפוש שיחה')} className="field !ps-8" placeholder={tx('חיפוש שם או טלפון')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
            <div className="seg w-full [&>button]:flex-1">
              {([['all', tx('הכל')], ['unread', tx('לא נקראו')], ['unknown', tx('בלי כרטיס')]] as [typeof filter, string][]).map(([k, l]) => <button key={k} data-on={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
            </div>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto" aria-label={tx('שיחות')}>
            {chats.isLoading ? <Spinner /> : list.length === 0 ? <li className="p-6 text-center text-sm text-slate-500">{(chats.data ?? []).length ? tx('אין שיחות שמתאימות לסינון') : tx('עוד אין שיחות. הודעות נכנסות יופיעו כאן אחרי חיבור המספר.')}</li> : list.map((c) => (
              <li key={c.chat_id}>
                <button onClick={() => setSel(c.chat_id)} aria-current={sel === c.chat_id}
                  className={`flex w-full items-center gap-2.5 border-b border-[#eef0f4] px-3 py-2.5 text-start hover:bg-[#f5f6f8] ${sel === c.chat_id ? 'bg-[#e9f6fc]' : ''}`}>
                  <Avatar name={c.name} color={hue(c.name)} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2"><span className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'} text-[#111b21]`}>{c.name}</span><span className={`ms-auto shrink-0 text-[11px] ${c.unread ? 'font-semibold text-[#00a884]' : 'text-slate-400'}`}>{when(c.last_at)}</span></span>
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] text-[#667781]">{c.last_direction === 'out' ? tx('את/ה: ') : ''}{c.last_body ?? (c.last_media ? media[c.last_media] : '')}</span>
                      {c.unread > 0 && <span className="ms-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-[#25d366] px-1 text-[11px] font-bold text-white">{c.unread}</span>}
                    </span>
                    <span className="block truncate text-[11px] text-slate-400">{c.contact_id ? (c.owner_id ? tx('בטיפול {0}', userName(c.owner_id)) : tx('לא משויך')) : tx('מספר בלי כרטיס')}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <section className={`min-w-0 flex-1 flex-col ${sel ? 'flex' : 'hidden md:flex'}`}>
          {!cur ? <div className="m-auto"><Empty title={tx('בוחרים שיחה מהרשימה')} hint={tx('השיחות מתעדכנות בזמן אמת. כל הודעה שנשלחת מכאן יוצאת מהמספר של החברה.')} /></div> : <>
            <header className="flex items-center gap-2 border-b border-line bg-[#f0f2f5] px-3 py-2">
              <button className="rounded p-1 text-slate-500 md:hidden" aria-label={tx('חזרה לשיחות')} onClick={() => setSel(null)}><ArrowRight size={18} className="ltr:-scale-x-100" /></button>
              <Avatar name={cur.name} color={hue(cur.name)} size={36} />
              <div className="min-w-0"><div className="truncate font-semibold text-[#111b21]">{cur.name}</div><div dir="ltr" className="num pg-start text-xs text-slate-500">{cur.phone_e164}</div></div>
              <div className="ms-auto flex gap-2">
                {cur.contact_id
                  ? <Btn size="sm" onClick={() => openContact(cur.contact_id!)}>{tx('כרטיס מתעניין')}</Btn>
                  : <Btn size="sm" variant="primary" disabled={create.isPending} onClick={() => create.mutate(cur)}><UserPlus size={14} />{tx('יצירת מתעניין')}</Btn>}
              </div>
            </header>
            {create.error != null && <div className="p-2"><ErrorNote error={create.error} /></div>}
            <div className="min-h-0 flex-1 p-2">
              <WhatsAppChat key={cur.chat_id} contactId={cur.contact_id ?? undefined} chatId={cur.contact_id ? undefined : cur.chat_id} contactName={cur.name} height="h-full" />
            </div>
          </>}
        </section>
      </div>
      {chats.error != null && <ErrorNote error={chats.error} />}
    </div>
  )
}

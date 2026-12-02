import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { WaLogo } from '../components/icons'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import WhatsAppChat from '../components/WhatsAppChat'
import { WaChatHeader, WaChatList, useWaChats } from '../components/WaInbox'
import { Btn, Empty, ErrorNote } from '../components/ui'

/** תיבת וואטסאפ: כל השיחות של המספר של החברה, ושיחה פתוחה לצידן */
export default function WhatsApp() {
  const { isManager, user } = useApp()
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
  const chats = useWaChats()
  const status = useQuery({ queryKey: ['wa', 'status'], queryFn: () => api.waStatus(), staleTime: 60_000 })
  const loc = useLocation()
  const [sel, setSel] = useState<string | null>((loc.state as { chat?: string } | null)?.chat ?? null)
  const cur = (chats.data ?? []).find((c) => c.chat_id === sel) ?? null
  const unreadTotal = (chats.data ?? []).reduce((t, c) => t + c.unread, 0)

  return (
    <div className="flex h-full flex-col p-3 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="page-title flex items-center gap-2"><WaLogo size={28} />{tx('וואטסאפ')}</h1>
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
          <WaChatList chats={chats.data ?? []} loading={chats.isLoading} sel={sel} onSelect={setSel} />
        </aside>

        <section className={`min-w-0 flex-1 flex-col ${sel ? 'flex' : 'hidden md:flex'}`}>
          {!cur ? <div className="m-auto"><Empty title={tx('בוחרים שיחה מהרשימה')} hint={tx('השיחות מתעדכנות בזמן אמת. כל הודעה שנשלחת מכאן יוצאת מהמספר של החברה.')} /></div> : <>
            <WaChatHeader chat={cur} onBack={() => setSel(null)} />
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

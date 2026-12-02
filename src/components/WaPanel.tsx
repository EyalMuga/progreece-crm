import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Maximize2, Pin, PinOff, X } from 'lucide-react'
import { WaLogo } from './icons'
import { useApp } from '../lib/store'
import WhatsAppChat from './WhatsAppChat'
import { WaChatHeader, WaChatList, useWaChats, useWaNumbers } from './WaInbox'

const PIN_KEY = 'avelon.waPanelPinned'
export const readPinned = () => { try { return localStorage.getItem(PIN_KEY) === '1' } catch { return false } }

/** חלון וואטסאפ בצד המסך (כמו ב-Bmby): רשימת שיחות, ושיחה פתוחה עם שליחה, מכל דף במערכת */
export default function WaPanel({ pinned, onPin, onClose }: { pinned: boolean; onPin: (v: boolean) => void; onClose: () => void }) {
  const nav = useNavigate()
  const { isManager } = useApp()
  const chats = useWaChats()
  const { status, live, mine, company } = useWaNumbers()
  const [sel, setSel] = useState<string | null>(null)
  const cur = (chats.data ?? []).find((c) => c.chat_id === sel) ?? null
  const connected = live.length > 0

  // Esc: חזרה מהשיחה לרשימה, ואז סגירה (כשהחלון לא נעוץ)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || (e.target as HTMLElement)?.closest?.('[role="dialog"]')) return
      if (sel) setSel(null); else if (!pinned) onClose()
    }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [sel, pinned, onClose])

  const pin = (v: boolean) => { try { localStorage.setItem(PIN_KEY, v ? '1' : '0') } catch { /* אין אחסון בדפדפן */ } onPin(v) }
  const icon = 'rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-ink'

  return (
    <aside aria-label={tx('וואטסאפ')}
      className={`flex w-full flex-col border-s border-line bg-white sm:w-[400px] ${pinned ? 'relative shrink-0' : 'absolute inset-y-0 end-0 z-30 shadow-[0_0_24px_rgb(0_0_0/0.18)]'}`}>
      <div className="flex items-center gap-1 border-b border-line px-3 py-2">
        <WaLogo size={24} />
        <h2 className="text-[18px] font-semibold text-ink">{tx('וואטסאפ')}</h2>
        <div className="ms-auto flex items-center">
          <button className={`${icon} hidden lg:block`} onClick={() => pin(!pinned)} aria-pressed={pinned}
            title={pinned ? tx('שחרור החלון (יוצג מעל הדף)') : tx('נעיצת החלון לצד הדף')} aria-label={pinned ? tx('שחרור החלון') : tx('נעיצת החלון')}>
            {pinned ? <PinOff size={17} /> : <Pin size={17} />}
          </button>
          <button className={icon} onClick={() => { onClose(); nav('/whatsapp', { state: { chat: sel } }) }} title={tx('פתיחה במסך מלא')} aria-label={tx('פתיחה במסך מלא')}><Maximize2 size={17} /></button>
          <button className={icon} onClick={onClose} title={tx('סגירה')} aria-label={tx('סגירה')}><X size={18} /></button>
        </div>
      </div>

      {!connected && !status.isLoading && (
        <div className="flex items-center gap-2 border-b border-[#f3d27a] bg-[#fdf6dc] px-3 py-1.5 text-xs text-[#7a5a10]">
          {tx('הוואטסאפ של החברה לא מחובר כרגע.')}
          {isManager && <Link to="/settings" state={{ section: 'whatsapp' }} onClick={onClose} className="ms-auto font-semibold hover:underline">{tx('הגדרות החיבור')}</Link>}
        </div>
      )}
      {cur ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <WaChatHeader chat={cur} onBack={() => setSel(null)} backAlways />
          <div className="min-h-0 flex-1 p-2">
            <WhatsAppChat key={cur.chat_id} contactId={cur.contact_id ?? undefined} chatId={cur.contact_id ? undefined : cur.chat_id} contactName={cur.name} height="h-full" />
          </div>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <WaChatList chats={chats.data ?? []} loading={chats.isLoading} sel={sel} onSelect={setSel} filters={['all', 'unread']} />
          {company && !mine && (
            <Link to="/settings" state={{ section: 'whatsapp' }} onClick={onClose} className="flex items-center gap-2 border-t border-line px-3 py-2.5 text-sm text-brand hover:bg-[#f5f6f8]">
              <WaLogo size={18} />{tx('חיבור הוואטסאפ האישי שלי לאבלון')}
            </Link>
          )}
        </div>
      )}
    </aside>
  )
}

import { tx, LOCALE } from '../lib/i18n'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Check, CheckCheck, FileText, MapPin, Mic, Paperclip, Send, Video } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Message } from '../lib/types'
import { ErrorNote, Spinner } from './ui'
import { useWaNumbers } from './WaInbox'

// היסטוריה נטענת מהטלפון פעם אחת לכל שיחה בכל כניסה למערכת
const historyLoaded = new Set<string>()

const dayLabel = (iso: string) => {
  const d = new Date(iso), t = new Date()
  const y = new Date(); y.setDate(t.getDate() - 1)
  if (d.toDateString() === t.toDateString()) return tx('היום')
  if (d.toDateString() === y.toDateString()) return tx('אתמול')
  return d.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'numeric', year: d.getFullYear() === t.getFullYear() ? undefined : 'numeric' })
}
const time = (iso: string) => new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })

function Ticks({ s }: { s?: string | null }) {
  if (s === 'read') return <CheckCheck size={14} className="text-[#53bdeb]" aria-label={tx('נקרא')} />
  if (s === 'delivered') return <CheckCheck size={14} className="text-slate-400" aria-label={tx('נמסר')} />
  if (s === 'failed' || s === 'noAccount') return <span className="text-[10px] text-alert">{tx('לא נשלח')}</span>
  return <Check size={14} className="text-slate-400" aria-label={tx('נשלח')} />
}

function Media({ m }: { m: Message }) {
  if (!m.media_type) return null
  if (m.media_type === 'image' && m.media_url) return <a href={m.media_url} target="_blank" rel="noreferrer"><img src={m.media_url} alt={m.file_name ?? tx('תמונה')} loading="lazy" className="mb-1 max-h-64 rounded-md object-cover" /></a>
  const icon = m.media_type === 'video' ? <Video size={16} /> : m.media_type === 'audio' ? <Mic size={16} /> : m.media_type === 'location' ? <MapPin size={16} /> : <FileText size={16} />
  const label = m.file_name ?? ({ video: tx('סרטון'), audio: tx('הודעה קולית'), document: tx('קובץ'), location: tx('מיקום'), contact: tx('איש קשר') } as Record<string, string>)[m.media_type] ?? tx('קובץ')
  return m.media_url
    ? <a href={m.media_url} target="_blank" rel="noreferrer" className="mb-1 flex items-center gap-2 rounded-md bg-black/5 px-2 py-1.5 text-[13px] text-[#1787b8] hover:underline">{icon}{label}</a>
    : <div className="mb-1 flex items-center gap-2 text-[13px] text-slate-500">{icon}{label}</div>
}

/** שיחת וואטסאפ בתוך המערכת: לפי מתעניין או לפי מספר שעוד אין לו כרטיס */
export default function WhatsAppChat({ contactId, chatId, contactName, height = 'h-[560px]' }: { contactId?: string; chatId?: string; contactName?: string; height?: string }) {
  const { lookups, userName, isManager, user } = useApp()
  const qc = useQueryClient()
  const key = contactId ?? chatId ?? ''
  const { status, numbers, live, byId, label, mine, company } = useWaNumbers()
  const msgs = useQuery({ queryKey: ['messages', 'chat', key], queryFn: () => api.listMessages({ contactId, chatId }), enabled: !!key })
  const [text, setText] = useState('')
  const [tpl, setTpl] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // מחובר = לפחות מספר אחד של החברה או של הצוות סרוק ופעיל
  const connected = live.length > 0
  const [pick, setPick] = useState<string | null>(null)

  // בפתיחה: טעינת ההיסטוריה מהטלפון (פעם אחת) וסימון ההודעות כנקראו
  useEffect(() => {
    if (!key || !connected) return
    if (!historyLoaded.has(key)) {
      historyLoaded.add(key)
      void api.wa<{ imported: number }>('history', { contact_id: contactId, chat_id: chatId }).then((r) => { if (r.imported) void qc.invalidateQueries({ queryKey: ['messages'] }) }).catch(() => undefined)
    }
  }, [key, connected, contactId, chatId, qc])
  const unread = (msgs.data ?? []).some((m) => m.direction === 'in' && !m.read_at)
  useEffect(() => {
    if (key && unread) void api.wa('read', { contact_id: contactId, chat_id: chatId }).then(() => qc.invalidateQueries({ queryKey: ['messages'] })).catch(() => undefined)
  }, [key, unread, contactId, chatId, qc])
  useLayoutEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [msgs.data?.length, key])

  // מאיזה מספר שולחים: מה שנבחר, אחרת המספר של ההודעה האחרונה בשיחה, אחרת המספר שלי, אחרת של החברה
  const lastConn = [...(msgs.data ?? [])].reverse().find((m) => m.wa_connection_id)?.wa_connection_id
  const isLive = (id?: string | null) => !!id && live.some((n) => n.id === id)
  const from = [pick, lastConn, mine?.id, company?.id].find(isLive) ?? live[0]?.id ?? null
  const send = useMutation({
    mutationFn: (t: string) => api.wa('send', { contact_id: contactId, chat_id: contactId ? undefined : chatId, text: t, connection_id: from ?? undefined }),
    onSuccess: () => { setText(''); for (const k of ['messages', 'activities', 'leads']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const submit = () => { const t = text.trim(); if (t && !send.isPending) send.mutate(t) }
  const first = (contactName ?? '').trim().split(/\s+/)[0] ?? ''
  const fill = (body: string) => body.replace(/\{שם\}/g, first).replace(/\{נציג\}/g, user.full_name.split(' ')[0])

  const list = msgs.data ?? []
  return (
    <div className={`flex ${height} min-h-80 flex-col overflow-hidden rounded-[4px] border border-line bg-[#efeae2]`}>
      {!status.isLoading && !connected && (
        <div className="border-b border-[#f3d27a] bg-[#fdf6dc] px-3 py-2 text-xs text-[#7a5a10]">
          {status.data?.configured ? tx('הוואטסאפ מחובר להגדרות אבל המספר עוד לא נסרק.') : tx('הוואטסאפ עוד לא מחובר למערכת.')}{' '}
          {isManager ? <Link to="/settings" state={{ section: 'whatsapp' }} className="font-semibold underline">{tx('לחיבור בסריקת QR')}</Link> : tx('מנהל המערכת מחבר אותו בהגדרות.')}
        </div>
      )}
      <div ref={box} className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-3" role="log" aria-label={tx('הודעות וואטסאפ')} aria-live="polite">
        {msgs.isLoading ? <Spinner /> : list.length === 0 ? (
          <p className="mx-auto mt-10 max-w-xs rounded-md bg-white/80 px-3 py-2 text-center text-xs text-slate-600">{tx('אין עדיין הודעות בשיחה הזו')}{connected ? tx('. ההודעה הראשונה שתישלח מכאן תגיע ללקוח מהמספר: {0}.', label(byId(from))) : '.'}</p>
        ) : list.map((m, i) => {
          const out = m.direction === 'out'
          const newDay = i === 0 || new Date(list[i - 1].created_at).toDateString() !== new Date(m.created_at).toDateString()
          const who = out ? (m.sender_id ? userName(m.sender_id) : m.sender_name ?? '') : ''
          return (
            <div key={m.id}>
              {newDay && <div className="my-2 text-center"><span className="rounded-md bg-white/90 px-2.5 py-0.5 text-[11px] text-slate-600 shadow-sm">{dayLabel(m.created_at)}</span></div>}
              {/* בממשק בעברית ההודעות שלנו משמאל, של הלקוח מימין */}
              <div className={`flex ${out ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[78%] rounded-lg px-2.5 pb-1 pt-1.5 text-[14px] leading-snug shadow-sm ${out ? 'rounded-se-none bg-[#d9fdd3]' : 'rounded-ss-none bg-white'}`}>
                  {who && <div className="mb-0.5 text-[11px] font-semibold text-[#1f8a70]">{who}</div>}
                  <Media m={m} />
                  {m.body && <p className="whitespace-pre-wrap break-words text-[#111b21]" dir="auto">{m.body}</p>}
                  <div className="mt-0.5 flex items-center justify-end gap-1 text-[10.5px] text-slate-500">
                    {numbers.length > 1 && byId(m.wa_connection_id) && <span className="me-1 text-[#1f8a70]" title={tx('מספר הוואטסאפ של ההודעה')}>{label(byId(m.wa_connection_id))}</span>}
                    <span dir="ltr">{time(m.created_at)}</span>{out && <Ticks s={m.delivery_status} />}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {send.error != null && <div className="px-2"><ErrorNote error={send.error} /></div>}
      {live.length > 1 && (
        <div className="flex items-center gap-2 border-t border-[#d1d7db] bg-[#f0f2f5] px-3 pt-1.5 text-xs text-[#54656f]">
          <label htmlFor={`wa-from-${key}`}>{tx('שליחה מ:')}</label>
          <select id={`wa-from-${key}`} value={from ?? ''} onChange={(e) => setPick(e.target.value)} className="rounded border border-[#d1d7db] bg-white px-1.5 py-0.5 text-xs text-ink">
            {live.map((n) => <option key={n.id} value={n.id}>{label(n)}{n.phone ? ` (+${String(n.phone).replace(/^\+/, '')})` : ''}</option>)}
          </select>
        </div>
      )}
      <div className={`relative flex items-end gap-2 bg-[#f0f2f5] px-2 py-2 ${live.length > 1 ? '' : 'border-t border-[#d1d7db]'}`}>
        <button type="button" onClick={() => setTpl(!tpl)} aria-label={tx('הודעה מוכנה')} title={tx('הודעה מוכנה')} className="rounded-full p-2 text-[#54656f] hover:bg-black/5"><Paperclip size={19} /></button>
        {tpl && (
          <div role="menu" onMouseLeave={() => setTpl(false)} className="anim-pop absolute bottom-full start-2 z-10 mb-1 max-h-64 w-72 overflow-y-auto rounded-[4px] border border-line bg-white py-1 shadow-pop">
            {lookups.templates.filter((t) => t.is_active).map((t) => (
              <button key={t.id} role="menuitem" onClick={() => { setText(fill(t.body)); setTpl(false) }} className="block w-full px-3 py-2 text-start hover:bg-[#e9f6fc]">
                <span className="block text-sm font-semibold text-ink">{t.name}</span><span className="line-clamp-2 block text-xs text-slate-500">{fill(t.body)}</span>
              </button>
            ))}
            {lookups.templates.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">{tx('אין תבניות. מוסיפים בהגדרות ← תבניות הודעה.')}</p>}
          </div>
        )}
        <textarea aria-label={tx('הודעה')} rows={1} value={text} disabled={!connected} placeholder={connected ? tx('הקלדת הודעה') : tx('צריך לחבר את הוואטסאפ כדי לשלוח')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() } }}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-lg border-0 bg-white px-3 py-2 text-[14px] outline-none focus:ring-2 focus:ring-[#25d366]/40 disabled:bg-white/60" />
        <button type="button" onClick={submit} disabled={!connected || !text.trim() || send.isPending} aria-label={tx('שליחה')} title={tx('שליחה (Enter)')}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-white hover:bg-[#008f72] disabled:opacity-40"><Send size={18} className="rtl:-scale-x-100" /></button>
      </div>
    </div>
  )
}

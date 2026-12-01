import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { FbStatus } from '../lib/types'
import { Btn, ErrorNote } from './ui'

const notes: Record<string, [boolean, string]> = {
  ok: [true, tx('ההתחברות לפייסבוק הצליחה. נשאר לבחור עמוד וללחוץ "קבלת לידים".')],
  cancelled: [false, tx('ההתחברות בוטלה בפייסבוק.')],
  expired: [false, tx('פג תוקף הניסיון. לוחצים שוב על "התחברות עם פייסבוק".')],
  nopages: [false, tx('פייסבוק לא החזיר אף עמוד. בחלון ההרשאות צריך לסמן את העמוד, והחשבון צריך להיות מנהל שלו.')],
  error: [false, tx('פייסבוק החזיר שגיאה. בודקים שכתובת החזרה והסוד מוגדרים, ומנסים שוב.')],
}

/** חיבור עמוד פייסבוק לקבלת לידים מטפסי Lead Ads, בלי העתקת טוקנים */
export default function FacebookConnect() {
  const { user } = useApp()
  const qc = useQueryClient()
  const isAdmin = user.role === 'admin'
  const q = useQuery({ queryKey: ['fb-status'], queryFn: () => api.facebook('status'), enabled: isAdmin })
  const set = (d: FbStatus) => qc.setQueryData(['fb-status'], (o: FbStatus | undefined) => ({ ...o, ...d }))
  const start = useMutation({ mutationFn: () => api.facebook('start'), onSuccess: (d) => { if (d.url) window.location.href = d.url } })
  const sub = useMutation({ mutationFn: (id: string) => api.facebook('subscribe', id), onSuccess: set })
  const off = useMutation({ mutationFn: (id: string) => api.facebook('disconnect', id), onSuccess: set })
  // התוצאה חוזרת מפייסבוק בפרמטר fb בכתובת; מציגים פעם אחת ומנקים
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => {
    const p = new URLSearchParams(window.location.search)
    const v = p.get('fb')
    if (!v) return
    setNote(v)
    p.delete('fb')
    window.history.replaceState(null, '', window.location.pathname + (p.size ? `?${p}` : '') + window.location.hash)
  }, [])
  const err = q.error ?? start.error ?? sub.error ?? off.error
  const pages = q.data?.pages ?? []
  const busy = sub.isPending || off.isPending

  return (
    <div className="card p-4 text-[13px] leading-relaxed text-slate-700">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-sm font-semibold text-ink">{tx('לידים מטפסי פייסבוק ואינסטגרם')}</h3>
        {isAdmin && <Btn size="sm" variant="primary" className="ms-auto" disabled={start.isPending || q.isLoading || q.data?.ready === false} onClick={() => start.mutate()}>{pages.length ? tx('התחברות מחדש / עמודים נוספים') : tx('התחברות עם פייסבוק')}</Btn>}
      </div>
      <p className="mt-1 text-xs text-slate-500">{tx('מתחברים עם חשבון הפייסבוק שמנהל את העמוד, מסמנים את העמוד בחלון ההרשאות, וכאן לוחצים "קבלת לידים". כל ליד מטופס נכנס למערכת עם שאלות הטופס והמודעה.')}</p>
      {!isAdmin && <p className="mt-2 text-xs text-slate-500">{tx('רק אדמין מחבר את פייסבוק.')}</p>}
      {note && notes[note] && <p className={`mt-3 rounded-lg px-3 py-2 text-xs ${notes[note][0] ? 'bg-[#eff8e2] text-[#5f9a17]' : 'bg-[#fde6f0] text-alert'}`}>{notes[note][1]}</p>}
      {q.data?.ready === false && (
        <div className="mt-3 rounded-lg bg-sand px-3 py-2 text-xs">
          <p className="font-medium text-ink">{tx('נשארו שתי הגדרות חד-פעמיות:')}</p>
          <ol className="mt-1 list-decimal space-y-1 ps-5">
            <li>{tx('ב-Supabase ← Edge Functions ← Secrets מוסיפים סוד בשם')} <span dir="ltr">FB_APP_SECRET</span> {tx('עם ה-App Secret של האפליקציה.')}</li>
            <li>{tx('ב-Meta for Developers ← Facebook Login ← Settings ← Valid OAuth Redirect URIs מוסיפים:')} <span dir="ltr" className="break-all font-mono">{q.data.redirect}</span></li>
          </ol>
        </div>
      )}
      {pages.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-lg border border-line">
          {pages.map((p) => (
            <li key={p.page_id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <span className="font-medium text-ink">{p.name}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] ${p.subscribed ? 'bg-[#eff8e2] text-[#5f9a17]' : 'bg-slate-100 text-slate-500'}`}>{p.subscribed ? tx('מקבל לידים') : tx('לא פעיל')}</span>
              <span className="ms-auto flex gap-2">
                {!p.subscribed && <Btn size="sm" variant="confirm" disabled={busy} onClick={() => sub.mutate(p.page_id)}>{tx('קבלת לידים')}</Btn>}
                <Btn size="sm" variant="danger" disabled={busy} onClick={() => off.mutate(p.page_id)}>{p.subscribed ? tx('ניתוק') : tx('הסרה')}</Btn>
              </span>
            </li>
          ))}
        </ul>
      )}
      {err != null && <div className="mt-3"><ErrorNote error={err} /></div>}
    </div>
  )
}

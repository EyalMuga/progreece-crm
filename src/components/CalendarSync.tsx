import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { Btn, ErrorNote, Modal } from './ui'

/** סנכרון יומן: קישור מנוי אישי שמציג את הפגישות והמשימות ביומן גוגל, Outlook או אייפון */
export default function CalendarSync({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['calendar-feed'], queryFn: () => api.calendarFeed() })
  const rotate = useMutation({ mutationFn: () => api.calendarFeed(true), onSuccess: (u) => qc.setQueryData(['calendar-feed'], u) })
  // הבחירה נשמרת רק אחרי שהקישור נוצר
  const kq = useQuery({ queryKey: ['calendar-kinds'], queryFn: () => api.calendarKinds(), enabled: !!q.data })
  const setKinds = useMutation({ mutationFn: (k: ('meeting' | 'task')[]) => api.calendarKinds(k), onSuccess: (k) => qc.setQueryData(['calendar-kinds'], k) })
  const kinds = kq.data ?? ['meeting', 'task']
  const mode = kinds.length === 2 ? 'both' : kinds[0]
  const [copied, setCopied] = useState(false)
  const url = q.data ?? ''
  const webcal = url.replace(/^https?:/, 'webcal:')
  const copy = async () => { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  return (
    <Modal title={tx('סנכרון ליומן')} onClose={onClose} wide>
      <div className="space-y-4 text-[13px] leading-relaxed text-slate-700">
        <p>{tx('הפגישות והמשימות הפתוחות שלך, לפי הבחירה למטה, יופיעו ביומן שלך, עם שם הלקוח, הטלפון וקישור לכרטיס. הקישור אישי: מי שמחזיק בו רואה את היומן שלך.')}</p>
        {q.error != null && <ErrorNote error={q.error} />}
        <div className="flex gap-2">
          <input readOnly dir="ltr" aria-label={tx('קישור היומן')} className="field text-xs" value={q.isLoading ? tx('טוען…') : url} onFocus={(e) => e.target.select()} />
          <Btn size="sm" variant="primary" disabled={!url} onClick={copy}>{copied ? tx('הועתק') : tx('העתקה')}</Btn>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-ink">{tx('מה לסנכרן')}</span>
          <div className="seg">
            {([['both', tx('פגישות ומשימות'), ['meeting', 'task']], ['meeting', tx('רק פגישות'), ['meeting']], ['task', tx('רק משימות'), ['task']]] as [string, string, ('meeting' | 'task')[]][]).map(([k, l, v]) => (
              <button key={k} data-on={mode === k} disabled={!q.data || setKinds.isPending} onClick={() => mode !== k && setKinds.mutate(v)}>{l}</button>
            ))}
          </div>
        </div>
        {setKinds.error != null && <ErrorNote error={setKinds.error} />}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card p-3">
            <h3 className="mb-1.5 text-sm font-semibold text-ink">{tx('יומן גוגל')}</h3>
            <p className="mb-2 text-xs text-slate-600">{tx('במחשב: יומנים אחרים ← + ← "מכתובת אתר", ומדביקים את הקישור.')}</p>
            <a className="text-xs font-semibold text-[#1787b8] underline" target="_blank" rel="noreferrer" href={url ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}` : undefined}>{tx('הוספה ליומן גוגל')}</a>
          </div>
          <div className="card p-3">
            <h3 className="mb-1.5 text-sm font-semibold text-ink">Outlook</h3>
            <p className="mb-2 text-xs text-slate-600">{tx('הוספת לוח שנה ← "הרשמה מהאינטרנט", ומדביקים את הקישור.')}</p>
            <a className="text-xs font-semibold text-[#1787b8] underline" target="_blank" rel="noreferrer" href={url ? `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=${encodeURIComponent('Avelon CRM')}` : undefined}>{tx('הוספה ל-Outlook')}</a>
          </div>
          <div className="card p-3">
            <h3 className="mb-1.5 text-sm font-semibold text-ink">{tx('אייפון / Mac')}</h3>
            <p className="mb-2 text-xs text-slate-600">{tx('נפתח ביומן של אפל כלוח שנה רשום.')}</p>
            <a className="text-xs font-semibold text-[#1787b8] underline" href={url ? webcal : undefined}>{tx('הוספה ליומן אפל')}</a>
          </div>
        </div>
        <p className="text-xs text-slate-500">{tx('שינוי הבחירה חל על היומן שכבר הוספת, בלי להוסיף אותו מחדש. הסנכרון חד-כיווני, מה-CRM ליומן. היומן מושך עדכונים בקצב שלו: גוגל בדרך כלל כמה שעות, Outlook ואפל מהר יותר.')}</p>
        <div className="flex items-center gap-2 border-t border-line pt-3">
          <Btn size="sm" variant="danger" disabled={rotate.isPending} onClick={() => rotate.mutate()}>{tx('החלפת קישור')}</Btn>
          <span className="text-xs text-slate-500">{tx('מבטל את הקישור הקודם. צריך להוסיף את החדש ליומן מחדש.')}</span>
        </div>
        {rotate.error != null && <ErrorNote error={rotate.error} />}
      </div>
    </Modal>
  )
}

import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSignature } from 'lucide-react'
import { api } from '../lib/api'
import type { Contact, ContactDoc } from '../lib/types'
import { fmtDateTime } from '../lib/util'
import { Btn, Empty, ErrorNote, Field, Spinner } from './ui'

const SIGN_IL = 'https://sign-il.com'
const stLabel: Record<ContactDoc['status'], string> = { file: tx('קובץ'), sent: tx('ממתין לחתימה'), viewed: tx('נצפה'), signed: tx('נחתם'), declined: tx('סורב'), expired: tx('פג תוקף') }
const stColor: Record<ContactDoc['status'], string> = { file: 'bg-slate-100 text-slate-600', sent: 'bg-[#fff4d6] text-[#9a6b00]', viewed: 'bg-[#e3f3fb] text-[#1787b8]', signed: 'bg-[#eff8e2] text-[#5f9a17]', declined: 'bg-[#fde6f0] text-alert', expired: 'bg-slate-100 text-slate-500' }

/** מסמכים לחתימה דיגיטלית בתיק הלקוח. שולחים ב-Sign-IL, והסטטוס מתעדכן כאן לבד כשה-Webhook מחובר. */
export default function ContactDocs({ c }: { c: Contact }) {
  const qc = useQueryClient()
  const key = ['documents', c.id]
  const q = useQuery({ queryKey: key, queryFn: () => api.contactDocs(c.id) })
  const refresh = () => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['activities'] }) }
  const [name, setName] = useState('')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const add = useMutation({
    mutationFn: () => api.saveContactDoc({ contact_id: c.id, name: name.trim(), doc_type: 'signature', status: 'sent', provider: 'sign-il', sign_url: link.trim() || null, sent_at: new Date().toISOString() }),
    onSuccess: () => { setName(''); setLink(''); refresh() },
  })
  const set = useMutation({ mutationFn: (p: { id: string; status: ContactDoc['status'] }) => api.saveContactDoc({ id: p.id, status: p.status, signed_at: p.status === 'signed' ? new Date().toISOString() : null }), onSuccess: refresh })
  const del = useMutation({ mutationFn: (id: string) => api.saveContactDoc({ id, deleted_at: new Date().toISOString() }), onSuccess: refresh })
  const details = [c.full_name, c.phone, c.email].filter(Boolean).join('\n')
  const rows = q.data ?? []

  return (
    <div className="space-y-3">
      <section className="card p-4">
        <header className="mb-2 flex items-center gap-2"><FileSignature size={16} className="text-brand" /><h3 className="text-sm font-bold text-ink">{tx('שליחת מסמך לחתימה דיגיטלית')}</h3></header>
        <ol className="mb-3 list-decimal space-y-1 ps-5 text-xs text-slate-600">
          <li>{tx('פותחים את Sign-IL, מעלים את המסמך ושולחים ללקוח בוואטסאפ או במייל.')}</li>
          <li>{tx('רושמים כאן את שם המסמך, כדי שיופיע בתיק הלקוח כ"ממתין לחתימה".')}</li>
          <li>{tx('כשהלקוח חותם, הסטטוס מתעדכן לבד (אם ה-Webhook של Sign-IL מחובר במרכז הממשקים). אחרת מסמנים "נחתם" ידנית.')}</li>
        </ol>
        <div className="mb-3 flex flex-wrap gap-2">
          <a href={SIGN_IL} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-lg border border-transparent bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-ink-2">{tx('פתיחת Sign-IL')}</a>
          <Btn size="sm" disabled={!details} onClick={async () => { await navigator.clipboard.writeText(details); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>{copied ? tx('הועתק') : tx('העתקת פרטי החותם')}</Btn>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('שם המסמך')}><input className="field" placeholder={tx('בקשת הרשמה, הסכם, ייפוי כוח…')} value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label={tx('קישור החתימה (לא חובה)')}><input className="field" dir="ltr" value={link} onChange={(e) => setLink(e.target.value)} /></Field>
        </div>
        <div className="mt-3"><Btn variant="confirm" disabled={!name.trim() || add.isPending} onClick={() => add.mutate()}>{tx('רישום כממתין לחתימה')}</Btn></div>
        {(add.error ?? set.error ?? del.error) != null && <div className="mt-3"><ErrorNote error={add.error ?? set.error ?? del.error} /></div>}
      </section>

      <section className="card overflow-hidden">
        <header className="border-b border-line px-4 py-2.5"><h3 className="text-sm font-bold text-ink">{tx('מסמכי המתעניין')}</h3></header>
        {q.isLoading ? <Spinner /> : rows.length === 0 ? <Empty title={tx('עוד אין מסמכים')} hint={tx('מסמך שנשלח לחתימה יופיע כאן עם הסטטוס שלו.')} /> : (
          <ul className="divide-y divide-line">
            {rows.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-[13px]">
                <span className="font-medium text-ink">{d.name}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${stColor[d.status]}`}>{stLabel[d.status]}</span>
                <span className="text-xs text-slate-500">{d.signed_at ? tx('נחתם {0}', fmtDateTime(d.signed_at)) : tx('נשלח {0}', fmtDateTime(d.sent_at ?? d.created_at))}</span>
                <span className="ms-auto flex flex-wrap items-center gap-2">
                  {d.signed_url && <a className="text-xs font-semibold text-[#1787b8] underline" href={d.signed_url} target="_blank" rel="noreferrer">{tx('המסמך החתום')}</a>}
                  {!d.signed_url && d.sign_url && <a className="text-xs font-semibold text-[#1787b8] underline" href={d.sign_url} target="_blank" rel="noreferrer">{tx('קישור החתימה')}</a>}
                  {(d.status === 'sent' || d.status === 'viewed') && <Btn size="sm" disabled={set.isPending} onClick={() => set.mutate({ id: d.id, status: 'signed' })}>{tx('סימון כנחתם')}</Btn>}
                  <button type="button" className="text-xs text-slate-500 hover:underline" disabled={del.isPending} onClick={() => del.mutate(d.id)}>{tx('הסרה')}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

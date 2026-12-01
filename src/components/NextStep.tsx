import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { onNextStep } from '../lib/nextStep'
import { useApp } from '../lib/store'
import { addDays, toLocalInput } from '../lib/util'
import { useReasons } from './NotRelevant'
import { useScore } from '../lib/scores'
import { Btn, ErrorNote, Field, Modal } from './ui'

type Kind = 'task' | 'followup' | 'future' | 'nr'
const kinds: [Kind, string, string][] = [
  ['task', tx('משימה'), tx('פעולה קונקרטית בתאריך קרוב')],
  ['followup', tx('פולואפ עתידי'), tx('לחזור אליו בעוד זמן')],
  ['future', tx('רלוונטי לפרויקט עתידי'), tx('לעדכן כשיהיה פרויקט מתאים')],
  ['nr', tx('לא רלוונטי'), tx('סוגרים, עם סיבה')],
]
const at10 = (d: Date) => { const x = new Date(d); x.setHours(10, 0, 0, 0); if (x.getDay() === 5) x.setDate(x.getDate() + 2); if (x.getDay() === 6) x.setDate(x.getDate() + 1); return x }
const mergeReason = (cur: string | null | undefined, r: string) => (!r ? cur ?? null : !cur ? r : cur.includes(r) ? cur : `${cur} · ${r}`)

/** מאזין לבקשות "צעד הבא" מכל המסכים ומציג את החלון. מוצג פעם אחת באפליקציה. */
export default function NextStepHost() {
  const [contactId, setContactId] = useState<string | null>(null)
  useEffect(() => onNextStep((id) => setContactId((cur) => cur ?? id)), [])
  if (!contactId) return null
  return <NextStepDialog key={contactId} contactId={contactId} onClose={() => setContactId(null)} />
}

/** כל ליד מסתיים במשימה, בפולואפ עתידי, בהמתנה לפרויקט עתידי (שניהם עם משימה), או בלא רלוונטי עם סיבה */
export function NextStepDialog({ contactId, onClose }: { contactId: string; onClose: () => void }) {
  const { lookups, user } = useApp()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['contacts', 'one', contactId], queryFn: () => api.getContact(contactId) })
  const c = q.data
  const { reasons } = useReasons()
  const sc = useScore(contactId)
  const [kind, setKind] = useState<Kind>('task')
  const [subject, setSubject] = useState('')
  const tip = sc.data?.suggest_subject && sc.data.action_code !== 'set_next' ? sc.data : null
  const [when, setWhen] = useState(toLocalInput(at10(addDays(new Date(), 1))))
  const [projectId, setProjectId] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [free, setFree] = useState('')
  const reason = [...picked, free.trim()].filter(Boolean).join(', ')
  const choose = (k: Kind) => {
    setKind(k)
    if (k === 'task') setWhen(toLocalInput(at10(addDays(new Date(), 1))))
    if (k === 'followup') setWhen(toLocalInput(at10(addDays(new Date(), 30))))
    if (k === 'future') setWhen(toLocalInput(at10(addDays(new Date(), 90))))
  }
  const save = useMutation({
    mutationFn: async () => {
      if (!c) return
      if (kind === 'nr') { await api.updateContact(c.id, { not_relevant: true, objections: mergeReason(c.objections, reason) }); return }
      const proj = lookups.projects.find((p) => p.id === projectId)?.name
      const title = kind === 'task' ? subject.trim() || tx('משימת המשך') : kind === 'followup' ? tx('פולואפ עתידי{0}', subject.trim() ? ': ' + subject.trim() : '') : tx('רלוונטי לפרויקט עתידי{0}{1}', proj ? ': ' + proj : '', subject.trim() ? ' · ' + subject.trim() : '')
      const start = new Date(when)
      await api.createActivity({ kind: 'task', contact_id: c.id, subject: title, owner_id: c.owner_id ?? user.id, status: 'open', start_at: start.toISOString(), end_at: new Date(start.getTime() + 30 * 6e4).toISOString(), custom: { next_step: kind } })
      if (kind === 'future' && projectId) await api.updateContact(c.id, { waiting_for_project_id: projectId })
    },
    onSuccess: () => { for (const k of ['activities', 'leads', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }); onClose() },
  })
  const valid = kind === 'nr' ? !!reason : !!when && new Date(when) > new Date()
  const quick = (days: number) => setWhen(toLocalInput(at10(addDays(new Date(), days))))

  return (
    <Modal title={tx('מה הצעד הבא{0}?', c?.full_name ? tx(' עם ') + c.full_name : '')} onClose={onClose}
      footer={<><button type="button" className="me-auto text-xs text-slate-500 hover:underline" onClick={onClose}>{tx('לא עכשיו')}</button><Btn variant="confirm" className="!px-8" disabled={!valid || !c || save.isPending} onClick={() => save.mutate()}>{save.isPending ? tx('שומר…') : tx('שמירה')}</Btn></>}>
      <div className="space-y-3 text-[13px] text-slate-700">
        <p className="text-xs text-slate-500">{tx('למתעניין לא נשארה משימה פתוחה. כל ליד מסתיים במשימה, או בלא רלוונטי עם סיבה.')}</p>
        {tip && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-soft px-3 py-2">
            <span className="font-semibold text-[#1787b8]">{tx('מומלץ')}</span><span className="text-[#2f3a43]">{tip.action_text}</span>
            <Btn size="sm" className="ms-auto" onClick={() => { setKind('task'); setSubject(tip.suggest_subject!); setWhen(toLocalInput(tip.suggest_days ? at10(addDays(new Date(), tip.suggest_days)) : new Date(Date.now() + 36e5))) }}>{tx('שימוש בהצעה')}</Btn>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          {kinds.map(([k, l, about]) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => choose(k)} className={`rounded-lg border px-3 py-2 text-start ${kind === k ? (k === 'nr' ? 'border-alert bg-[#fde6f0]' : 'border-brand bg-brand-soft') : 'border-line bg-white hover:border-brand'}`}>
              <b className="block text-sm font-semibold text-ink">{l}</b><span className="text-[11px] text-slate-500">{about}</span>
            </button>
          ))}
        </div>

        {kind !== 'nr' && (
          <>
            {kind === 'future' && (
              <Field label={tx('לאיזה פרויקט הוא ממתין (לא חובה)')}><select className="field" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">{tx('עוד לא ידוע')}</option>{lookups.projects.filter((p) => p.status !== 'archived').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            )}
            <Field label={kind === 'task' ? tx('מה צריך לעשות') : tx('הערה (לא חובה)')}><input className="field" placeholder={kind === 'task' ? tx('להתקשר שוב, לשלוח מפרט…') : ''} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
            <div className="flex flex-wrap items-end gap-2">
              <Field label={tx('מתי')}><input type="datetime-local" className="field" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {(kind === 'task' ? [[1, tx('מחר')], [2, tx('יומיים')], [7, tx('שבוע')]] : [[14, tx('שבועיים')], [30, tx('חודש')], [90, tx('3 חודשים')], [180, tx('חצי שנה')]] as [number, string][]).map(([d, l]) => (
                  <button key={l as string} type="button" onClick={() => quick(d as number)} className="rounded-full border border-line bg-white px-2.5 py-1 text-xs text-slate-600 hover:border-brand">{l}</button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-500">{tx('תיפתח משימה לאיש המכירות של המתעניין, והיא תופיע ביומן ובסדר היום שלו בתאריך הזה.')}</p>
          </>
        )}

        {kind === 'nr' && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {reasons.map((r) => { const on = picked.includes(r); return <button key={r} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== r) : [...picked, r])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-alert bg-alert text-white' : 'border-line bg-white text-slate-600 hover:border-alert'}`}>{r}</button> })}
            </div>
            <Field label={tx('סיבה אחרת')}><input className="field" value={free} onChange={(e) => setFree(e.target.value)} /></Field>
            {!reason && <p className="text-xs text-alert">{tx('צריך לבחור או לכתוב סיבה.')}</p>}
          </>
        )}
        {(q.error ?? save.error) != null && <ErrorNote error={q.error ?? save.error} />}
      </div>
    </Modal>
  )
}

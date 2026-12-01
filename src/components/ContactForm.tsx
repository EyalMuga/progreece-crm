import { tx, SUBJ_INCOMING } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { Btn, ErrorNote, Field, Modal } from './ui'

/** הוספת מתעניין, עם זיהוי כפילות לפי טלפון/מייל תוך כדי הקלדה */
export default function ContactForm({ onClose, caller = false }: { onClose: () => void; caller?: boolean }) {
  const { user, lookups, openContact } = useApp()
  const qc = useQueryClient()
  const [f, setF] = useState({ first_name: '', last_name: '', phone: '', email: '', city: '', owner_id: user.id, media: '', project: '', content: '', status_id: '', party_type: '', notes: '', consent: false })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const [probe, setProbe] = useState({ phone: '', email: '' })
  useEffect(() => { const t = setTimeout(() => setProbe({ phone: f.phone, email: f.email }), 300); return () => clearTimeout(t) }, [f.phone, f.email])
  const dup = useQuery({
    queryKey: ['contacts', 'dup', probe], queryFn: () => api.findDuplicates(probe.phone, probe.email),
    enabled: probe.phone.replace(/\D/g, '').length >= 9 || probe.email.includes('@'),
  })
  const dups = dup.data ?? []

  const save = useMutation({
    mutationFn: async () => {
      let id: string
      if (caller || f.media || f.content) {
        const r = await api.ingestLead({ direction: 'inbound', name: `${f.first_name} ${f.last_name}`.trim(), phone: f.phone, email: f.email || undefined, media: f.media || undefined, project: f.project || undefined, content: f.content || undefined, city: f.city || undefined, rep_id: f.owner_id })
        id = r.contact_id
      } else {
      const c = await api.createContact({ first_name: f.first_name.trim(), last_name: f.last_name.trim() || null, phone: f.phone.trim() || null, email: f.email.trim() || null, city: f.city.trim() || null, owner_id: f.owner_id })
        id = c.id
      }
      const extra: Record<string, unknown> = {}
      if (f.status_id) extra.status_id = f.status_id
      if (f.party_type) extra.party_type = f.party_type
      if (f.notes.trim()) extra.notes = f.notes.trim()
      if (f.consent) { extra.consent_whatsapp = true; extra.consent_sms = true }
      if (Object.keys(extra).length) await api.updateContact(id, extra)
      if (caller) await api.createActivity({ kind: 'call', contact_id: id, subject: SUBJ_INCOMING, body: f.content || null, owner_id: f.owner_id, status: 'done', start_at: new Date().toISOString() })
      return id
    },
    onSuccess: (id) => { for (const k of ['contacts', 'leads']) void qc.invalidateQueries({ queryKey: [k] }); onClose(); openContact(id) },
  })
  const valid = f.first_name.trim() && (f.phone.trim() || f.email.trim())

  return (
    <Modal title={caller ? tx('מטלפן: רישום משיחה נכנסת') : tx('מתעניין חדש')} onClose={onClose}
      footer={<><Btn onClick={onClose}>{tx('ביטול')}</Btn><Btn variant="confirm" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{dups.length ? tx('ליצור בכל זאת') : tx('יצירה')}</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tx('שם פרטי')}><input className="field" autoFocus value={f.first_name} onChange={set('first_name')} /></Field>
        <Field label={tx('שם משפחה')}><input className="field" value={f.last_name} onChange={set('last_name')} /></Field>
        <Field label={tx('נייד')}><input className="field" dir="ltr" inputMode="tel" value={f.phone} onChange={set('phone')} /></Field>
        <Field label={tx('מייל')}><input className="field" dir="ltr" type="email" value={f.email} onChange={set('email')} /></Field>
        {dups.length > 0 && (
          <div className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="mb-1.5 font-medium text-amber-900">{tx('כבר קיים מתעניין עם הטלפון או המייל הזה:')}</p>
            {dups.map((c) => (
              <button key={c.id} onClick={() => { onClose(); openContact(c.id) }} className="flex w-full justify-between rounded px-2 py-1 text-start hover:bg-amber-100">
                <span className="font-medium">{c.full_name}</span><span className="num text-xs text-amber-800">{c.phone} {tx('· פתיחת הכרטיס')}</span>
              </button>
            ))}
          </div>
        )}
        {!caller && <Field label={tx('עיר')}><input className="field" value={f.city} onChange={set('city')} /></Field>}
        <Field label={tx('בטיפול של')}>
          <select className="field" value={f.owner_id} onChange={set('owner_id')}>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>
        </Field>
        <Field label={tx('מקור הגעה')}>
          <select className="field" value={f.media} onChange={set('media')}><option value="">{tx('ללא')}</option>{lookups.media.filter((m) => m.is_active).map((m) => <option key={m.id}>{m.name}</option>)}</select>
        </Field>
        <Field label={tx('פרויקט')}>
          <select className="field" value={f.project} onChange={set('project')}><option value="">{tx('ללא')}</option>{lookups.projects.map((p) => <option key={p.id}>{p.name}</option>)}</select>
        </Field>
        {!caller && <>
          <Field label={tx('סטטוס')}><select className="field" value={f.status_id} onChange={set('status_id')}><option value="">{tx('ברירת מחדל')}</option>{lookups.statuses.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label={tx('קונה / מוכר')}><select className="field" value={f.party_type} onChange={set('party_type')}><option value="">{tx('לא הוגדר')}</option><option value="buyer">{tx('קונה')}</option><option value="seller">{tx('מוכר')}</option></select></Field>
        </>}
        <Field label={caller ? tx('על מה דיברנו') : tx('תוכן הפנייה')} className="col-span-2"><textarea className="field" value={f.content} onChange={set('content')} /></Field>
        {!caller && <Field label={tx('הערות')} className="col-span-2"><textarea className="field" value={f.notes} onChange={set('notes')} /></Field>}
        <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />{tx('אישר לקבל הודעות WhatsApp / SMS')}</label>
        <p className="col-span-2 text-xs text-slate-500">{caller ? tx('נפתח ליד ונרשמת שיחה נכנסת בתיק המתעניין.') : tx('בחירת מקור הגעה או תוכן פנייה פותחת גם ליד בטבלת הלידים.')}</p>
        {save.error != null && <div className="col-span-2"><ErrorNote error={save.error} /></div>}
      </div>
    </Modal>
  )
}

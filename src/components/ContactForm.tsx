import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { Btn, ErrorNote, Field, Modal } from './ui'

/** הוספת מתעניין, עם זיהוי כפילות לפי טלפון/מייל תוך כדי הקלדה */
export default function ContactForm({ onClose }: { onClose: () => void }) {
  const { user, lookups, openContact } = useApp()
  const qc = useQueryClient()
  const [f, setF] = useState({ first_name: '', last_name: '', phone: '', email: '', city: '', owner_id: user.id, media: '', project: '', content: '' })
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
      if (f.media || f.content) {
        const r = await api.ingestLead({ name: `${f.first_name} ${f.last_name}`.trim(), phone: f.phone, email: f.email || undefined, media: f.media || undefined, project: f.project || undefined, content: f.content || undefined, city: f.city || undefined, rep_id: f.owner_id })
        return r.contact_id
      }
      const c = await api.createContact({ first_name: f.first_name.trim(), last_name: f.last_name.trim() || null, phone: f.phone.trim() || null, email: f.email.trim() || null, city: f.city.trim() || null, owner_id: f.owner_id })
      return c.id
    },
    onSuccess: (id) => { for (const k of ['contacts', 'leads']) void qc.invalidateQueries({ queryKey: [k] }); onClose(); openContact(id) },
  })
  const valid = f.first_name.trim() && (f.phone.trim() || f.email.trim())

  return (
    <Modal title="מתעניין חדש" onClose={onClose}
      footer={<><Btn onClick={onClose}>ביטול</Btn><Btn variant="primary" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{dups.length ? 'ליצור בכל זאת' : 'יצירה'}</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="שם פרטי"><input className="field" autoFocus value={f.first_name} onChange={set('first_name')} /></Field>
        <Field label="שם משפחה"><input className="field" value={f.last_name} onChange={set('last_name')} /></Field>
        <Field label="נייד"><input className="field" dir="ltr" inputMode="tel" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="מייל"><input className="field" dir="ltr" type="email" value={f.email} onChange={set('email')} /></Field>
        {dups.length > 0 && (
          <div className="col-span-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="mb-1.5 font-medium text-amber-900">כבר קיים מתעניין עם הטלפון או המייל הזה:</p>
            {dups.map((c) => (
              <button key={c.id} onClick={() => { onClose(); openContact(c.id) }} className="flex w-full justify-between rounded px-2 py-1 text-right hover:bg-amber-100">
                <span className="font-medium">{c.full_name}</span><span className="num text-xs text-amber-800">{c.phone} · פתיחת הכרטיס</span>
              </button>
            ))}
          </div>
        )}
        <Field label="עיר"><input className="field" value={f.city} onChange={set('city')} /></Field>
        <Field label="בטיפול של">
          <select className="field" value={f.owner_id} onChange={set('owner_id')}>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>
        </Field>
        <Field label="מקור הגעה">
          <select className="field" value={f.media} onChange={set('media')}><option value="">ללא</option>{lookups.media.filter((m) => m.is_active).map((m) => <option key={m.id}>{m.name}</option>)}</select>
        </Field>
        <Field label="פרויקט">
          <select className="field" value={f.project} onChange={set('project')}><option value="">ללא</option>{lookups.projects.map((p) => <option key={p.id}>{p.name}</option>)}</select>
        </Field>
        <Field label="תוכן הפנייה" className="col-span-2"><textarea className="field" value={f.content} onChange={set('content')} /></Field>
        <p className="col-span-2 text-xs text-slate-500">בחירת מקור הגעה או תוכן פנייה פותחת גם ליד בטבלת הלידים.</p>
        {save.error != null && <div className="col-span-2"><ErrorNote error={save.error} /></div>}
      </div>
    </Modal>
  )
}

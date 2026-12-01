import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp, type ActivityInit } from '../lib/store'
import type { ActivityInput, ActivityKind } from '../lib/types'
import { kindLabel, toLocalInput } from '../lib/util'
import { Btn, ErrorNote, Field, Modal } from './ui'

const kinds: ActivityKind[] = ['task', 'meeting', 'note', 'call', 'email', 'service']
const reminders: [string, string][] = [['', 'ללא תזכורת'], ['0', 'בזמן'], ['15', '15 דקות לפני'], ['30', '30 דקות לפני'], ['45', '45 דקות לפני'], ['60', 'שעה לפני']]

export default function ActivityForm({ init, onClose }: { init: ActivityInit; onClose: () => void }) {
  const { user, lookups } = useApp()
  const qc = useQueryClient()
  const a = init.activity
  const defStart = init.start ?? (() => { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d })()
  const [kind, setKind] = useState<ActivityKind>(a?.kind ?? init.kind ?? 'task')
  const [contactId, setContactId] = useState<string | null>(a?.contact_id ?? init.contactId ?? null)
  const [contactName, setContactName] = useState(a?.contact_name ?? init.contactName ?? '')
  const [subject, setSubject] = useState(a?.subject ?? '')
  const [body, setBody] = useState(a?.body ?? '')
  const [start, setStart] = useState(toLocalInput(a?.start_at ? new Date(a.start_at) : defStart))
  const [end, setEnd] = useState(toLocalInput(a?.end_at ? new Date(a.end_at) : new Date(defStart.getTime() + 60 * 6e4)))
  const [location, setLocation] = useState(a?.location ?? '')
  const [ownerId, setOwnerId] = useState(a?.owner_id ?? init.ownerId ?? user.id)
  const [participants, setParticipants] = useState<string[]>(a?.participants ?? [])
  const [reminder, setReminder] = useState(a?.reminder_minutes != null ? String(a.reminder_minutes) : '15')
  const [isPrivate, setPrivate] = useState(a?.is_private ?? false)
  const [autoSms, setAutoSms] = useState(a?.auto_sms ?? false)
  const [custom, setCustom] = useState<Record<string, unknown>>(a?.custom ?? {})
  const [priority, setPriority] = useState(a?.priority ?? 'normal')
  const [mediaId, setMediaId] = useState(a?.media_id ?? '')
  const [fileUrl, setFileUrl] = useState(a?.file_url ?? '')
  const [status, setStatus] = useState(a?.status ?? 'open')
  const [avail, setAvail] = useState(false)
  const [added, setAdded] = useState(0)
  const timed = kind !== 'note'
  const fields = lookups.customFields.filter((f) => f.entity === 'activity' && f.is_active && (kind === 'meeting' || f.key !== 'meeting_place'))

  // סיום אוטומטי שעה אחרי ההתחלה
  useEffect(() => {
    if (a) return
    const s = new Date(start)
    if (!isNaN(s.getTime())) setEnd(toLocalInput(new Date(s.getTime() + (kind === 'meeting' ? 60 : 30) * 6e4)))
  }, [start, kind, a])

  // בדיקת זמינות נציגים: פעילויות חופפות של המשתתפים בטווח שנבחר
  const people = [ownerId, ...participants].filter(Boolean) as string[]
  const busy = useQuery({
    queryKey: ['activities', 'avail', start, end, people],
    queryFn: () => api.listActivities({ from: new Date(new Date(start).getTime() - 12 * 36e5).toISOString(), to: new Date(end).toISOString(), ownerIds: people, kinds: ['task', 'meeting'], status: 'open' }),
    enabled: avail && timed && !isNaN(new Date(start).getTime()) && !isNaN(new Date(end).getTime()),
  })
  const clashes = (busy.data ?? []).filter((x) => x.id !== a?.id && x.start_at && x.start_at < new Date(end).toISOString() && (x.end_at ?? x.start_at) > new Date(start).toISOString())

  const save = useMutation({
    mutationFn: async (_more: boolean) => {
      const payload: ActivityInput = {
        kind, contact_id: contactId, subject: subject.trim() || null, body: body.trim() || null,
        start_at: timed ? new Date(start).toISOString() : null, end_at: timed ? new Date(end).toISOString() : null,
        location: kind === 'meeting' ? location.trim() || null : null, owner_id: ownerId, participants,
        reminder_minutes: timed && reminder !== '' ? Number(reminder) : null, is_private: isPrivate, auto_sms: autoSms, custom, priority, media_id: mediaId || null, file_url: fileUrl.trim() || null,
        status: a ? status : kind === 'note' ? 'done' : 'open',
      }
      if (a) await api.updateActivity(a.id, payload); else await api.createActivity(payload)
    },
    onSuccess: (_d, more) => {
      for (const k of ['activities', 'leads', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] })
      if (more) { setSubject(''); setBody(''); setAdded((n) => n + 1) } else onClose()
    },
  })
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(false) }

  return (
    <Modal title={a ? `עריכת ${kindLabel[kind]}` : `${kindLabel[kind]} חדשה`} onClose={onClose} wide
      footer={<>{added > 0 && <span className="ml-auto text-xs text-ok">נשמרו {added}</span>}<Btn onClick={onClose}>ביטול</Btn>{!a && <Btn variant="primary" disabled={save.isPending} onClick={() => save.mutate(true)}>שמור והוסף</Btn>}<Btn variant="confirm" disabled={save.isPending} onClick={() => save.mutate(false)}>{save.isPending ? 'שומר…' : 'אישור'}</Btn></>}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <div className="col-span-2 flex flex-wrap items-center gap-1.5">
          <label className="order-last mr-auto flex cursor-pointer items-center gap-2 text-xs text-slate-600">חסוי
            <input type="checkbox" className="peer sr-only" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
            <span className="relative h-5 w-9 rounded-full bg-slate-200 transition-colors after:absolute after:right-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand peer-checked:after:-translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" />
          </label>
          {kinds.map((k) => (
            <button type="button" key={k} onClick={() => setKind(k)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${kind === k ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600'}`}>{kindLabel[k]}</button>
          ))}
        </div>
        <ContactPicker className="col-span-2" id={contactId} name={contactName} onPick={(id, name) => { setContactId(id); setContactName(name) }} />
        <Field label="נושא" className="col-span-2"><input className="field" value={subject} onChange={(e) => setSubject(e.target.value)} autoFocus={!!contactId} /></Field>
        {timed && <>
          <Field label="התחלה" className="col-span-2 sm:col-span-1"><input type="datetime-local" className="field" value={start} onChange={(e) => setStart(e.target.value)} required /></Field>
          <Field label="סיום" className="col-span-2 sm:col-span-1"><input type="datetime-local" className="field" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
        </>}
        {kind === 'meeting' && <Field label="מיקום" className="col-span-2 sm:col-span-1"><input className="field" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="משרד / זום / כתובת" /></Field>}
        {timed && <Field label="התראה" className="col-span-2 sm:col-span-1">
          <select className="field" value={reminder} onChange={(e) => setReminder(e.target.value)}>{reminders.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>}
        {timed && <div className="col-span-2">
          <button type="button" className="text-xs font-medium text-brand hover:underline" onClick={() => setAvail(!avail)}>{avail ? 'הסתרת זמינות נציגים' : 'בדוק זמינות נציגים'}</button>
          {avail && (
            <div className="mt-1.5 rounded-lg border border-line bg-sand px-3 py-2 text-xs">
              {busy.isLoading ? 'בודק…' : clashes.length === 0 ? <span className="text-ok">כל המשתתפים פנויים בזמן שנבחר.</span> : (
                <ul className="space-y-1">{clashes.map((x) => <li key={x.id} className="text-alert">{lookups.users.find((u) => u.id === x.owner_id)?.full_name}: {x.subject ?? kindLabel[x.kind]} ({new Date(x.start_at!).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}{x.contact_name ? `, ${x.contact_name}` : ''})</li>)}</ul>
              )}
            </div>
          )}
        </div>}
        <Field label="משתתף ראשי" className="col-span-2 sm:col-span-1">
          <select className="field" value={ownerId ?? ''} onChange={(e) => setOwnerId(e.target.value)}>
            {lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
        </Field>
        {kind === 'meeting' && <Field label="משתתפים נוספים" className="col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {lookups.users.filter((u) => u.is_active && u.id !== ownerId).map((u) => {
              const on = participants.includes(u.id)
              return <button type="button" key={u.id} onClick={() => setParticipants(on ? participants.filter((x) => x !== u.id) : [...participants, u.id])}
                className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand-soft text-brand' : 'border-line text-slate-600'}`}>{u.full_name}</button>
            })}
          </div>
        </Field>}
        <Field label="עדיפות" className="col-span-2 sm:col-span-1">
          <select className="field" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}><option value="low">נמוכה</option><option value="normal">רגילה</option><option value="high">גבוהה</option></select>
        </Field>
        <Field label="מדיה" className="col-span-2 sm:col-span-1">
          <select className="field" value={mediaId} onChange={(e) => setMediaId(e.target.value)}><option value="">ללא</option>{lookups.media.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </Field>
        {a && <Field label="מצב" className="col-span-2 sm:col-span-1">
          <select className="field" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="open">פתוח</option><option value="done">בוצע</option><option value="cancelled">בוטל</option></select>
        </Field>}
        <Field label="קישור לקובץ" className="col-span-2 sm:col-span-1"><input className="field" dir="ltr" placeholder="https://" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} /></Field>
        {fields.map((f) => (
          <Field key={f.id} label={f.label} className="col-span-2 sm:col-span-1">
            {f.field_type === 'select'
              ? <select className="field" value={String(custom[f.key] ?? '')} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })}><option value="" />{f.options.map((o) => <option key={o}>{o}</option>)}</select>
              : <input className="field" type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'} value={String(custom[f.key] ?? '')} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })} />}
          </Field>
        ))}
        <Field label={kind === 'note' ? 'תוכן ההערה' : 'פירוט'} className="col-span-2">
          <textarea className="field min-h-24" value={body} onChange={(e) => setBody(e.target.value)} required={kind === 'note'} />
        </Field>
        <div className="col-span-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-700">
          {kind === 'meeting' && <label className="flex items-center gap-2"><input type="checkbox" checked={autoSms} onChange={(e) => setAutoSms(e.target.checked)} />SMS אוטומטי ללקוח (יופעל עם חיבור ספק ה-SMS)</label>}
        </div>
        {save.error != null && <div className="col-span-2"><ErrorNote error={save.error} /></div>}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

function ContactPicker({ id, name, onPick, className = '' }: { id: string | null; name: string; onPick: (id: string | null, name: string) => void; className?: string }) {
  const [q, setQ] = useState(''); const [deb, setDeb] = useState('')
  useEffect(() => { const t = setTimeout(() => setDeb(q), 150); return () => clearTimeout(t) }, [q])
  const res = useQuery({ queryKey: ['contacts', 'search', deb], queryFn: () => api.searchContacts(deb), enabled: deb.trim().length >= 2 })
  if (id) return (
    <Field label="מתעניין" className={className}>
      <div className="field flex items-center justify-between !bg-sand"><span className="font-medium text-ink">{name || 'מתעניין'}</span>
        <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => onPick(null, '')}>החלפה</button></div>
    </Field>
  )
  return (
    <Field label="מתעניין (לא חובה)" className={`relative ${className}`}>
      <input className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם או טלפון" />
      {deb.trim().length >= 2 && (res.data?.length ?? 0) > 0 && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-lg border border-line bg-white shadow-pop">
          {res.data!.map((c) => (
            <button type="button" key={c.id} onClick={() => { onPick(c.id, c.full_name); setQ('') }} className="flex w-full justify-between px-3 py-2 text-right text-sm hover:bg-brand-soft">
              <span>{c.full_name}</span><span className="num text-xs text-slate-500">{c.phone}</span>
            </button>
          ))}
        </div>
      )}
    </Field>
  )
}

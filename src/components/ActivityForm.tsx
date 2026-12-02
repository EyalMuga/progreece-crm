import { tx, LOCALE } from '../lib/i18n'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { checkNextStep } from '../lib/nextStep'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp, type ActivityInit } from '../lib/store'
import type { ActivityInput, ActivityKind } from '../lib/types'
import { contactHref, kindLabel, toLocalInput } from '../lib/util'
import { UserRound } from 'lucide-react'
import { Btn, DeleteBtn, ErrorNote, Modal } from './ui'

const kinds: ActivityKind[] = ['task', 'meeting', 'note', 'call', 'email', 'service', 'lead']
const reminders: [string, string][] = [['', tx('ללא תזכורת')], ['0', tx('בזמן')], ['15', tx('15 דקות לפני')], ['30', tx('30 דקות לפני')], ['45', tx('45 דקות לפני')], ['60', tx('שעה לפני')]]

export default function ActivityForm({ init, onClose }: { init: ActivityInit; onClose: () => void }) {
  const { user, lookups } = useApp()
  const qc = useQueryClient()
  const a = init.activity
  const defStart = init.start ?? (() => { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d })()
  const [kind, setKind] = useState<ActivityKind>(a?.kind ?? init.kind ?? 'task')
  // מפגש חתימה: פגישה במשרד שסוגרת את המכירה, ולא נספרת בסטטיסטיקות הפגישות
  const [signing, setSigning] = useState(a ? a.meeting_type === 'signing' : init.meetingType === 'signing')
  const [contactId, setContactId] = useState<string | null>(a?.contact_id ?? init.contactId ?? null)
  const [contactName, setContactName] = useState(a?.contact_name ?? init.contactName ?? '')
  const [subject, setSubject] = useState(a?.subject ?? init.subject ?? (init.meetingType === 'signing' ? tx('מפגש חתימה') : ''))
  const [body, setBody] = useState(a?.body ?? '')
  const [start, setStart] = useState(toLocalInput(a?.start_at ? new Date(a.start_at) : defStart))
  const [end, setEnd] = useState(toLocalInput(a?.end_at ? new Date(a.end_at) : new Date(defStart.getTime() + 60 * 6e4)))
  const [location, setLocation] = useState(a?.location ?? (init.meetingType === 'signing' ? tx('במשרד') : ''))
  const [ownerId, setOwnerId] = useState(a?.owner_id ?? init.ownerId ?? user.id)
  const [participants, setParticipants] = useState<string[]>(a?.participants ?? [])
  const [reminder, setReminder] = useState(a?.reminder_minutes != null ? String(a.reminder_minutes) : '15')
  const [isPrivate, setPrivate] = useState(a?.is_private ?? false)
  const [autoSms, setAutoSms] = useState(a?.auto_sms ?? false)
  const [custom, setCustom] = useState<Record<string, unknown>>(a?.custom ?? (init.meetingType === 'signing' ? { meeting_place: 'במשרד' } : {}))
  const [priority, setPriority] = useState(a?.priority ?? 'normal')
  const [mediaId, setMediaId] = useState(a?.media_id ?? '')
  const [fileUrl, setFileUrl] = useState(a?.file_url ?? '')
  const [status, setStatus] = useState(a?.status ?? 'open')
  const [avail, setAvail] = useState(false)
  const [target, setTarget] = useState<'contact' | 'general'>(a ? (a.contact_id ? 'contact' : 'general') : 'contact')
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

  const del = useMutation({
    mutationFn: () => api.deleteActivity(a!.id),
    onSuccess: () => { for (const k of ['activities', 'leads', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }); onClose() },
  })
  const save = useMutation({
    mutationFn: async (_more: boolean) => {
      const payload: ActivityInput = {
        kind, contact_id: contactId, subject: subject.trim() || null, body: body.trim() || null,
        start_at: timed ? new Date(start).toISOString() : null, end_at: timed ? new Date(end).toISOString() : null,
        location: kind === 'meeting' ? location.trim() || null : null, owner_id: ownerId, participants,
        meeting_type: kind === 'meeting' && signing ? 'signing' : null,
        reminder_minutes: timed && reminder !== '' ? Number(reminder) : null, is_private: isPrivate, auto_sms: autoSms, custom, priority, media_id: mediaId || null, file_url: fileUrl.trim() || null,
        status: a ? status : kind === 'note' ? 'done' : 'open',
      }
      if (a) await api.updateActivity(a.id, payload); else await api.createActivity(payload)
    },
    onSuccess: (_d, more) => {
      for (const k of ['activities', 'leads', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] })
      if (more) { setSubject(''); setBody(''); setAdded((n) => n + 1) } else onClose()
      if (contactId && (kind === 'note' || status === 'done')) void checkNextStep(contactId)
    },
  })
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(false) }

  // תאריך אחד ושעות התחלה/סיום ברשימות שעה:דקה, כמו בטופס של Bmby
  const date = start.slice(0, 10)
  const hm = (v: string) => [v.slice(11, 13), v.slice(14, 16)]
  const setPart = (which: 'start' | 'end', part: 'd' | 'h' | 'm', val: string) => {
    const cur = which === 'start' ? start : end
    const [h, m] = hm(cur)
    const next = part === 'd' ? `${val}T${h}:${m}` : part === 'h' ? `${cur.slice(0, 10)}T${val}:${m}` : `${cur.slice(0, 10)}T${h}:${val}`
    if (which === 'start') { setStart(next); if (part === 'd') setEnd(`${val}${end.slice(10)}`) } else setEnd(next)
  }
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
  const mins = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']
  const timeSel = (which: 'start' | 'end') => {
    const [h, m] = hm(which === 'start' ? start : end)
    const mm = mins.includes(m) ? mins : [...mins, m].sort()
    return (
      <span className="inline-flex items-center gap-1" dir="ltr">
        <select aria-label={which === 'start' ? tx('שעת התחלה') : tx('שעת סיום')} className="field !w-[4.2rem] !px-1.5" value={h} onChange={(e) => setPart(which, 'h', e.target.value)}>{hours.map((x) => <option key={x}>{x}</option>)}</select>
        <b className="text-brand">:</b>
        <select aria-label={which === 'start' ? tx('דקות התחלה') : tx('דקות סיום')} className="field !w-[4.2rem] !px-1.5" value={m} onChange={(e) => setPart(which, 'm', e.target.value)}>{mm.map((x) => <option key={x}>{x}</option>)}</select>
      </span>
    )
  }

  return (
    <Modal title={a ? tx('עריכת {0}', kind === 'meeting' && signing ? tx('מפגש חתימה') : kindLabel[kind]) : tx('הוספת {0}', kind === 'meeting' && signing ? tx('מפגש חתימה') : kindLabel[kind])} onClose={onClose}
      footer={<>{a && <DeleteBtn className="me-auto" busy={del.isPending} onDelete={() => del.mutate()} />}{added > 0 && <span className="me-auto text-xs text-[#5f9a17]">{tx('נשמרו')} {added}</span>}<Btn onClick={onClose}>{tx('ביטול')}</Btn>{!a && <Btn variant="primary" className="!px-6" disabled={save.isPending} onClick={() => save.mutate(true)}>{tx('שמור והוסף')}</Btn>}<Btn variant="confirm" className="!px-10" disabled={save.isPending} onClick={() => save.mutate(false)}>{save.isPending ? tx('שומר…') : tx('אישור')}</Btn></>}>
      <form onSubmit={submit} className="space-y-3">
        <Row label={tx('יעוד')}>
          <select className="field" value={target} onChange={(e) => { setTarget(e.target.value as 'contact' | 'general'); if (e.target.value === 'general') { setContactId(null); setContactName('') } }}>
            <option value="contact">{tx('למתעניין')}</option><option value="general">{tx('כללי (ללא מתעניין)')}</option>
          </select>
        </Row>
        {target === 'contact' && <Row label={tx('שם')}><ContactPicker id={contactId} name={contactName} onPick={(id, name) => { setContactId(id); setContactName(name) }} /></Row>}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[0.97rem] text-[#222]">{tx('סוג:')}</span>
          <select className="field !w-auto min-w-40 flex-1 sm:flex-none" value={kind} onChange={(e) => setKind(e.target.value as ActivityKind)}>{kinds.map((k) => <option key={k} value={k}>{kindLabel[k]}</option>)}</select>
          <label className="ms-auto flex cursor-pointer items-center gap-2 text-[0.97rem] text-slate-500">{tx('חסוי:')}
            <input type="checkbox" className="peer sr-only" checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
            <span className="relative h-[18px] w-9 rounded-full bg-[#9aa5ae] transition-colors after:absolute after:start-0.5 after:top-0.5 after:h-[14px] after:w-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:bg-brand rtl:peer-checked:after:-translate-x-[18px] ltr:peer-checked:after:translate-x-[18px] peer-focus-visible:ring-2 peer-focus-visible:ring-brand/40" />
          </label>
        </div>
        {kind === 'meeting' && (
          <div className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-[0.97rem] text-[#222]">{tx('סוג פגישה:')}</span>
            <div className="seg">
              <button type="button" data-on={!signing} onClick={() => { setSigning(false); if (subject === tx('מפגש חתימה')) setSubject('') }}>{tx('פגישת מכירה')}</button>
              <button type="button" data-on={signing} onClick={() => {
                setSigning(true)
                if (!subject.trim()) setSubject(tx('מפגש חתימה'))
                if (!location.trim()) setLocation(tx('במשרד'))
                if (fields.some((f) => f.key === 'meeting_place') && !custom.meeting_place) setCustom({ ...custom, meeting_place: 'במשרד' })
              }}>{tx('מפגש חתימה')}</button>
            </div>
          </div>
        )}
        {kind === 'meeting' && signing && <p className="-mt-1 ps-[6.75rem] text-xs text-slate-500">{tx('סיום המכירה במשרד. לא נספר בסטטיסטיקות הפגישות, ואחריו לא נפתח פולואפ אוטומטי.')}</p>}
        {timed && <>
          <div className="border-t border-line pt-3">
            <span className="mb-1 block text-[0.97rem] text-[#222]">{tx('תאריך:')}</span>
            <input type="date" className="field" value={date} onChange={(e) => e.target.value && setPart('start', 'd', e.target.value)} required />
          </div>
          <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
            <div><span className="mb-1 block text-[0.97rem] text-[#222]">{tx('שעת התחלה')}</span>{timeSel('start')}</div>
            <span className="pb-2 text-slate-400">–</span>
            <div><span className="mb-1 block text-[0.97rem] text-[#222]">{tx('שעת סיום')}</span>{timeSel('end')}</div>
          </div>
          <Row label={tx('התראה')}><select className="field !w-auto min-w-44" value={reminder} onChange={(e) => setReminder(e.target.value)}>{reminders.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Row>
          <div>
            <button type="button" className="text-xs text-[#222] hover:text-brand" onClick={() => setAvail(!avail)}><span className="text-brand">{avail ? '▾' : '◂'}</span> {tx('בדוק זמינות נציגים')}</button>
            {avail && (
              <div className="mt-1.5 rounded-[3px] border border-line bg-white px-3 py-2 text-xs">
                {busy.isLoading ? tx('בודק…') : clashes.length === 0 ? <span className="text-[#5f9a17]">{tx('כל המשתתפים פנויים בזמן שנבחר.')}</span> : (
                  <ul className="space-y-1">{clashes.map((x) => <li key={x.id} className="text-alert">{lookups.users.find((u) => u.id === x.owner_id)?.full_name}: {x.subject ?? kindLabel[x.kind]} ({new Date(x.start_at!).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })}{x.contact_name ? `, ${x.contact_name}` : ''})</li>)}</ul>
                )}
              </div>
            )}
          </div>
        </>}
        <div className="space-y-2.5 rounded-[3px] bg-[#e9ecef] p-3">
          <input aria-label={tx('נושא')} className="field" placeholder={tx('נושא:')} value={subject} onChange={(e) => setSubject(e.target.value)} autoFocus={!!contactId} />
          {kind === 'meeting' && <input aria-label={tx('מיקום')} className="field" placeholder={tx('מיקום:')} value={location} onChange={(e) => setLocation(e.target.value)} />}
          <textarea aria-label={kind === 'note' ? tx('תוכן ההערה') : tx('הודעה')} className="field min-h-20" placeholder={kind === 'note' ? tx('תוכן ההערה:') : tx('הודעה:')} value={body} onChange={(e) => setBody(e.target.value)} required={kind === 'note'} />
        </div>
        <Row label={tx('משתתף ראשי')}>
          <select className="field" value={ownerId ?? ''} onChange={(e) => setOwnerId(e.target.value)}>
            {lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
        </Row>
        {kind !== 'note' && <Row label={tx('משתתפים נוספים')} top>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 pt-1.5">
            {lookups.users.filter((u) => u.is_active && u.id !== ownerId).map((u) => (
              <label key={u.id} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={participants.includes(u.id)} onChange={(e) => setParticipants(e.target.checked ? [...participants, u.id] : participants.filter((x) => x !== u.id))} />{u.full_name}</label>
            ))}
          </div>
        </Row>}
        <Row label={tx('מדיה')}><select className="field" value={mediaId} onChange={(e) => setMediaId(e.target.value)}><option value="">{tx('ללא')}</option>{lookups.media.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Row>
        <Row label={tx('עדיפות')}><select className="field" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)}><option value="low">{tx('נמוכה')}</option><option value="normal">{tx('רגילה')}</option><option value="high">{tx('גבוהה')}</option></select></Row>
        {a && <Row label={tx('מצב')}><select className="field" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}><option value="open">{tx('פתוח')}</option><option value="done">{tx('בוצע')}</option><option value="cancelled">{tx('בוטל')}</option></select></Row>}
        <Row label={tx('קובץ')}><input className="field" dir="ltr" placeholder="https://" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} /></Row>
        {fields.map((f) => (
          <Row key={f.id} label={f.label}>
            {f.field_type === 'select'
              ? <select className="field" value={String(custom[f.key] ?? '')} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })}><option value="" />{f.options.map((o) => <option key={o}>{o}</option>)}</select>
              : <input className="field" type={f.field_type === 'number' ? 'number' : f.field_type === 'date' ? 'date' : 'text'} value={String(custom[f.key] ?? '')} onChange={(e) => setCustom({ ...custom, [f.key]: e.target.value })} />}
          </Row>
        ))}
        {kind === 'meeting' && <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!autoSms} onChange={(e) => setAutoSms(!e.target.checked)} />{tx('ללא SMS אוטומטי (יופעל עם חיבור ספק ה-SMS)')}</label>}
        {(save.error ?? del.error) != null && <ErrorNote error={save.error ?? del.error} />}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}

// שורת טופס בסגנון Bmby: תווית מימין לשדה. מוגדרת מחוץ לטופס כדי שהשדות לא ייבנו מחדש בכל הקלדה.
function Row({ label, children, top = false }: { label: string; children: ReactNode; top?: boolean }) {
  return (
    <div className={`flex gap-3 ${top ? 'items-start' : 'items-center'}`}>
      <span className={`w-24 shrink-0 text-[0.97rem] text-[#222] ${top ? 'pt-1.5' : ''}`}>{label}:</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

function ContactPicker({ id, name, onPick }: { id: string | null; name: string; onPick: (id: string | null, name: string) => void }) {
  const [q, setQ] = useState(''); const [deb, setDeb] = useState('')
  useEffect(() => { const t = setTimeout(() => setDeb(q), 150); return () => clearTimeout(t) }, [q])
  const res = useQuery({ queryKey: ['contacts', 'search', deb], queryFn: () => api.searchContacts(deb), enabled: deb.trim().length >= 2 })
  if (id) return (
    <div className="field flex items-center justify-between"><a href={contactHref(id)} target="_blank" rel="noreferrer" title={tx('פתיחת כרטיס המתעניין')} className="text-ink hover:text-brand hover:underline">{name || tx('מתעניין')}</a>
      <span className="flex items-center gap-2"><button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => onPick(null, '')}>{tx('החלפה')}</button><a href={contactHref(id)} target="_blank" rel="noreferrer" aria-label={tx('פתיחת כרטיס המתעניין')} title={tx('פתיחת כרטיס המתעניין')} className="text-[#9aa5ae] hover:text-brand"><UserRound size={18} /></a></span></div>
  )
  return (
    <div className="relative">
      <input className="field !pe-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('חיפוש לפי שם או טלפון')} />
      <UserRound size={18} className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 text-[#9aa5ae]" />
      {deb.trim().length >= 2 && (res.data?.length ?? 0) > 0 && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-[3px] border border-line bg-white shadow-pop">
          {res.data!.map((c) => (
            <button type="button" key={c.id} onClick={() => { onPick(c.id, c.full_name); setQ('') }} className="flex w-full justify-between px-3 py-2 text-start text-sm hover:bg-brand-soft">
              <span>{c.full_name}</span><span className="num text-xs text-slate-500">{c.phone}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

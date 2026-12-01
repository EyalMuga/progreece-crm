import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus, Check, ListPlus, Mail, MessageCircle, Phone, StickyNote, Trash2, X } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Activity, ActivityKind, Contact, ContactInput } from '../lib/types'
import { fmtDate, fmtDateTime, fmtDuration, kindLabel, leadStatusLabel, timeAgo, waLink } from '../lib/util'
import { Badge, Btn, Empty, ErrorNote, Field, Spinner } from './ui'

type Tab = 'file' | 'details' | 'persons' | 'leads' | 'log'
const tabs: [Tab, string][] = [['file', 'תיק מתעניין'], ['details', 'פרטים'], ['persons', 'אנשי קשר'], ['leads', 'מקורות הגעה'], ['log', 'לוג']]

export default function ContactDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { lookups, userName, openActivity } = useApp()
  const qc = useQueryClient()
  const [tab, setTab] = useState<Tab>('file')
  const q = useQuery({ queryKey: ['contacts', 'one', id], queryFn: () => api.getContact(id) })
  const c = q.data
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('[role=dialog][aria-modal=true]:not([data-drawer])') && onClose()
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose])
  const patch = useMutation({
    mutationFn: (p: ContactInput) => api.updateContact(id, p),
    onSuccess: () => { for (const k of ['contacts', 'leads']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const status = lookups.statuses.find((s) => s.id === c?.status_id)

  return (
    <div className="fixed inset-0 z-40 flex justify-end" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="absolute inset-0 bg-ink/30" onClick={onClose} />
      {/* נפתח מעל הרשימה, בלי לעזוב את המסך */}
      <aside role="dialog" aria-modal="true" data-drawer aria-label="כרטיס מתעניין" className="anim-drawer relative mr-auto flex h-full w-full flex-col bg-sand shadow-2xl sm:w-[560px] lg:w-[640px]">
        {!c ? (q.error ? <div className="p-5"><ErrorNote error={q.error} /></div> : <Spinner />) : (
          <>
            <header className="border-b border-line bg-white px-5 pb-3 pt-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold text-ink">{c.full_name || 'ללא שם'}</h2>
                  <p className="num mt-0.5 text-right text-sm text-slate-600">{c.phone}{c.email ? ` · ${c.email}` : ''}</p>
                </div>
                <button onClick={onClose} aria-label="סגירה" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select aria-label="סטטוס" value={c.status_id ?? ''} onChange={(e) => patch.mutate({ status_id: e.target.value || null })}
                  className="rounded-full border px-3 py-1 text-xs font-medium" style={{ borderColor: status?.color, color: status?.color, background: (status?.color ?? '#64748b') + '14' }}>
                  {lookups.statuses.filter((s) => s.is_active || s.id === c.status_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select aria-label="בטיפול של" value={c.owner_id ?? ''} onChange={(e) => patch.mutate({ owner_id: e.target.value || null })}
                  className="rounded-full border border-line bg-white px-3 py-1 text-xs text-slate-700">
                  <option value="">לא משויך</option>
                  {lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>בטיפול של {u.full_name}</option>)}
                </select>
                <span className="text-xs text-slate-500">נרשם {fmtDate(c.registered_at)}{c.last_activity_at ? ` · פעילות אחרונה ${timeAgo(c.last_activity_at)}` : ''}</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {c.phone && <a href={`tel:${c.phone_e164 ?? c.phone}`} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white"><Phone size={14} />חיוג</a>}
                {c.phone && <a href={waLink(c.phone_e164)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-slate-700"><MessageCircle size={14} />וואטסאפ</a>}
                {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-slate-700"><Mail size={14} />מייל</a>}
                <Btn size="sm" onClick={() => openActivity({ kind: 'task', contactId: c.id, contactName: c.full_name })}><ListPlus size={14} />משימה</Btn>
                <Btn size="sm" onClick={() => openActivity({ kind: 'meeting', contactId: c.id, contactName: c.full_name })}><CalendarPlus size={14} />פגישה</Btn>
              </div>
              {patch.error != null && <div className="mt-2"><ErrorNote error={patch.error} /></div>}
            </header>
            <div className="flex gap-1 overflow-x-auto border-b border-line bg-white px-3" role="tablist">
              {tabs.map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${tab === k ? 'border-brand font-medium text-brand' : 'border-transparent text-slate-600'}`}>{l}</button>
              ))}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {tab === 'file' && <FileTab c={c} onPatch={(p) => patch.mutate(p)} />}
              {tab === 'details' && <DetailsTab key={c.updated_at} c={c} saving={patch.isPending} onSave={(p) => patch.mutate(p)} />}
              {tab === 'persons' && <PersonsTab contactId={c.id} />}
              {tab === 'leads' && <LeadsTab contactId={c.id} />}
              {tab === 'log' && <LogTab contactId={c.id} />}
            </div>
            <footer className="border-t border-line bg-white px-5 py-2 text-[11px] text-slate-500">
              עודכן {fmtDateTime(c.updated_at)}{c.updated_by ? ` ע"י ${userName(c.updated_by)}` : ''}
            </footer>
          </>
        )}
      </aside>
    </div>
  )
}

/* ── תיק מתעניין: סיכום + ציר זמן אחד ── */
function FileTab({ c, onPatch }: { c: Contact; onPatch: (p: ContactInput) => void }) {
  const { userName, openActivity, user } = useApp()
  const qc = useQueryClient()
  const [filter, setFilter] = useState<ActivityKind | ''>('')
  const [note, setNote] = useState('')
  const acts = useQuery({ queryKey: ['activities', 'contact', c.id], queryFn: () => api.listActivities({ contactId: c.id }) })
  const refresh = () => { for (const k of ['activities', 'leads', 'contacts']) void qc.invalidateQueries({ queryKey: [k] }) }
  const addNote = useMutation({
    mutationFn: () => api.createActivity({ kind: 'note', contact_id: c.id, body: note.trim(), owner_id: user.id, status: 'done' }),
    onSuccess: () => { setNote(''); refresh() },
  })
  const done = useMutation({ mutationFn: (a: Activity) => api.updateActivity(a.id, { status: a.status === 'done' ? 'open' : 'done' }), onSuccess: refresh })
  const rows = (acts.data ?? []).filter((a) => !filter || a.kind === filter)
  const present = [...new Set((acts.data ?? []).map((a) => a.kind))]

  return (
    <div className="space-y-4">
      <div className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
        <Inline label="הערות" value={c.notes} onSave={(v) => onPatch({ notes: v })} className="sm:col-span-2" />
        <Inline label="התנגדויות" value={c.objections} onSave={(v) => onPatch({ objections: v })} />
        <Inline label="צורך הנכס" value={c.property_need} onSave={(v) => onPatch({ property_need: v })} />
      </div>

      <div className="card p-3">
        <textarea className="field min-h-16 !border-0 !p-1 focus:!ring-0" placeholder="הערה מהירה…" value={note} onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && note.trim()) addNote.mutate() }} />
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-slate-400">Ctrl+Enter לשמירה</span>
          <Btn size="sm" variant="primary" disabled={!note.trim() || addNote.isPending} onClick={() => addNote.mutate()}><StickyNote size={14} />הוספת הערה</Btn>
        </div>
        {addNote.error != null && <ErrorNote error={addNote.error} />}
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <h3 className="ml-2 text-sm font-semibold text-ink">תיק פעילות</h3>
          {(['', ...present] as (ActivityKind | '')[]).map((k) => (
            <button key={k} onClick={() => setFilter(k)} className={`rounded-full px-2.5 py-0.5 text-xs ${filter === k ? 'bg-ink text-white' : 'bg-white text-slate-600 ring-1 ring-line'}`}>{k ? kindLabel[k] : 'הכול'}</button>
          ))}
        </div>
        {acts.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title="אין פעילות עדיין" hint="הערה, משימה או פגישה ראשונה יסמנו את הליד כמטופל." /></div> : (
          <ol className="space-y-2">
            {rows.map((a) => {
              const actionable = (a.kind === 'task' || a.kind === 'meeting') && a.status !== 'cancelled'
              const overdue = actionable && a.status === 'open' && a.start_at && new Date(a.start_at) < new Date()
              return (
                <li key={a.id} className="card flex gap-3 p-3">
                  {actionable ? (
                    <button aria-label={a.status === 'done' ? 'סימון כפתוח' : 'סימון כבוצע'} onClick={() => done.mutate(a)}
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${a.status === 'done' ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 bg-white'}`}>
                      {a.status === 'done' && <Check size={12} />}
                    </button>
                  ) : <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-300" />}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{kindLabel[a.kind]}</span>
                      {a.start_at && actionable ? <span className={overdue ? 'font-medium text-red-600' : ''}>{fmtDateTime(a.start_at)}{overdue ? ' · באיחור' : ''}</span> : <span>{fmtDateTime(a.created_at)}</span>}
                      <span>{userName(a.owner_id ?? a.created_by)}</span>
                      {actionable && <button className="mr-auto text-brand hover:underline" onClick={() => openActivity({ activity: { ...a, contact_name: c.full_name } })}>עריכה</button>}
                    </div>
                    {a.subject && <p className={`mt-0.5 text-sm font-medium text-ink ${a.status === 'done' && actionable ? 'line-through opacity-60' : ''}`}>{a.subject}</p>}
                    {a.body && <p className="mt-0.5 whitespace-pre-wrap text-sm text-slate-700">{a.body}</p>}
                    {a.location && <p className="mt-0.5 text-xs text-slate-500">מיקום: {a.location}</p>}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </div>
  )
}

function Inline({ label, value, onSave, className = '' }: { label: string; value?: string | null; onSave: (v: string | null) => void; className?: string }) {
  const [v, setV] = useState(value ?? '')
  useEffect(() => setV(value ?? ''), [value])
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      <textarea rows={2} className="field" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (v !== (value ?? '')) onSave(v.trim() || null) }} />
    </label>
  )
}

/* ── פרטי מתעניין: טופס עריכה מלא ── */
function DetailsTab({ c, onSave, saving }: { c: Contact; onSave: (p: ContactInput) => void; saving: boolean }) {
  const { lookups } = useApp()
  const [f, setF] = useState<Contact>(c)
  const txt = (k: keyof Contact, label: string, opts: { ltr?: boolean; span?: boolean } = {}) => (
    <Field label={label} className={opts.span ? 'col-span-2' : ''}>
      <input className="field" dir={opts.ltr ? 'ltr' : undefined} value={(f[k] as string | null) ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Field>
  )
  const chk = (k: keyof Contact, label: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!!f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{label}</label>
  )
  const custom = lookups.customFields.filter((d) => d.entity === 'contact' && d.is_active)
  const save = () => {
    const keys: (keyof Contact)[] = ['first_name', 'last_name', 'company', 'phone', 'phone2', 'email', 'address', 'country', 'region', 'city', 'neighborhood', 'zip',
      'party_type', 'influencer', 'is_public', 'not_relevant', 'consent_whatsapp', 'consent_sms', 'consent_email', 'custom']
    const p: Record<string, unknown> = {}
    for (const k of keys) { const v = f[k]; p[k] = typeof v === 'string' ? v.trim() || null : v ?? null }
    onSave(p as ContactInput)
  }
  return (
    <div className="card grid grid-cols-2 gap-3 p-4">
      {txt('first_name', 'שם פרטי')}{txt('last_name', 'שם משפחה')}
      {txt('phone', 'נייד', { ltr: true })}{txt('phone2', 'טלפון נוסף', { ltr: true })}
      {txt('email', 'מייל', { ltr: true, span: true })}
      {txt('company', 'חברה')}
      <Field label="קונה / מוכר">
        <select className="field" value={f.party_type ?? ''} onChange={(e) => setF({ ...f, party_type: (e.target.value || null) as Contact['party_type'] })}>
          <option value="">לא הוגדר</option><option value="buyer">קונה</option><option value="seller">מוכר</option>
        </select>
      </Field>
      {txt('address', 'כתובת', { span: true })}
      {txt('city', 'ישוב')}{txt('neighborhood', 'שכונה')}{txt('region', 'אזור')}{txt('country', 'מדינה')}{txt('zip', 'מיקוד', { ltr: true })}{txt('influencer', 'משפיען')}
      {custom.map((d) => (
        <Field key={d.id} label={d.label}>
          {d.field_type === 'select'
            ? <select className="field" value={String(f.custom[d.key] ?? '')} onChange={(e) => setF({ ...f, custom: { ...f.custom, [d.key]: e.target.value } })}><option value="" />{d.options.map((o) => <option key={o}>{o}</option>)}</select>
            : d.field_type === 'checkbox'
              ? <input type="checkbox" checked={!!f.custom[d.key]} onChange={(e) => setF({ ...f, custom: { ...f.custom, [d.key]: e.target.checked } })} />
              : <input className="field" type={d.field_type === 'number' ? 'number' : d.field_type === 'date' ? 'date' : 'text'} value={String(f.custom[d.key] ?? '')} onChange={(e) => setF({ ...f, custom: { ...f.custom, [d.key]: e.target.value } })} />}
        </Field>
      ))}
      <div className="col-span-2 grid grid-cols-2 gap-2 border-t border-line pt-3">
        {chk('consent_whatsapp', 'אישור לקבלת WhatsApp')}{chk('consent_sms', 'אישור לקבלת SMS')}{chk('consent_email', 'אישור לדיוור')}
        {chk('is_public', 'ציבורי (גלוי לכל הנציגים)')}{chk('not_relevant', 'לא רלוונטי')}
      </div>
      <div className="col-span-2 flex justify-end"><Btn variant="primary" disabled={saving} onClick={save}>{saving ? 'שומר…' : 'שמירת פרטים'}</Btn></div>
    </div>
  )
}

function PersonsTab({ contactId }: { contactId: string }) {
  const qc = useQueryClient()
  const key = ['contacts', 'persons', contactId]
  const q = useQuery({ queryKey: key, queryFn: () => api.contactPersons(contactId) })
  const [f, setF] = useState({ name: '', phone: '', email: '', relation: '' })
  const add = useMutation({
    mutationFn: () => api.saveContactPerson({ contact_id: contactId, name: f.name.trim(), phone: f.phone || null, email: f.email || null, relation: f.relation || null }),
    onSuccess: () => { setF({ name: '', phone: '', email: '', relation: '' }); void qc.invalidateQueries({ queryKey: key }) },
  })
  const del = useMutation({ mutationFn: (id: string) => api.deleteContactPerson(id), onSuccess: () => qc.invalidateQueries({ queryKey: key }) })
  return (
    <div className="space-y-3">
      {(q.data ?? []).map((p) => (
        <div key={p.id} className="card flex items-center justify-between p-3 text-sm">
          <div><span className="font-medium text-ink">{p.name}</span>{p.relation && <span className="text-slate-500"> · {p.relation}</span>}
            <div className="num text-right text-xs text-slate-500">{[p.phone, p.email].filter(Boolean).join(' · ')}</div></div>
          <button aria-label="מחיקה" onClick={() => del.mutate(p.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>
        </div>
      ))}
      {q.data?.length === 0 && <p className="text-sm text-slate-500">אין אנשי קשר נוספים (בן/בת זוג, עו"ד).</p>}
      <div className="card grid grid-cols-2 gap-2 p-3">
        <input className="field" placeholder="שם" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className="field" placeholder="קשר (בן זוג, עו״ד…)" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} />
        <input className="field" dir="ltr" placeholder="טלפון" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <input className="field" dir="ltr" placeholder="מייל" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <div className="col-span-2 flex justify-end"><Btn size="sm" variant="primary" disabled={!f.name.trim() || add.isPending} onClick={() => add.mutate()}>הוספת איש קשר</Btn></div>
        {add.error != null && <div className="col-span-2"><ErrorNote error={add.error} /></div>}
      </div>
    </div>
  )
}

function LeadsTab({ contactId }: { contactId: string }) {
  const { lookups, userName } = useApp()
  const q = useQuery({ queryKey: ['leads', 'contact', contactId], queryFn: () => api.contactLeads(contactId) })
  if (q.isLoading) return <Spinner />
  if (!q.data?.length) return <div className="card"><Empty title="אין לידים למתעניין הזה" /></div>
  return (
    <div className="space-y-2">
      {q.data.map((l) => {
        const utm = [['source', l.utm_source], ['medium', l.utm_medium], ['campaign', l.utm_campaign], ['content', l.utm_content], ['term', l.utm_term]].filter(([, v]) => v)
        return (
          <div key={l.id} className="card p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-ink">{lookups.media.find((m) => m.id === l.media_id)?.name ?? 'ללא מקור'}</span>
              <Badge color={l.status === 'new' ? '#dc2626' : l.status === 'handled' ? '#16a34a' : '#94a3b8'}>{leadStatusLabel[l.status]}</Badge>
              {l.is_returning && <Badge color="#7c3aed">ליד חוזר</Badge>}
              <span className="mr-auto text-xs text-slate-500">{fmtDateTime(l.created_at)}</span>
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {[lookups.projects.find((p) => p.id === l.project_id)?.name, l.campaign, l.device, userName(l.rep_id) && `נציג: ${userName(l.rep_id)}`, l.response_seconds != null && `זמן תגובה: ${fmtDuration(l.response_seconds)}`].filter(Boolean).join(' · ')}
            </div>
            {l.content && <p className="mt-1.5 text-slate-700">{l.content}</p>}
            {utm.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{utm.map(([k, v]) => <span key={k} dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">utm_{k}={v}</span>)}</div>}
          </div>
        )
      })}
    </div>
  )
}

const fieldNames: Record<string, string> = {
  first_name: 'שם פרטי', last_name: 'שם משפחה', phone: 'נייד', phone2: 'טלפון נוסף', email: 'מייל', status_id: 'סטטוס', owner_id: 'בטיפול של',
  notes: 'הערות', objections: 'התנגדויות', property_need: 'צורך הנכס', city: 'ישוב', address: 'כתובת', not_relevant: 'לא רלוונטי', is_public: 'ציבורי',
  consent_whatsapp: 'אישור WhatsApp', consent_sms: 'אישור SMS', consent_email: 'אישור דיוור', status: 'סטטוס', rep_id: 'נציג', company: 'חברה',
  country: 'מדינה', region: 'אזור', neighborhood: 'שכונה', zip: 'מיקוד', influencer: 'משפיען', party_type: 'קונה/מוכר', start_at: 'מועד', subject: 'נושא', body: 'תוכן',
}
const entityNames: Record<string, string> = { contacts: 'מתעניין', leads: 'ליד', activities: 'פעילות', opportunities: 'הזדמנות' }

function LogTab({ contactId }: { contactId: string }) {
  const { lookups, userName } = useApp()
  const q = useQuery({ queryKey: ['contacts', 'log', contactId], queryFn: () => api.contactLog(contactId) })
  const show = (k: string, v: unknown) => {
    if (v == null || v === '') return 'ריק'
    if (k === 'status_id') return lookups.statuses.find((s) => s.id === v)?.name ?? String(v)
    if (k === 'owner_id' || k === 'rep_id') return userName(String(v)) || String(v)
    if (typeof v === 'boolean') return v ? 'כן' : 'לא'
    return typeof v === 'object' ? JSON.stringify(v) : String(v)
  }
  if (q.isLoading) return <Spinner />
  if (q.error) return <ErrorNote error={q.error} />
  return (
    <ol className="card divide-y divide-line text-sm">
      {(q.data ?? []).map((e) => (
        <li key={e.id} className="px-4 py-2.5">
          <div className="flex justify-between text-xs text-slate-500">
            <span>{userName(e.user_id) || 'מערכת'} · {e.action === 'create' ? 'יצירת' : e.action === 'delete' ? 'מחיקת' : 'עדכון'} {entityNames[e.entity] ?? e.entity}</span>
            <span>{fmtDateTime(e.created_at)}</span>
          </div>
          {e.after && Object.keys(e.after).map((k) => (
            <div key={k} className="mt-0.5 text-slate-700"><span className="font-medium">{fieldNames[k] ?? k}:</span> <span className="text-slate-500 line-through">{show(k, e.before?.[k])}</span> ← {show(k, e.after![k])}</div>
          ))}
        </li>
      ))}
      {q.data?.length === 0 && <li className="px-4 py-6 text-center text-slate-500">אין רשומות בלוג</li>}
    </ol>
  )
}

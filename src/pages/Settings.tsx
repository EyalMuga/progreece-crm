import { tx, langName, type Lang } from '../lib/i18n'
import FacebookConnect from '../components/FacebookConnect'
import ImportContacts from '../components/ImportContacts'
import { CompanyBrand } from '../components/CompanyBrand'
import { useState, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import WhatsAppConnect from '../components/WhatsAppConnect'
import ConnectGuide from '../components/ConnectGuide'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Sparkles, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Interface, Role, SettingsTable, User, AccountSettings, CalcModel } from '../lib/types'
import CalcModelEditor, { useCalc } from '../components/CalcModelEditor'
import { calcDefaults } from '../lib/quote'
import { fmtDateTime } from '../lib/util'
import { roleLabel } from '../lib/util'
import { Badge, Btn, ErrorNote, Field, Modal } from '../components/ui'

type FieldDef = { key: string; label: string; type?: 'text' | 'color' | 'number' | 'select' | 'textarea' | 'list' | 'checkbox' | 'month' | 'multi'; options?: [string, string][]; from?: 'media' | 'users' | 'projects'; none?: string; def?: unknown; required?: boolean }
interface Section { id: string; title: string; hint: string; table?: SettingsTable; lookup?: 'statuses' | 'stages' | 'media' | 'templates' | 'customFields' | 'projects'; rows?: 'interfaces' | 'goals' | 'lead_routing_rules'; fields?: FieldDef[] }

const name: FieldDef = { key: 'name', label: tx('שם'), required: true }
const nameEn: FieldDef = { key: 'name_en', label: tx('שם באנגלית (למשתמשים באנגלית)') }
const modeLabel: Record<string, string> = { account: tx('לפי כללי החברה'), fixed: tx('איש מכירות קבוע'), rotation: tx('סבב בצוות'), pool: tx('מאגר לצוות') }
function projectSummary(r: Record<string, unknown>, nameOf: (id: string) => string) {
  const team = (Array.isArray(r.team_ids) ? (r.team_ids as string[]) : []).map(nameOf).filter(Boolean)
  const mode = String(r.lead_mode ?? 'account')
  return [mode === 'fixed' ? tx('לידים ל{0}', nameOf(String(r.lead_rep_id ?? '')) || '—') : tx('לידים: {0}', modeLabel[mode]), team.length ? tx('צוות: {0}', team.join(', ')) : '', r.separate_leads ? tx('נפרד') : ''].filter(Boolean).join(' · ')
}
const color: FieldDef = { key: 'color', label: tx('צבע'), type: 'color', def: '#2563eb' }
const order: FieldDef = { key: 'sort_order', label: tx('סדר'), type: 'number', def: 100 }
const active: FieldDef = { key: 'is_active', label: tx('פעיל'), type: 'checkbox', def: true }
const sections: Section[] = [
  { id: 'company', title: tx('חברה'), hint: tx('פרטי החשבון.') },
  { id: 'users', title: tx('משתמשים'), hint: tx('נציגים, מנהלים והרשאות.') },
  { id: 'statuses', title: tx('סטטוסי מתעניין'), hint: tx('הסטטוסים שמופיעים בכרטיס המתעניין.'), table: 'contact_statuses', lookup: 'statuses',
    fields: [name, nameEn, color, order, { key: 'is_default', label: tx('ברירת מחדל למתעניין חדש'), type: 'checkbox', def: false }, active] },
  { id: 'stages', title: tx('שלבי פייפליין'), hint: tx('התחנות שליד והזדמנות עוברים עד סגירה.'), table: 'pipeline_stages', lookup: 'stages',
    fields: [name, nameEn, color, order, { key: 'kind', label: tx('סוג'), type: 'select', options: [['open', tx('פתוח')], ['won', tx('זכייה')], ['lost', tx('הפסד')]], def: 'open' }, active] },
  { id: 'media', title: tx('מקורות מדיה'), hint: tx('מאיפה מגיעים הלידים. מקור חדש שמגיע דרך ה-API נוסף לכאן לבד.'), table: 'media_sources', lookup: 'media',
    fields: [name, nameEn, { key: 'channel', label: tx('ערוץ') }, { key: 'monthly_cost', label: tx('עלות חודשית'), type: 'number', def: null }, active] },
  { id: 'projects', title: tx('פרויקטים'), hint: tx('לכל פרויקט אפשר לקבוע איך הלידים שלו נכנסים: לפי כללי החברה, לאיש מכירות קבוע, בסבב בין צוות הפרויקט, או למאגר שהצוות מחלק. פרויקט "נפרד" גלוי רק לצוות שלו ולמנהלים.'), table: 'projects', lookup: 'projects',
    fields: [name, { key: 'city', label: tx('עיר') }, { key: 'status', label: tx('סטטוס'), type: 'select', options: [['active', tx('פעיל')], ['sold_out', tx('נמכר')], ['archived', tx('בארכיון')]], def: 'active' },
      { key: 'lead_mode', label: tx('קליטת לידים'), type: 'select', options: [['account', tx('לפי כללי החברה')], ['fixed', tx('איש מכירות קבוע')], ['rotation', tx('סבב בין צוות הפרויקט')], ['pool', tx('מאגר לא משויך לצוות')]], def: 'account' },
      { key: 'lead_rep_id', label: tx('איש מכירות קבוע'), type: 'select', from: 'users', none: tx('ללא'), def: null },
      { key: 'team_ids', label: tx('צוות הפרויקט'), type: 'multi', from: 'users', def: [] },
      { key: 'separate_leads', label: tx('פרויקט נפרד: הלידים גלויים רק לצוות הפרויקט ולמנהלים'), type: 'checkbox', def: false },
      { key: 'is_workspace', label: tx('סביבת עבודה: מופיע בבורר שבסרגל העליון (מקור לידים נפרד, לא בניין)'), type: 'checkbox', def: false }] },
  { id: 'templates', title: tx('תבניות הודעה'), hint: tx('הודעות מוכנות. השליחה תופעל עם חיבור ספק SMS / וואטסאפ.'), table: 'sms_templates', lookup: 'templates',
    fields: [name, { key: 'body', label: tx('תוכן ההודעה'), type: 'textarea', required: true }, order, active] },
  { id: 'fields', title: tx('שדות מותאמים'), hint: tx('שדות נוספים למתעניין או לפגישה (מחליף את השדות הדינמיים של Bmby).'), table: 'custom_field_defs', lookup: 'customFields',
    fields: [{ key: 'label', label: tx('תווית'), required: true }, { key: 'key', label: tx('מפתח (באנגלית, בלי רווחים)'), required: true },
      { key: 'entity', label: tx('שייך ל'), type: 'select', options: [['contact', tx('מתעניין')], ['activity', tx('משימה / פגישה')], ['lead', tx('ליד')]], def: 'contact' },
      { key: 'field_type', label: tx('סוג'), type: 'select', options: [['text', tx('טקסט')], ['number', tx('מספר')], ['date', tx('תאריך')], ['select', tx('בחירה')], ['checkbox', tx('צ׳קבוקס')]], def: 'text' },
      { key: 'options', label: tx('אפשרויות (שורה לכל אפשרות)'), type: 'list', def: [] }, order, active] },
]

sections.push(
  { id: 'goals', title: tx('הגדרת יעדים'), hint: tx('יעד חודשי לחברה או לנציג. ההתקדמות מוצגת במרכז השליטה.'), table: 'goals', rows: 'goals',
    fields: [{ key: 'month', label: tx('חודש'), type: 'month', required: true, def: new Date().toISOString().slice(0, 7) + '-01' },
      { key: 'metric', label: tx('מדד'), type: 'select', options: [['leads', tx('לידים')], ['meetings', tx('פגישות')], ['won', tx('מכירות')], ['won_value', tx('היקף מכירות (€)')]], def: 'leads' },
      { key: 'target', label: tx('יעד'), type: 'number', required: true, def: '' },
      { key: 'user_id', label: tx('נציג'), type: 'select', from: 'users', none: tx('כל החברה'), def: null }] },
  { id: 'routing', title: tx('כללי חלוקת לידים'), hint: tx('מי מקבל ליד לפי פרויקט ומקור הגעה. הכלל הספציפי ביותר קובע. סדר השיוך: איש מכירות שנשלח עם הפנייה, ברירת המחדל של הממשק, איש המכירות של מתעניין קיים, כלל חלוקה, ולבסוף סבב נציגים.'), table: 'lead_routing_rules', rows: 'lead_routing_rules',
    fields: [name, { key: 'project_id', label: tx('פרויקט'), type: 'select', from: 'projects', none: tx('כל הפרויקטים'), def: null },
      { key: 'media_id', label: tx('מקור הגעה'), type: 'select', from: 'media', none: tx('כל המקורות'), def: null },
      { key: 'rep_id', label: tx('איש מכירות'), type: 'select', from: 'users', none: tx('בחירה'), def: null, required: true }, order, active] },
  { id: 'import', title: tx('ייבוא מתעניינים'), hint: tx('העלאת רשימת מתעניינים קיימת מקובץ אקסל או CSV, למשל ייצוא ממערכת קודמת.') },
  { id: 'whatsapp', title: tx('וואטסאפ'), hint: tx('המספר של החברה, והוואטסאפ האישי של כל איש מכירות, בסריקת QR כמו WhatsApp Web. כל השיחות נכנסות למערכת, ואפשר לכתוב ללקוחות מכרטיס המתעניין ומתיבת הוואטסאפ.') },
  { id: 'interfaces', title: tx('מרכז ממשקים'), hint: tx('מקורות קליטת לידים: פייסבוק, דפי נחיתה, טפסים ו-API. לכל ממשק קישור משלו, מקור ברירת מחדל ואיש מכירות.'), table: 'interfaces', rows: 'interfaces',
    fields: [name, { key: 'kind', label: tx('סוג'), type: 'select', options: [['form', tx('טופס')], ['api', 'API'], ['webhook', 'Webhook']], def: 'api' },
      { key: 'default_media_id', label: tx('מקור ברירת מחדל'), type: 'select', from: 'media', none: tx('ללא'), def: null },
      { key: 'default_rep_id', label: tx('נציג ברירת מחדל'), type: 'select', from: 'users', none: tx('לפי כללי חלוקה'), def: null },
      { key: 'project_id', label: tx('פרויקט'), type: 'select', from: 'projects', none: tx('ללא'), def: null },
      { key: 'landing_url', label: tx('כתובת דף נחיתה') }, active] },
)

export default function Settings() {
  const { isManager } = useApp()
  const loc = useLocation()
  const [cur, setCur] = useState<string>((loc.state as { section?: string } | null)?.section ?? (new URLSearchParams(window.location.search).has('fb') ? 'interfaces' : 'statuses'))
  const s = sections.find((x) => x.id === cur)!
  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6">
      <h1 className="page-title mb-4">{tx('הגדרות')}</h1>
      <div className="grid gap-4 md:grid-cols-[200px_1fr]">
        <nav className="flex gap-1 overflow-x-auto md:flex-col">
          {sections.map((x) => (
            <button key={x.id} onClick={() => setCur(x.id)} className={`whitespace-nowrap rounded-lg px-3 py-2 text-start text-sm ${cur === x.id ? 'bg-white font-medium text-brand shadow-sm ring-1 ring-line' : 'text-slate-600 hover:bg-white/60'}`}>{x.title}</button>
          ))}
        </nav>
        <div className="min-w-0">
          <p className="mb-3 text-sm text-slate-600">{s.hint}{!isManager && tx(' לצפייה בלבד: עריכה פתוחה למנהלים.')}</p>
          {s.id === 'projects' && isManager && <NewProject />}
          {s.id === 'company' ? <Company /> : s.id === 'users' ? <Users /> : s.id === 'whatsapp' ? <WhatsAppConnect /> : s.id === 'import' ? (isManager ? <div className="card max-w-3xl p-4"><ImportContacts /></div> : null) : <ListEditor key={s.id} s={s} />}
          {s.id === 'interfaces' && <InterfaceLinks />}
          {s.id === 'projects' && <ProjectLinks />}
        </div>
      </div>
    </div>
  )
}

function ListEditor({ s }: { s: Section }) {
  const { lookups, isManager, user } = useApp()
  const qc = useQueryClient()
  const extra = useQuery({ queryKey: ['rows', s.rows], queryFn: () => api.listRows<Record<string, unknown> & { id: string }>(s.rows!), enabled: !!s.rows })
  const rows = s.rows ? extra.data ?? [] : lookups[s.lookup!] as unknown as (Record<string, unknown> & { id: string })[]
  const opts = (f: FieldDef): [string, string][] => f.from === 'media' ? lookups.media.map((m) => [m.id, m.name]) : f.from === 'users' ? lookups.users.map((u) => [u.id, u.full_name]) : f.from === 'projects' ? lookups.projects.map((x) => [x.id, x.name]) : f.options ?? []
  const [edit, setEdit] = useState<Record<string, unknown> | null>(null)
  const [confirm, setConfirm] = useState<string | null>(null)
  const done = () => { setEdit(null); for (const k of ['lookups', 'rows', 'goals']) void qc.invalidateQueries({ queryKey: [k] }) }
  const save = useMutation({
    mutationFn: () => {
      const row: Record<string, unknown> = { id: edit!.id }
      for (const f of s.fields!) row[f.key] = f.type === 'multi' ? (Array.isArray(edit![f.key]) ? edit![f.key] : []) : f.type === 'number' ? (edit![f.key] === '' || edit![f.key] == null ? null : Number(edit![f.key])) : f.from ? edit![f.key] || null : edit![f.key]
      return api.saveSetting(s.table!, row)
    }, onSuccess: done,
  })
  const del = useMutation({ mutationFn: (id: string) => api.deleteSetting(s.table!, id), onSuccess: done })
  const blank = () => Object.fromEntries(s.fields!.map((f) => [f.key, f.def ?? '']))
  const metricName: Record<string, string> = { leads: tx('לידים'), meetings: tx('פגישות'), won: tx('מכירות'), won_value: tx('היקף מכירות') }
  const title = (r: Record<string, unknown>) => String(r.name ?? r.label ?? (r.metric ? `${metricName[String(r.metric)] ?? r.metric}: ${Number(r.target).toLocaleString()}` : ''))
  const valid = edit && s.fields!.every((f) => !f.required || String(edit[f.key] ?? '').trim())

  return (
    <>
      <div className="card divide-y divide-line">
        {rows.map((r) => (
          <div key={r.id} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${r.is_active === false ? 'opacity-50' : ''}`}>
            {typeof r.color === 'string' ? <Badge color={r.color}>{title(r)}</Badge> : <span className="font-medium text-ink">{title(r)}</span>}
            <span className="min-w-0 flex-1 truncate text-xs text-slate-500">
              {[r.is_default && tx('ברירת מחדל'), r.channel, r.city, r.body, r.kind === 'won' ? tx('זכייה') : r.kind === 'lost' ? tx('הפסד') : null, r.entity && `${r.entity} · ${r.field_type}`, r.month && `${String(r.month).slice(5, 7)}/${String(r.month).slice(0, 4)}`, s.rows === 'goals' && (lookups.users.find((u) => u.id === r.user_id)?.full_name ?? tx('כל החברה')), s.rows === 'lead_routing_rules' && `${lookups.projects.find((x) => x.id === r.project_id)?.name ?? tx('כל הפרויקטים')} + ${lookups.media.find((x) => x.id === r.media_id)?.name ?? tx('כל המקורות')} ← ${lookups.users.find((u) => u.id === r.rep_id)?.full_name ?? ''}`, r.kind === 'form' ? tx('טופס') : r.kind === 'api' ? 'API' : r.kind === 'webhook' ? 'Webhook' : null, r.landing_url, s.id === 'projects' && projectSummary(r, (id) => lookups.users.find((u) => u.id === id)?.full_name ?? ''), r.is_active === false && tx('לא פעיל')].filter(Boolean).join(' · ')}
            </span>
            {isManager && <>
              <button aria-label={tx('עריכה')} onClick={() => setEdit({ ...r, ...(r.name_he ? { name: r.name_he } : {}) })} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand"><Pencil size={15} /></button>
              {user.role === 'admin' && (confirm === r.id
                ? <Btn size="sm" variant="danger" onClick={() => { setConfirm(null); del.mutate(r.id) }} onBlur={() => setConfirm(null)}>{tx('למחוק?')}</Btn>
                : <button aria-label={tx('מחיקה')} onClick={() => setConfirm(r.id)} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15} /></button>)}
            </>}
          </div>
        ))}
        {rows.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">{tx('אין פריטים עדיין')}</p>}
      </div>
      {del.error != null && <div className="mt-2"><ErrorNote error={del.error} /></div>}
      {isManager && <Btn className="mt-3" variant="primary" onClick={() => setEdit(blank())}>{tx('הוספה')}</Btn>}
      {edit && (
        <Modal title={edit.id ? tx('עריכת {0}', s.title) : tx('הוספה ל{0}', s.title)} onClose={() => setEdit(null)}
          footer={<><Btn onClick={() => setEdit(null)}>{tx('ביטול')}</Btn><Btn variant="primary" disabled={!valid || save.isPending} onClick={() => save.mutate()}>{tx('שמירה')}</Btn></>}>
          <div className="space-y-3">
            {s.fields!.map((f) => {
              const v = edit[f.key]; const set = (x: unknown) => setEdit({ ...edit, [f.key]: x })
              if (f.type === 'multi') {
                const arr = Array.isArray(v) ? (v as string[]) : []
                return (
                  <Field key={f.key} label={f.label}>
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 rounded-[3px] border border-[#c7c7c7] px-2.5 py-2">
                      {opts(f).map(([k, l]) => <label key={k} className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={arr.includes(k)} onChange={(e) => set(e.target.checked ? [...arr, k] : arr.filter((x) => x !== k))} />{l}</label>)}
                    </div>
                  </Field>
                )
              }
              if (f.type === 'checkbox') return <label key={f.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} />{f.label}</label>
              return (
                <Field key={f.key} label={f.label}>
                  {f.type === 'select' ? <select className="field" value={String(v ?? '')} onChange={(e) => set(e.target.value)}>{f.none && <option value="">{f.none}</option>}{opts(f).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                    : f.type === 'month' ? <input type="month" className="field" value={String(v ?? '').slice(0, 7)} onChange={(e) => set(e.target.value ? e.target.value + '-01' : '')} />
                    : f.type === 'textarea' ? <textarea className="field min-h-24" value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
                    : f.type === 'list' ? <textarea className="field min-h-20" value={(Array.isArray(v) ? v : []).join('\n')} onChange={(e) => set(e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))} />
                    : f.type === 'color' ? <input type="color" className="h-9 w-16 rounded border border-line" value={String(v || '#2563eb')} onChange={(e) => set(e.target.value)} />
                    : <input className="field" type={f.type === 'number' ? 'number' : 'text'} dir={f.key === 'key' ? 'ltr' : undefined} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />}
                </Field>
              )
            })}
            {save.error != null && <ErrorNote error={save.error} />}
          </div>
        </Modal>
      )}
    </>
  )
}

function Users() {
  const { lookups, user } = useApp()
  const qc = useQueryClient()
  const [edit, setEdit] = useState<User | null>(null)
  // הפרויקטים שהמשתמש בצוות שלהם (נשמר בצוות של כל פרויקט)
  const [teams, setTeams] = useState<string[]>([])
  const openEdit = (u: User) => { setEdit(u); setTeams(lookups.projects.filter((p) => (p.team_ids ?? []).includes(u.id)).map((p) => p.id)) }
  const [pw, setPw] = useState('')
  const [adding, setAdding] = useState(false)
  const [nf, setNf] = useState({ full_name: '', email: '', phone: '', role: 'rep' as Role, password: '' })
  const [done, setDone] = useState('')
  const isAdmin = user.role === 'admin'
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['lookups'] }); void qc.invalidateQueries({ queryKey: ['session'] }) }
  const save = useMutation({
    mutationFn: async () => {
      await api.updateUser(edit!.id, { full_name: edit!.full_name, phone: edit!.phone ?? null, team: edit!.team ?? null, color: edit!.color, lang: edit!.lang ?? 'he', ...(isAdmin ? { role: edit!.role, project_scope: edit!.project_scope ?? [] } : {}) })
      const before = lookups.users.find((u) => u.id === edit!.id)
      if (isAdmin && before && before.is_active !== edit!.is_active) await api.adminUsers('set_active', { user_id: edit!.id, active: edit!.is_active })
      if (pw) await api.adminUsers('set_password', { user_id: edit!.id, password: pw })
      if (isAdmin) for (const p of lookups.projects) {
        const was = (p.team_ids ?? []).includes(edit!.id), now = teams.includes(p.id)
        if (was !== now) await api.saveSetting('projects', { id: p.id, team_ids: now ? [...(p.team_ids ?? []), edit!.id] : (p.team_ids ?? []).filter((x) => x !== edit!.id) })
      }
    },
    onSuccess: () => { setDone(pw ? tx('הסיסמה של {0} הוחלפה.', edit!.full_name) : tx('נשמר.')); setEdit(null); setPw(''); refresh() },
  })
  const add = useMutation({
    mutationFn: () => api.adminUsers('create', nf),
    onSuccess: () => { setDone(tx('{0} נוסף. הוא נכנס עם {1} והסיסמה שקבעת.', nf.full_name, nf.email)); setNf({ full_name: '', email: '', phone: '', role: 'rep', password: '' }); setAdding(false); refresh() },
  })
  const gen = () => Array.from(crypto.getRandomValues(new Uint8Array(9))).map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
  return (
    <>
      {done && <p className="mb-3 rounded-[3px] bg-[#eff8e2] px-3 py-2 text-sm text-[#5f9a17]">{done}</p>}
      <div className="card divide-y divide-line">
        {lookups.users.map((u) => (
          <div key={u.id} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${u.is_active ? '' : 'opacity-50'}`}>
            <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: u.color }}>{u.full_name.slice(0, 1)}</span>
            <div className="min-w-0 flex-1"><div className="font-medium text-ink">{u.full_name}</div><div className="truncate text-xs text-slate-500" dir="ltr">{u.email}</div></div>
            {(() => { const ps = lookups.projects.filter((p) => (p.team_ids ?? []).includes(u.id)).map((p) => p.name); return ps.length ? <span className="hidden max-w-[40%] truncate text-xs text-[#1787b8] sm:inline" title={ps.join(', ')}>{tx('צוות: {0}', ps.join(', '))}</span> : null })()}
            <span className="text-xs text-slate-600">{roleLabel[u.role]}{u.is_active ? '' : tx(' · חסום')}</span>
            {(isAdmin || u.id === user.id) && <button aria-label={tx('עריכת {0}', u.full_name)} onClick={() => { openEdit({ ...u }); setPw(''); setDone('') }} className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand"><Pencil size={15} /></button>}
          </div>
        ))}
      </div>
      {isAdmin && !adding && <Btn className="mt-3" variant="primary" onClick={() => { setAdding(true); setDone(''); setNf({ ...nf, password: gen() }) }}>{tx('הוספת משתמש')}</Btn>}
      {isAdmin && adding && (
        <div className="card mt-3 space-y-3 p-4">
          <h3 className="text-base font-semibold text-ink">{tx('משתמש חדש')}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('שם מלא')}><input className="field" value={nf.full_name} onChange={(e) => setNf({ ...nf, full_name: e.target.value })} /></Field>
            <Field label={tx('מייל (שם המשתמש לכניסה)')}><input className="field" dir="ltr" type="email" autoComplete="off" value={nf.email} onChange={(e) => setNf({ ...nf, email: e.target.value })} /></Field>
            <Field label={tx('טלפון')}><input className="field" dir="ltr" value={nf.phone} onChange={(e) => setNf({ ...nf, phone: e.target.value })} /></Field>
            <Field label={tx('תפקיד')}><select className="field" value={nf.role} onChange={(e) => setNf({ ...nf, role: e.target.value as Role })}>{(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}</select></Field>
            <Field label={tx('סיסמה (לפחות 8 תווים)')} className="sm:col-span-2">
              <div className="flex gap-2"><input className="field" dir="ltr" autoComplete="new-password" value={nf.password} onChange={(e) => setNf({ ...nf, password: e.target.value })} /><Btn onClick={() => setNf({ ...nf, password: gen() })}>{tx('סיסמה אקראית')}</Btn></div>
            </Field>
          </div>
          <p className="text-xs text-slate-500">{tx('המשתמש נכנס מיד עם המייל והסיסמה, בלי אימות מייל. מעבירים לו את הסיסמה, והוא יכול להחליף אותה בעצמו.')}</p>
          {add.error != null && <ErrorNote error={add.error} />}
          <div className="flex gap-2">
            <Btn variant="primary" disabled={add.isPending || !nf.full_name.trim() || !nf.email.includes('@') || nf.password.length < 8} onClick={() => add.mutate()}>{add.isPending ? tx('מוסיף…') : tx('הוספה')}</Btn>
            <Btn onClick={() => setAdding(false)}>{tx('ביטול')}</Btn>
          </div>
        </div>
      )}
      {edit && (
        <Modal title={edit.id === user.id ? tx('הפרופיל שלי') : tx('עריכת משתמש')} onClose={() => setEdit(null)} footer={<><Btn onClick={() => setEdit(null)}>{tx('ביטול')}</Btn><Btn variant="primary" disabled={save.isPending || !edit.full_name.trim() || (pw.length > 0 && pw.length < 8)} onClick={() => save.mutate()}>{save.isPending ? tx('שומר…') : tx('שמירה')}</Btn></>}>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tx('שם מלא')} className="col-span-2"><input className="field" value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
            <Field label={tx('טלפון')}><input className="field" dir="ltr" value={edit.phone ?? ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label={tx('צוות')}><input className="field" value={edit.team ?? ''} onChange={(e) => setEdit({ ...edit, team: e.target.value })} /></Field>
            <Field label={tx('תפקיד')}><select className="field" disabled={!isAdmin || edit.id === user.id} value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}</select></Field>
            <Field label={tx('צבע ביומן')}><input type="color" className="h-9 w-16 rounded border border-line" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} /></Field>
            <Field label={tx('שפת הממשק')} className="col-span-2">
              <div className="seg">{(['he', 'en'] as Lang[]).map((l) => <button key={l} type="button" data-on={(edit.lang ?? 'he') === l} onClick={() => setEdit({ ...edit, lang: l })}>{langName[l]}</button>)}</div>
              <p className="mt-1 text-[11px] text-slate-500">{edit.id === user.id ? tx('המערכת תיפתח לך בשפה הזו בכל מכשיר.') : tx('כשהמשתמש ייכנס, המערכת תיפתח לו בשפה הזו. הוא יכול להחליף לעצמו מתפריט המשתמש.')}</p>
            </Field>
            <Field label={edit.id === user.id ? tx('סיסמה חדשה (לא חובה)') : tx('סיסמה חדשה למשתמש (לא חובה)')} className="col-span-2">
              <div className="flex gap-2"><input className="field" dir="ltr" autoComplete="new-password" placeholder={tx('השאירו ריק כדי לא לשנות')} value={pw} onChange={(e) => setPw(e.target.value)} />{isAdmin && edit.id !== user.id && <Btn onClick={() => setPw(gen())}>{tx('סיסמה אקראית')}</Btn>}</div>
            </Field>
            {isAdmin && lookups.projects.some((p) => p.status !== 'archived') && (
              <fieldset className="col-span-2">
                <legend className="label">{tx('צוות בפרויקטים')}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {lookups.projects.filter((p) => p.status !== 'archived').sort((a, b) => Number(!!b.is_workspace) - Number(!!a.is_workspace)).map((p) => {
                    const on = teams.includes(p.id)
                    return <button key={p.id} type="button" aria-pressed={on} onClick={() => setTeams(on ? teams.filter((x) => x !== p.id) : [...teams, p.id])} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>{p.name}</button>
                  })}
                </div>
                <p className="mt-1 text-xs text-slate-500">{tx('איש מכירות בצוות של פרויקט מקבל ממנו לידים בסבב, ורואה פרויקט נפרד. אפשר לערוך את הצוות גם בהגדרות ← פרויקטים.')}</p>
              </fieldset>
            )}
            {isAdmin && edit.id !== user.id && edit.role !== 'admin' && edit.role !== 'manager' && lookups.projects.some((p) => p.is_workspace) && (
              <fieldset className="col-span-2">
                <legend className="label">{tx('מוגבל לפרויקטים (בלי סימון: רואה לפי ההרשאות הרגילות)')}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {lookups.projects.filter((p) => p.is_workspace && p.status !== 'archived').map((p) => {
                    const on = (edit.project_scope ?? []).includes(p.id)
                    return <button key={p.id} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, project_scope: on ? (edit.project_scope ?? []).filter((x) => x !== p.id) : [...(edit.project_scope ?? []), p.id] })} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>{p.name}</button>
                  })}
                </div>
                <p className="mt-1 text-xs text-slate-500">{tx('משתמש מוגבל רואה רק לידים ומתעניינים של הפרויקטים שסומנו, ומה ששויך אליו אישית. צריך לצרף אותו גם לצוות הפרויקט.')}</p>
              </fieldset>
            )}
            {isAdmin && edit.id !== user.id && <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} />{tx('משתמש פעיל (ביטול הסימון חוסם את הכניסה שלו)')}</label>}
            {save.error != null && <div className="col-span-2"><ErrorNote error={save.error} /></div>}
          </div>
        </Modal>
      )}
    </>
  )
}

/** הודעה מוכנה לאיש הדיגיטל: הקישור של הממשק והוראות חיבור ל-Zapier ול-Make */
function digitalGuide(company: string, url: string) {
  return [
    tx('שלום,'),
    tx('מצורפים פרטי הממשק הדיגיטלי לקליטת לידים ל-Avelon CRM של {0}.', company),
    '',
    tx('כתובת הממשק (Webhook):'),
    url,
    tx('הכתובת כוללת מפתח אישי. לא לפרסם אותה ולא להעביר למי שלא צריך.'),
    '',
    'Zapier',
    tx('1. טריגר: Facebook Lead Ads, New Lead. בוחרים עמוד וטופס. אם כבר יש זאפ שמעביר את הלידים למערכת אחרת, מוסיפים לו צעד.'),
    tx('2. פעולה: Webhooks by Zapier, POST. ב-URL מדביקים את הכתובת שלמעלה. Payload Type: Form.'),
    tx('3. ב-Data: name, phone, email מהליד. media עם הערך facebook. campaign, ad_group, ad משמות הקמפיין, הסדרה והמודעה. לכל שאלת סינון בטופס שורה עם נוסח השאלה.'),
    tx('4. Test, ואז Publish.'),
    '',
    'Make',
    tx('1. מודול ראשון: Facebook Lead Ads, New Lead. מחברים את חשבון הפייסבוק ובוחרים עמוד וטופס.'),
    tx('2. מודול שני: HTTP, Make a request. URL: הכתובת שלמעלה. Method: POST. Body type: Application/x-www-form-urlencoded.'),
    tx('3. אותם שדות: name, phone, email, media, campaign, ad_group, ad, ושדה לכל שאלת סינון.'),
    tx('4. Run once עם ליד בדיקה, ואז מפעילים את התרחיש עם Scheduling: Immediately.'),
    '',
    tx('שדות נוספים שהממשק מקבל: city, content, project, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid.'),
    tx('חובה טלפון או מייל בכל ליד. ליד של מתעניין קיים נכנס כליד חוזר ולא נכפל.'),
  ].join('\n')
}

function InterfaceLinks() {
  const { lookups, isManager, userName, openContact, account } = useApp()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['rows', 'interfaces'], queryFn: () => api.listRows<Interface>('interfaces') })
  const [link, setLink] = useState<{ id: string; url: string; key: string } | null>(null)
  const [copied, setCopied] = useState(''); const [test, setTest] = useState<{ id: string; text: string; contact?: string } | null>(null)
  const refresh = () => { for (const k of ['rows', 'leads', 'activities', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const make = useMutation({ mutationFn: (id: string) => api.createInterfaceKey(id).then((r) => ({ id, ...r })), onSuccess: (r) => { setLink(r); refresh() } })
  const send = useMutation({
    mutationFn: (i: Interface) => api.ingestLead({ name: tx('ליד בדיקה'), phone: `050-${Math.floor(1000000 + Math.random() * 8999999)}`, content: tx('בדיקת הממשק "{0}"', i.name), interface_id: i.id, campaign: 'test' }).then((r) => ({ i, r })),
    onSuccess: ({ i, r }) => { setTest({ id: i.id, text: tx('הליד נקלט ושויך ל{0}. נפתחה משימת "ליצור קשר".', userName(r.rep_id) || tx('אף נציג (אין נציג ברירת מחדל וסבב כבוי)')), contact: r.contact_id }); refresh() },
  })
  const copy = (t: string, id: string) => { void navigator.clipboard?.writeText(t).then(() => { setCopied(id); setTimeout(() => setCopied(''), 1500) }).catch(() => undefined) }
  const rows = q.data ?? []
  return (
    <div className="mt-6 space-y-4">
      <h2 className="text-[1.12rem] font-normal text-ink">{tx('קישורי קליטת לידים')}</h2>
      {api.mode === 'demo' && <p className="rounded-lg bg-[#fdf2d8] px-3 py-2 text-xs text-[#7a5a10]">{tx('במצב הדגמה הקישור הוא דוגמה בלבד. קישור אמיתי ייווצר אחרי חיבור בסיס הנתונים. "ליד בדיקה" עובד כבר עכשיו ומראה את כל המסלול.')}</p>}
      {rows.map((i) => (
        <div key={i.id} className="card p-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold text-ink">{i.name}</h3>
            <Badge color={i.is_active ? '#8cc63f' : '#94a3b8'}>{i.is_active ? tx('פעיל') : tx('כבוי')}</Badge>
            <span className="text-xs text-slate-500">{i.kind === 'form' ? tx('טופס') : i.kind === 'api' ? 'API' : 'Webhook'}</span>
            <div className="ms-auto flex gap-2">
              <Btn size="sm" disabled={send.isPending} onClick={() => send.mutate(i)}>{tx('ליד בדיקה')}</Btn>
              {isManager && <Btn size="sm" variant="primary" disabled={make.isPending} onClick={() => make.mutate(i.id)}>{i.key_prefix ? tx('קישור חדש') : tx('יצירת קישור')}</Btn>}
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px] sm:grid-cols-4">
            {([[tx('מקור ברירת מחדל'), lookups.media.find((m) => m.id === i.default_media_id)?.name ?? tx('לפי הפנייה')], [tx('איש מכירות'), userName(i.default_rep_id) || tx('סבב נציגים')],
              [tx('פרויקט'), lookups.projects.find((p) => p.id === i.project_id)?.name ?? tx('לפי הפנייה')], [tx('ליד אחרון'), i.last_lead_at ? fmtDateTime(i.last_lead_at) : tx('עוד לא התקבל')]] as [string, string][]).map(([l, v]) => (
              <div key={l}><dt className="text-xs text-slate-500">{l}</dt><dd className="font-medium text-ink">{v}</dd></div>
            ))}
          </dl>
          <p className="mt-2 text-xs text-slate-500">{i.key_prefix ? <>{tx('קיים קישור פעיל (מפתח שמתחיל ב-')}<span dir="ltr">{i.key_prefix}…</span>{tx('). יצירת קישור חדש מבטלת את הקודם.')}</> : tx('עוד לא נוצר קישור לממשק הזה.')}</p>
          {link?.id === i.id && (
            <div className="mt-3 rounded-lg border border-brand/40 bg-brand-soft p-3">
              <p className="mb-1.5 text-xs font-medium text-[#1787b8]">{tx('הקישור מוצג פעם אחת. להעתיק ולשמור עכשיו.')}</p>
              <div className="flex gap-2"><input readOnly dir="ltr" className="field !bg-white text-xs" value={link.url} onFocus={(e) => e.target.select()} /><Btn size="sm" onClick={() => copy(link.url, 'url')}>{copied === 'url' ? tx('הועתק') : tx('העתקה')}</Btn></div>
              <div className="mt-2 flex gap-2"><input readOnly dir="ltr" aria-label="Verify token" className="field !bg-white text-xs" value={link.key} onFocus={(e) => e.target.select()} /><Btn size="sm" onClick={() => copy(link.key, 'key')}>{copied === 'key' ? tx('הועתק') : 'Verify token'}</Btn></div>
              <div className="mt-3 border-t border-brand/30 pt-3">
                <p className="mb-1.5 text-xs text-slate-600">{tx('הוראות חיבור מוכנות לאיש הדיגיטל, עם הקישור בפנים (Zapier ו-Make):')}</p>
                <div className="flex flex-wrap gap-2">
                  <Btn size="sm" variant="primary" onClick={() => copy(digitalGuide(account.name, link.url), 'guide')}>{copied === 'guide' ? tx('הועתק') : tx('העתקת ההוראות')}</Btn>
                  <a className="inline-flex items-center rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50" href={`mailto:?subject=${encodeURIComponent(tx('ממשק דיגיטלי: קליטת לידים ל-CRM של {0}', account.name))}&body=${encodeURIComponent(digitalGuide(account.name, link.url))}`}>{tx('שליחה במייל')}</a>
                  <a className="inline-flex items-center rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(digitalGuide(account.name, link.url))}`}>{tx('שליחה בוואטסאפ')}</a>
                </div>
              </div>
            </div>
          )}
          {test?.id === i.id && <p className="mt-3 rounded-lg bg-[#eff8e2] px-3 py-2 text-xs text-[#5f9a17]">{test.text} {test.contact && <button className="font-semibold underline" onClick={() => openContact(test.contact!)}>{tx('פתיחת הכרטיס')}</button>}</p>}
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-slate-500">{tx('מוסיפים ממשק למעלה, ואז יוצרים לו קישור.')}</p>}
      {(make.error ?? send.error) != null && <ErrorNote error={make.error ?? send.error} />}
      <ConnectGuide url={link?.url} project={lookups.projects.find((p) => p.id === rows.find((r) => r.id === link?.id)?.project_id)?.name} />

      <FacebookConnect />

      <div className="card p-4 text-[13px] leading-relaxed text-slate-700">
        <p className="text-xs text-slate-500">{tx('חלופה לחיבור הישיר: Zapier או Make, טריגר "New Lead" ופעולת Webhook (POST) לקישור של הממשק.')}</p>
        <h3 className="mb-1 mt-4 text-sm font-semibold text-ink">{tx('שדות שהקישור מקבל')}</h3>
        <p dir="ltr" className="rounded-lg bg-sand px-3 py-2 text-left font-mono text-[11.5px] text-slate-700">name, phone, email, city, content, media, project, campaign, ad_group, ad, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, fbc, campaign_id, adgroup_id, ad_id, device, rep_id, idempotency_key</p>
        <p className="mt-2 text-xs text-slate-500">{tx('חובה טלפון או מייל. מתעניין קיים מזוהה לפי טלפון או מייל ונפתח לו ליד חוזר. שדות אחרים מהטופס נשמרים על הליד. איש מכירות: מהפנייה, אחרת ברירת המחדל של הממשק, אחרת איש המכירות של המתעניין, אחרת סבב.')}</p>
      </div>
    </div>
  )
}

function Company() {
  const { account, user } = useApp()
  const qc = useQueryClient()
  const auto = useMutation({ mutationFn: (v: boolean) => api.updateAccount({ auto_assign: v }), onSuccess: () => qc.invalidateQueries({ queryKey: ['session'] }) })
  return (
    <div className="card max-w-3xl space-y-3 p-4">
      <CompanyBrand />
      <Field label={tx('אזור זמן')}><input className="field" disabled dir="ltr" value={account.timezone} /></Field>
      <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" disabled={user.role !== 'admin'} checked={account.auto_assign !== false} onChange={(e) => auto.mutate(e.target.checked)} />
        <span><b className="font-medium text-ink">{tx('סבב נציגים')}</b><br /><span className="text-xs text-slate-500">{tx('ליד שנכנס בלי איש מכירות משויך אוטומטית לנציג הפעיל שקיבל ליד לפני הכי הרבה זמן.')}</span></span></label>
      {auto.error != null && <ErrorNote error={auto.error} />}
      <AiKey />
      <Automations />
      <CompanyCalc />
    </div>
  )
}

/** אוטומציות: משימות המשך אוטומטיות והתראת ליד שלא טופל */
function Automations() {
  const { account, user } = useApp()
  const qc = useQueryClient()
  const st = account.settings ?? {}
  const set = useMutation({ mutationFn: (patch: AccountSettings) => api.updateAccount({ settings: { ...st, ...patch } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['session'] }) })
  const admin = user.role === 'admin'
  const row = (k: keyof AccountSettings, title: string, about: string, unit: 'days' | 'minutes', defOn: boolean, defN: number) => {
    const v = (st[k] ?? {}) as { on?: boolean; days?: number; minutes?: number }
    const on = v.on ?? defOn; const n = v[unit] ?? defN
    return (
      <div className="flex items-start gap-2 border-t border-line pt-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-1" aria-label={title} disabled={!admin || set.isPending} checked={on} onChange={(e) => set.mutate({ [k]: { ...v, on: e.target.checked } })} />
        <span className="min-w-0 flex-1"><b className="font-medium text-ink">{title}</b><br /><span className="text-xs text-slate-500">{about}</span></span>
        <label className="flex shrink-0 items-center gap-1 text-xs text-slate-500"><input type="number" min={1} max={unit === 'days' ? 60 : 1440} className="field !w-16 !px-2 !py-1 text-xs" disabled={!admin || !on} defaultValue={n} key={n}
          onBlur={(e) => { const x = Math.max(1, Number(e.target.value) || defN); if (x !== n) set.mutate({ [k]: { ...v, on, [unit]: x } }) }} />{unit === 'days' ? tx('ימים') : tx('דקות')}</label>
      </div>
    )
  }
  return (
    <div className="space-y-3 pt-2">
      <h3 className="text-sm font-bold text-ink">{tx('אוטומציות')}</h3>
      {row('followup_noanswer', tx('משימת המשך אחרי "אין מענה"'), tx('כשמסמנים "אין מענה" בכרטיס, נפתחת לנציג משימה "לא ענה: לנסות שוב" בעוד מספר הימים שנקבע, ב-10:00.'), 'days', true, 1)}
      {row('followup_meeting', tx('פולואפ אחרי פגישה'), tx('כשפגישה מסומנת כבוצעה, נפתחת משימת "פולואפ אחרי פגישה" בעוד מספר הימים שנקבע.'), 'days', true, 2)}
      {row('lead_alert', tx('התראה על ליד שלא טופל'), tx('ליד חדש שלא טופל תוך הזמן שנקבע מופיע בהתראות (הפעמון) אצל הנציג ואצל המנהלים. כרגע כבוי.'), 'minutes', false, 15)}
      <div className="flex items-start gap-2 border-t border-line pt-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-1" aria-label={tx('כל ליד מסתיים בצעד הבא')} disabled={!admin || set.isPending} checked={st.require_next_step?.on === true} onChange={(e) => set.mutate({ require_next_step: { on: e.target.checked } })} />
        <span className="min-w-0 flex-1"><b className="font-medium text-ink">{tx('כל ליד מסתיים בצעד הבא')}</b><br /><span className="text-xs text-slate-500">{tx('כשלמתעניין לא נשארת משימה או פגישה פתוחה (אחרי סימון "בוצע", הערה או שיחה), הנציג מתבקש לבחור: משימה, פולואפ עתידי, רלוונטי לפרויקט עתידי (בשניהם נפתחת משימה), או לא רלוונטי עם סיבה. בתיק של מתעניין בלי צעד הבא מופיעה התראה.')}</span></span>
      </div>
      <div className="flex items-start gap-2 border-t border-line pt-3 text-sm text-slate-700">
        <input type="checkbox" className="mt-1" aria-label={tx('לספור מפגשי חתימה בסטטיסטיקות הפגישות')} disabled={!admin || set.isPending} checked={st.signing_in_stats?.on === true} onChange={(e) => set.mutate({ signing_in_stats: { on: e.target.checked } })} />
        <span className="min-w-0 flex-1"><b className="font-medium text-ink">{tx('לספור מפגשי חתימה בסטטיסטיקות הפגישות')}</b><br /><span className="text-xs text-slate-500">{tx('מפגש חתימה הוא סיום המכירה ולא פגישת מכירה. כשהאפשרות כבויה (ברירת המחדל), הוא לא נספר בפגישות בדף הלידים, בדוחות ובזמני ההמרה, והוא עדיין מופיע ביומן ובכרטיס.')}</span></span>
      </div>
      <p className="text-[11px] text-slate-400">{tx('משימת המשך לא נפתחת אם למתעניין כבר יש משימה או פגישה פתוחה בעתיד, ולא נקבעת לשישי או שבת.')}</p>
      <AutoWhatsApp admin={admin} st={st} save={(v) => set.mutate({ auto_whatsapp: v })} busy={set.isPending} />
      {set.error != null && <ErrorNote error={set.error} />}
    </div>
  )
}

/** הפרמטרים של החברה לחישוב הצעות מחיר ותשואות: עלויות רכישה והוצאות השכרה. כל פרויקט משתמש בהם, אלא אם הוגדרו לו פרמטרים משלו */
function CompanyCalc() {
  const { account, user } = useApp()
  const qc = useQueryClient()
  const admin = user.role === 'admin'
  const saved = useCalc(null)
  const [v, setV] = useState<CalcModel>(saved)
  const dirty = JSON.stringify(v) !== JSON.stringify(saved)
  const save = useMutation({ mutationFn: (calc: CalcModel) => api.updateAccount({ settings: { ...(account.settings ?? {}), calc } }), onSuccess: () => qc.invalidateQueries({ queryKey: ['session'] }) })
  return (
    <div className="space-y-3 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-bold text-ink">{tx('פרמטרים לחישוב הצעות מחיר ותשואות')}</h3>
        {!account.settings?.calc && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">{tx('ברירת מחדל')}</span>}
      </div>
      <p className="text-xs text-slate-500">{tx('המספרים של החברה: מס רכישה, עו"ד, נוטריון, תיווך, ריהוט, דמי ניהול והוצאות. הם משמשים את כל הפרויקטים, את מצב הפגישה ואת הצעות המחיר. בפרויקט מסוים אפשר להגדיר פרמטרים אחרים (מלאי ← נתוני חישוב), ובפגישה אפשר להתאים אותם ללקוח בלי לשנות כאן.')}</p>
      <CalcModelEditor value={v} onChange={setV} disabled={!admin} />
      {admin && (
        <div className="flex flex-wrap gap-2">
          <Btn variant="primary" disabled={!dirty || save.isPending} onClick={() => save.mutate(v)}>{save.isPending ? tx('שומר…') : tx('שמירת הפרמטרים')}</Btn>
          {dirty && <Btn onClick={() => setV(saved)}>{tx('ביטול השינויים')}</Btn>}
          <Btn className="ms-auto" onClick={() => setV(calcDefaults())}>{tx('ברירת המחדל של המערכת')}</Btn>
        </div>
      )}
      {save.error != null && <ErrorNote error={save.error} />}
    </div>
  )
}

/** מפתח Anthropic לעוזר ה-AI. נשמר בשרת בלבד ולא מוצג שוב; רואים רק ארבעה תווים אחרונים */
function AiKey() {
  const { user } = useApp()
  const qc = useQueryClient()
  const admin = user.role === 'admin'
  const st = useQuery({ queryKey: ['ai-key'], queryFn: () => api.aiKeyStatus() })
  const [k, setK] = useState('')
  const save = useMutation({ mutationFn: (v: string | null) => api.setAiKey(v), onSuccess: () => { setK(''); void qc.invalidateQueries({ queryKey: ['ai-key'] }) } })
  const on = st.data?.configured
  return (
    <div className="space-y-2 border-t border-line pt-3 text-sm text-slate-700">
      <div className="flex items-center gap-2">
        <Sparkles size={16} className="text-violet" />
        <b className="font-medium text-ink">{tx('עוזר AI')}</b>
        <span className={`rounded-full px-2 py-0.5 text-xs ${on ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{on ? tx('פעיל · מפתח שמסתיים ב-{0}', st.data?.last4 ?? '') : tx('לא מחובר')}</span>
      </div>
      <p className="text-xs text-slate-500">{tx('בכרטיס של כל מתעניין אפשר לשאול את העוזר: תקציר, מה הוא מחפש, ההתנגדויות, מה היה בפגישה, הצעד הבא, ולנסח הודעה. העוזר קורא רק את מה שהמשתמש מורשה לראות.')}</p>
      {admin && (
        <div className="flex flex-wrap items-center gap-2">
          <input className="field !w-80 max-w-full" dir="ltr" type="password" autoComplete="off" placeholder={on ? tx('מפתח חדש להחלפה') : 'sk-ant-…'} value={k} onChange={(e) => setK(e.target.value.trim())} />
          <Btn variant="primary" disabled={k.length < 20 || save.isPending} onClick={() => save.mutate(k)}>{save.isPending ? tx('שומר…') : tx('שמירה')}</Btn>
          {on && <Btn variant="danger" disabled={save.isPending} onClick={() => { if (window.confirm(tx('להסיר את מפתח ה-AI? העוזר יפסיק לעבוד עד שיוכנס מפתח חדש.'))) save.mutate(null) }}>{tx('הסרה')}</Btn>}
        </div>
      )}
      {admin && <p className="text-[11px] text-slate-400">{tx('יוצרים מפתח ב-console.anthropic.com תחת API Keys. המפתח נשמר בשרת בלבד, לא מוצג שוב ולא נגיש לאף משתמש.')}</p>}
      {save.error != null && <ErrorNote error={save.error} />}
    </div>
  )
}

/** הודעת וואטסאפ אוטומטית לכל ליד שנכנס, מהמספר של החברה */
function AutoWhatsApp({ admin, st, save, busy }: { admin: boolean; st: AccountSettings; save: (v: NonNullable<AccountSettings['auto_whatsapp']>) => void; busy: boolean }) {
  const { lookups, account } = useApp()
  const v = st.auto_whatsapp ?? {}
  const [text, setText] = useState(v.text ?? tx('היי {שם פרטי}, תודה שפנית ל{חברה}! קיבלנו את הפרטים שלך ונחזור אליך בהקדם 🙂'))
  const ref = useRef<HTMLTextAreaElement>(null)
  const wsList: [string, string][] = [['main', tx('ראשי')], ...lookups.projects.filter((p) => p.is_workspace && p.status !== 'archived').map((p) => [p.id, p.name] as [string, string])]
  const ws = v.workspaces?.length ? v.workspaces : ['main']
  const fields = ['שם פרטי', 'שם מלא', 'פרויקט', 'נציג', 'חברה']   // השרת מזהה את השמות בעברית
  const insert = (f: string) => {
    const el = ref.current, tok = `{${f}}`
    const at = el?.selectionStart ?? text.length
    const next = text.slice(0, at) + tok + text.slice(el?.selectionEnd ?? at)
    setText(next); save({ ...v, text: next })
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + tok.length, at + tok.length) })
  }
  const sample: Record<string, string> = { 'שם פרטי': 'דנה', 'שם': 'דנה', 'שם מלא': 'דנה לוי', 'פרויקט': 'Kristalli 4', 'נציג': 'גל', 'חברה': account.name }
  const preview = text.replace(/\{([^}]+)\}/g, (m, k: string) => sample[k] ?? m)
  return (
    <div className="space-y-3 border-t border-line pt-3 text-sm text-slate-700">
      <div className="flex items-start gap-2">
        <input type="checkbox" className="mt-1" aria-label={tx('הודעת וואטסאפ אוטומטית לליד חדש')} disabled={!admin || busy} checked={v.on === true} onChange={(e) => save({ ...v, text, on: e.target.checked })} />
        <span className="min-w-0 flex-1"><b className="font-medium text-ink">{tx('הודעת וואטסאפ אוטומטית לליד חדש')}</b><br />
          <span className="text-xs text-slate-500">{tx('כל ליד שנכנס מפייסבוק, מהאתר או מכל חיבור אחר מקבל מיד את ההודעה הזו מהוואטסאפ של החברה. ההודעה נרשמת ביומן של המתעניין, והליד נשאר "לא טופל" עד שאיש המכירות מטפל בו.')}</span></span>
      </div>
      {(v.on || admin) && (
        <div className="ms-6 grid gap-3 lg:grid-cols-[1fr_300px]">
          <div className="space-y-2">
            <textarea ref={ref} rows={4} className="field" dir="auto" disabled={!admin} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== (v.text ?? '')) save({ ...v, text }) }} />
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500">{tx('הוספת שדה:')}</span>
              {fields.map((f) => <button key={f} type="button" disabled={!admin} onClick={() => insert(f)} className="rounded-full border border-line bg-white px-2.5 py-0.5 text-ink hover:border-brand hover:text-brand">{`{${f}}`}</button>)}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
              <span className="flex items-center gap-1.5"><span className="text-slate-500">{tx('לידים של:')}</span>
                {wsList.map(([id, name]) => <label key={id} className="flex items-center gap-1"><input type="checkbox" disabled={!admin} checked={ws.includes(id)} onChange={(e) => { const next = e.target.checked ? [...ws, id] : ws.filter((x) => x !== id); if (next.length) save({ ...v, text, workspaces: next }) }} />{name}</label>)}
              </span>
              <label className="flex items-center gap-1"><input type="checkbox" disabled={!admin} checked={v.returning === true} onChange={(e) => save({ ...v, text, returning: e.target.checked })} />{tx('לשלוח גם ללידים חוזרים')}</label>
            </div>
            <p className="text-[11px] text-slate-400">{tx('לא נשלחת הודעה: לליד שהגיע מוואטסאפ, למספר שקיבל מאיתנו הודעה ב-24 השעות האחרונות, למתעניין חסום או לא רלוונטי, וכשהוואטסאפ של החברה לא מחובר.')}</p>
          </div>
          <div>
            <div className="mb-1 text-xs text-slate-500">{tx('כך זה ייראה אצל הליד:')}</div>
            <div className="rounded-lg bg-[#efeae2] p-3">
              <div dir="auto" className="ms-auto w-fit max-w-full whitespace-pre-wrap rounded-lg rounded-se-none bg-[#d9fdd3] px-3 py-2 text-[13.5px] leading-snug text-[#111b21] shadow-sm">{preview || '…'}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** פתיחת פרויקט חדש בחברה בצעד אחד: צוות, חלוקת לידים, הפרדה, וקישור לידים משלו */
function NewProject() {
  const { lookups, account } = useApp()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const blank = { name: '', city: '', team: [] as string[], mode: 'rotation' as 'rotation' | 'fixed' | 'pool', rep: '', separate: true }
  const [f, setF] = useState(blank)
  const [done, setDone] = useState<{ name: string; url: string } | null>(null)
  const [copied, setCopied] = useState('')
  const reps = lookups.users.filter((u) => u.is_active)
  const create = useMutation({
    mutationFn: async () => {
      const name = f.name.trim()
      if (lookups.projects.some((p) => p.name.trim().toLowerCase() === name.toLowerCase())) throw new Error(tx('כבר יש פרויקט בשם הזה.'))
      await api.saveSetting('projects', { name, city: f.city.trim() || null, status: 'active', is_workspace: true, lead_mode: f.mode, lead_rep_id: f.mode === 'fixed' ? f.rep || null : null, team_ids: f.team, separate_leads: f.separate })
      const proj = (await api.lookups()).projects.find((p) => p.name === name)
      if (!proj) throw new Error(tx('הפרויקט נוצר, אבל לא הצלחתי ליצור לו קישור. אפשר ליצור אותו למטה, ב"קישור לידים לכל פרויקט".'))
      await api.saveSetting('interfaces', { name: tx('{0}: לידים', name), kind: 'webhook', project_id: proj.id, is_active: true })
      const itf = (await api.listRows<Interface>('interfaces')).find((x) => x.project_id === proj.id)
      if (!itf) throw new Error(tx('הפרויקט נוצר, אבל לא הצלחתי ליצור לו קישור. אפשר ליצור אותו למטה, ב"קישור לידים לכל פרויקט".'))
      const r = await api.createInterfaceKey(itf.id)
      return { name, url: r.url }
    },
    onSuccess: (r) => { setDone(r); setF(blank); for (const k of ['lookups', 'rows']) void qc.invalidateQueries({ queryKey: [k] }) },
    onError: () => { for (const k of ['lookups', 'rows']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const copy = (t: string, id: string) => { void navigator.clipboard?.writeText(t).then(() => { setCopied(id); setTimeout(() => setCopied(''), 1500) }).catch(() => undefined) }
  const valid = f.name.trim() && (f.mode !== 'fixed' || f.rep) && (f.mode !== 'rotation' || f.team.length > 0)

  if (!open && !done) return <div className="mb-4"><Btn variant="primary" onClick={() => setOpen(true)}>{tx('פתיחת פרויקט חדש')}</Btn></div>
  return (
    <div className="card mb-4 max-w-2xl space-y-3 p-4">
      <h2 className="text-sm font-bold text-ink">{tx('פרויקט חדש')}</h2>
      {done ? (
        <>
          <p className="rounded-lg bg-[#eff8e2] px-3 py-2 text-xs text-[#5f9a17]">{tx('הפרויקט "')}{done.name}{tx('" נפתח. כל ליד שיגיע מהקישור הזה ייכנס רק אליו ויחולק לצוות שלו.')}</p>
          <p className="text-xs font-medium text-[#1787b8]">{tx('הקישור מוצג פעם אחת. להעתיק ולשמור עכשיו.')}</p>
          <div className="flex gap-2"><input readOnly dir="ltr" aria-label={tx('קישור הלידים של הפרויקט')} className="field text-xs" value={done.url} onFocus={(e) => e.target.select()} /><Btn size="sm" onClick={() => copy(done.url, 'url')}>{copied === 'url' ? tx('הועתק') : tx('העתקה')}</Btn></div>
          <div className="flex flex-wrap gap-2">
            <Btn size="sm" variant="primary" onClick={() => copy(digitalGuide(tx('{0}, פרויקט {1}', account.name, done.name), done.url), 'guide')}>{copied === 'guide' ? tx('הועתק') : tx('העתקת הוראות לאיש הדיגיטל')}</Btn>
            <Btn size="sm" onClick={() => { setDone(null); setOpen(false) }}>{tx('סיום')}</Btn>
          </div>
        </>
      ) : (
        <>
          <p className="text-xs text-slate-500">{tx('פרויקט הוא סביבת עבודה נפרדת בתוך החברה: קישור לידים משלו, צוות משלו וחלוקת לידים משלו. שאר הפרויקטים לא מושפעים.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('שם הפרויקט')}><input className="field" placeholder={tx('למשל: יוון')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label={tx('עיר / אזור (לא חובה)')}><input className="field" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
          </div>
          <fieldset>
            <legend className="label">{tx('צוות הפרויקט: מי מקבל ורואה את הלידים שלו')}</legend>
            <div className="flex flex-wrap gap-1.5">
              {reps.map((u) => {
                const on = f.team.includes(u.id)
                return <button key={u.id} type="button" aria-pressed={on} onClick={() => setF({ ...f, team: on ? f.team.filter((x) => x !== u.id) : [...f.team, u.id] })} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-brand bg-brand text-white' : 'border-line bg-white text-slate-600 hover:border-brand'}`}>{u.full_name}</button>
              })}
            </div>
            <p className="mt-1 text-xs text-slate-500">{tx('נציג יכול להיות בכמה פרויקטים. מנהלים רואים את כל הפרויקטים.')}</p>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('חלוקת הלידים')}><select className="field" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as typeof f.mode })}><option value="rotation">{tx('סבב בין צוות הפרויקט')}</option><option value="fixed">{tx('איש מכירות קבוע')}</option><option value="pool">{tx('מאגר שהצוות מחלק בעצמו')}</option></select></Field>
            {f.mode === 'fixed' && <Field label={tx('איש המכירות')}><select className="field" value={f.rep} onChange={(e) => setF({ ...f, rep: e.target.value })}><option value="">{tx('בחירה')}</option>{reps.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></Field>}
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={f.separate} onChange={(e) => setF({ ...f, separate: e.target.checked })} />
            <span><b className="font-medium text-ink">{tx('פרויקט נפרד')}</b><br /><span className="text-xs text-slate-500">{tx('הלידים של הפרויקט גלויים רק לצוות שלו ולמנהלים. נציגים אחרים לא רואים אותם.')}</span></span></label>
          {f.mode === 'rotation' && f.team.length === 0 && <p className="text-xs text-alert">{tx('לסבב צריך לבחור לפחות נציג אחד בצוות.')}</p>}
          {create.error != null && <ErrorNote error={create.error} />}
          <div className="flex gap-2"><Btn variant="confirm" disabled={!valid || create.isPending} onClick={() => create.mutate()}>{create.isPending ? tx('פותח…') : tx('פתיחת הפרויקט')}</Btn><Btn onClick={() => { setOpen(false); create.reset() }}>{tx('ביטול')}</Btn></div>
        </>
      )}
    </div>
  )
}

/** קישור לידים לכל פרויקט: יוצר ממשק שמשויך לפרויקט, כך שכל ליד מהקישור נכנס לפרויקט ולחלוקה שלו */
function ProjectLinks() {
  const { lookups, isManager, userName, openContact } = useApp()
  const qc = useQueryClient()
  const itfs = useQuery({ queryKey: ['rows', 'interfaces'], queryFn: () => api.listRows<Interface>('interfaces') })
  const [link, setLink] = useState<{ project: string; url: string } | null>(null)
  const [test, setTest] = useState<{ project: string; text: string; contact?: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const refresh = () => { for (const k of ['rows', 'leads', 'activities', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const ensure = async (projectId: string, name: string) => {
    let i = (await api.listRows<Interface>('interfaces')).find((x) => x.project_id === projectId)
    if (!i) {
      await api.saveSetting('interfaces', { name: tx('{0}: לידים', name), kind: 'webhook', project_id: projectId, is_active: true })
      i = (await api.listRows<Interface>('interfaces')).find((x) => x.project_id === projectId)
    }
    if (!i) throw new Error(tx('לא הצלחתי ליצור ממשק לפרויקט'))
    return i
  }
  const make = useMutation({
    mutationFn: async (p: { id: string; name: string }) => { const i = await ensure(p.id, p.name); const r = await api.createInterfaceKey(i.id); return { project: p.id, url: r.url } },
    onSuccess: (r) => { setLink(r); setCopied(false); refresh() },
  })
  const send = useMutation({
    mutationFn: async (p: { id: string; name: string }) => {
      const r = await api.ingestLead({ name: tx('ליד בדיקה'), phone: `050-${Math.floor(1000000 + Math.random() * 8999999)}`, content: tx('בדיקת קליטה לפרויקט {0}', p.name), project: p.name, campaign: 'test' })
      return { p, r }
    },
    onSuccess: ({ p, r }) => { setTest({ project: p.id, text: r.rep_id ? tx('הליד נקלט לפרויקט ושויך ל{0}.', userName(r.rep_id)) : tx('הליד נקלט לפרויקט בלי איש מכירות (מאגר לצוות).'), contact: r.contact_id }); refresh() },
  })
  // קישור לידים יש לסביבות עבודה, ולבניין שכבר יש לו קישור
  const projects = lookups.projects.filter((p) => p.status !== 'archived' && (p.is_workspace || (itfs.data ?? []).some((x) => x.project_id === p.id)))
  if (!projects.length) return null
  return (
    <div className="mt-6 space-y-3">
      <h2 className="text-[1.12rem] font-normal text-ink">{tx('קישור לידים לכל פרויקט')}</h2>
      <p className="text-xs text-slate-500">{tx('כל ליד שמגיע מהקישור של פרויקט נכנס אליו ומחולק לפי ההגדרה שלו. את הקישור מדביקים בדף הנחיתה, ב-Zapier/Make או ב-Webhook של פייסבוק.')}</p>
      {projects.map((p) => {
        const i = (itfs.data ?? []).find((x) => x.project_id === p.id)
        return (
          <div key={p.id} className="card p-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 className="text-sm font-semibold text-ink">{p.name}</h3>
              {p.separate_leads && <Badge color="#a763c9">{tx('נפרד')}</Badge>}
              <span className="text-xs text-slate-500">{projectSummary(p as unknown as Record<string, unknown>, userName)}</span>
              <div className="ms-auto flex gap-2">
                <Btn size="sm" disabled={send.isPending} onClick={() => send.mutate(p)}>{tx('ליד בדיקה')}</Btn>
                {isManager && <Btn size="sm" variant="primary" disabled={make.isPending} onClick={() => make.mutate(p)}>{i?.key_prefix ? tx('קישור חדש') : tx('יצירת קישור')}</Btn>}
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500">{i?.key_prefix ? <>{tx('יש קישור פעיל')}{i.last_lead_at ? tx(', ליד אחרון {0}', fmtDateTime(i.last_lead_at)) : tx(', עוד לא התקבל ליד')}{tx('. קישור חדש מבטל את הקודם.')}</> : tx('עוד אין קישור לפרויקט הזה.')}</p>
            {link?.project === p.id && (
              <div className="mt-2 flex gap-2 rounded-[3px] border border-brand/40 bg-brand-soft p-2">
                <input readOnly dir="ltr" aria-label={tx('קישור הפרויקט')} className="field !bg-white text-xs" value={link.url} onFocus={(e) => e.target.select()} />
                <Btn size="sm" onClick={() => { void navigator.clipboard?.writeText(link.url).then(() => setCopied(true)) }}>{copied ? tx('הועתק') : tx('העתקה')}</Btn>
              </div>
            )}
            {link?.project === p.id && <p className="mt-1 text-[11px] text-[#1787b8]">{tx('הקישור מוצג פעם אחת. להעתיק ולשמור עכשיו.')}</p>}
            {link?.project === p.id && <div className="mt-3"><ConnectGuide url={link.url} project={p.name} /></div>}
            {test?.project === p.id && <p className="mt-2 rounded-[3px] bg-[#eff8e2] px-3 py-1.5 text-xs text-[#5f9a17]">{test.text} {test.contact && <button className="font-semibold underline" onClick={() => openContact(test.contact!)}>{tx('פתיחת הכרטיס')}</button>}</p>}
          </div>
        )
      })}
      {(make.error ?? send.error) != null && <ErrorNote error={make.error ?? send.error} />}
    </div>
  )
}

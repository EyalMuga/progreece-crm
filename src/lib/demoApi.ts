// מצב הדגמה: אותו ממשק כמו Supabase, עם נתוני דוגמה בזיכרון. שום דבר לא נשמר.
import type {
  Api, Account, Activity, ActivityInput, AuditEntry, Contact, ContactInput, ContactPerson, Invite, Lead, LeadQuery, LeadRow,
  Lookups, Session, SettingsTable, User,
} from './types'

let seed = 42
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
let idc = 1000
const uid = () => `d-${(idc++).toString(36)}`
const iso = (d: Date) => d.toISOString()
const daysAgo = (n: number, h = 10, m = 0) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, m, 0, 0); return d }
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 60))

const account: Account = { id: 'acc', name: 'פרו גריס', timezone: 'Asia/Jerusalem', default_country_code: '972' }
const users: User[] = [
  { id: 'u1', account_id: 'acc', full_name: 'מוגה', email: 'muga@example.com', role: 'admin', color: '#0d5eaf', is_active: true },
  { id: 'u2', account_id: 'acc', full_name: 'נועם שחר', email: 'noam@example.com', role: 'rep', color: '#0f766e', is_active: true },
  { id: 'u3', account_id: 'acc', full_name: 'מאיה רון', email: 'maya@example.com', role: 'rep', color: '#b45309', is_active: true },
  { id: 'u4', account_id: 'acc', full_name: 'עידו בר', email: 'ido@example.com', role: 'manager', color: '#7c3aed', is_active: true },
]
const mk = <T extends object>(rows: T[]) => rows.map((r) => ({ id: uid(), is_active: true, ...r }))
const statuses = mk([
  { name: 'ליד חדש', color: '#2563eb', sort_order: 10, is_default: true },
  { name: 'לא נוצר קשר', color: '#f59e0b', sort_order: 20, is_default: false },
  { name: 'נוצר קשר', color: '#0ea5e9', sort_order: 30, is_default: false },
  { name: 'תואמה פגישה', color: '#8b5cf6', sort_order: 40, is_default: false },
  { name: 'התקיימה פגישה', color: '#6d28d9', sort_order: 60, is_default: false },
  { name: 'ממתין לדירה', color: '#14b8a6', sort_order: 70, is_default: false },
  { name: 'סגר עסקה', color: '#16a34a', sort_order: 80, is_default: false },
  { name: 'לא רלוונטי', color: '#94a3b8', sort_order: 100, is_default: false },
])
const stages = mk([
  { name: 'ליד חדש', color: '#2563eb', sort_order: 10, kind: 'open' as const },
  { name: 'שיחת היכרות', color: '#0ea5e9', sort_order: 20, kind: 'open' as const },
  { name: 'פגישה', color: '#8b5cf6', sort_order: 30, kind: 'open' as const },
  { name: 'הצעת מחיר', color: '#f59e0b', sort_order: 40, kind: 'open' as const },
  { name: 'עסקה נסגרה', color: '#16a34a', sort_order: 60, kind: 'won' as const },
  { name: 'לא נסגר', color: '#94a3b8', sort_order: 70, kind: 'lost' as const },
])
const media = mk([
  { name: 'facebook', channel: 'ממומן', monthly_cost: null }, { name: 'TABOOLA', channel: 'ממומן', monthly_cost: null },
  { name: 'OUTBRAIN', channel: 'ממומן', monthly_cost: null }, { name: 'Website', channel: 'אורגני', monthly_cost: null },
  { name: 'מלווי משקיעים', channel: 'שותפים', monthly_cost: null },
])
const projects = mk([
  { name: 'Porfira 5', city: 'סלוניקי', status: 'active' }, { name: 'Kristalli 4', city: 'סלוניקי', status: 'active' },
  { name: 'Lagkada 222', city: 'סלוניקי', status: 'active' }, { name: 'NERÓ Halkidiki', city: 'חלקידיקי', status: 'active' },
])
const templates = mk([
  { name: 'נציגנו עסוקים כרגע', body: 'שלום {שם}, נציגינו עסוקים כרגע. נחזור אליך בהקדם.', sort_order: 10 },
  { name: 'נשמח לחזור אליך', body: 'שלום {שם}, נשמח לחזור אליך. מתי נוח לך?', sort_order: 20 },
  { name: 'נסיתי ליצור עמך קשר', body: 'שלום {שם}, ניסיתי ליצור עמך קשר ולא הצלחתי.', sort_order: 30 },
])
const customFields = mk([
  { entity: 'activity' as const, key: 'meeting_place', label: 'היכן התקיימה', field_type: 'select' as const, options: ['במשרד', 'בזום'], is_required: false, sort_order: 10 },
])
const tables: Record<SettingsTable, { id: string }[]> = {
  contact_statuses: statuses, pipeline_stages: stages, media_sources: media, sms_templates: templates,
  custom_field_defs: customFields, projects,
}

const firstNames = ['דנה', 'יוסי', 'מיכל', 'אבי', 'רונית', 'עומר', 'שירה', 'איתן', 'נועה', 'גיל', 'טל', 'אורי', 'הילה', 'רועי', 'ליאת', 'משה', 'יעל', 'אלון', 'קרן', 'דור']
const lastNames = ['כהן', 'לוי', 'מזרחי', 'פרץ', 'ביטון', 'אברהם', 'פרידמן', 'שפירא', 'אזולאי', 'דהן', 'גבאי', 'רוזן', 'חדד', 'סגל', 'נחום']
const cities = ['תל אביב', 'חיפה', 'ירושלים', 'רעננה', 'נתניה', 'באר שבע', 'הרצליה', 'אשדוד', 'מודיעין', 'פתח תקווה']
const contents = ['מתעניין בדירת 2 חדרים להשקעה', 'רוצה לשמוע על תשואות בסלוניקי', 'מחפש נכס עד 150 אלף אירו', 'מעוניין בגולדן ויזה', 'ביקש שיחזרו אליו בערב', 'שאל על מימון', '']
const campaigns = ['thessaloniki-invest-q4', 'halkidiki-villas', 'golden-visa-il', 'webinar-loanwise']

const contacts: Contact[] = []
const leads: Lead[] = []
const activities: Activity[] = []
const persons: ContactPerson[] = []
const audit: (AuditEntry & { contact_id: string })[] = []
let auditId = 1
const log = (contact_id: string, entity: string, action: string, before: AuditEntry['before'] = null, after: AuditEntry['after'] = null, at = new Date()) =>
  audit.push({ id: auditId++, contact_id, entity, action, user_id: 'u1', before, after, created_at: iso(at) })

function addLead(c: Contact, at: Date, extra: Partial<Lead> = {}): Lead {
  const m = pick(media)
  const paid = m.channel === 'ממומן'
  const l: Lead = {
    id: uid(), contact_id: c.id, project_id: rnd() < 0.7 ? pick(projects).id : null, media_id: m.id,
    campaign: paid ? pick(campaigns) : null, utm_source: paid ? m.name.toLowerCase() : null, utm_medium: paid ? 'cpc' : null,
    utm_campaign: paid ? pick(campaigns) : null, device: pick(['mobile', 'mobile', 'desktop']), city: c.city ?? null,
    content: pick(contents), status: 'new', stage_id: stages[0].id, rep_id: c.owner_id, handled_at: null,
    response_seconds: null, is_returning: false, created_at: iso(at), ...extra,
  }
  leads.push(l)
  return l
}

for (let i = 0; i < 180; i++) {
  const age = Math.floor(rnd() * rnd() * 60)
  const created = daysAgo(age, 8 + Math.floor(rnd() * 12), Math.floor(rnd() * 60))
  const owner = pick([users[0], users[1], users[1], users[2], users[2]])
  const fresh = age < 2 && rnd() < 0.6
  const st = fresh ? statuses[0] : pick(statuses.slice(1))
  const fn = pick(firstNames), ln = pick(lastNames)
  const phone = `05${Math.floor(rnd() * 9)}-${String(Math.floor(1000000 + rnd() * 8999999))}`
  const c: Contact = {
    id: uid(), first_name: fn, last_name: ln, full_name: `${fn} ${ln}`, phone, phone_e164: '+972' + phone.replace(/\D/g, '').slice(1),
    email: rnd() < 0.7 ? `user${i}@example.com` : null, city: pick(cities), country: 'ישראל', party_type: 'buyer',
    status_id: st.id, owner_id: owner.id, is_public: false, registered_at: iso(created), not_relevant: st.name === 'לא רלוונטי',
    notes: rnd() < 0.3 ? 'תקציב עד 180 אלף אירו, מעדיף נכס מניב.' : null, objections: rnd() < 0.2 ? 'חושש מניהול מרחוק' : null,
    consent_whatsapp: rnd() < 0.8, consent_sms: rnd() < 0.6, consent_email: rnd() < 0.5, custom: {},
    last_activity_at: null, created_at: iso(created), updated_at: iso(created),
  }
  contacts.push(c)
  log(c.id, 'contacts', 'create', null, null, created)
  const l = addLead(c, created)
  if (rnd() < 0.15) addLead(c, daysAgo(Math.max(0, age - 3), 14), { is_returning: true })
  if (!fresh) {
    const resp = Math.floor(120 + rnd() * rnd() * 36000)
    const first = new Date(created.getTime() + resp * 1000)
    l.status = st.name === 'לא רלוונטי' ? 'not_relevant' : 'handled'
    l.handled_at = iso(first); l.response_seconds = resp
    activities.push(act({ contact_id: c.id, kind: 'call', subject: 'שיחת היכרות', body: 'דיברנו על תקציב ולוחות זמנים.', status: 'done', owner_id: owner.id, start_at: iso(first), created_at: iso(first) }))
    c.last_activity_at = iso(first)
    if (rnd() < 0.5) activities.push(act({ contact_id: c.id, kind: 'note', body: 'ביקש חומרים על הפרויקט במייל.', status: 'done', owner_id: owner.id, created_at: iso(new Date(first.getTime() + 36e5)) }))
  }
}
function act(a: Partial<Activity> & { kind: Activity['kind'] }): Activity {
  return {
    id: uid(), contact_id: null, subject: null, body: null, start_at: null, end_at: null, all_day: false, owner_id: 'u1',
    participants: [], reminder_minutes: null, auto_sms: false, is_private: false, status: 'open', priority: 'normal',
    custom: {}, created_by: 'u1', created_at: iso(new Date()), ...a,
  }
}
// משימות ופגישות סביב היום
for (let d = -6; d <= 9; d++) {
  const n = d === 0 ? 5 : 1 + Math.floor(rnd() * 3)
  for (let k = 0; k < n; k++) {
    const c = pick(contacts)
    const meeting = rnd() < 0.5
    const start = daysAgo(-d, 9 + Math.floor(rnd() * 9), pick([0, 30]))
    if (start.getDay() === 6) continue
    const end = new Date(start.getTime() + (meeting ? 60 : 30) * 6e4)
    activities.push(act({
      contact_id: c.id, kind: meeting ? 'meeting' : 'task', owner_id: d === 0 && k < 4 ? 'u1' : c.owner_id ?? 'u1',
      subject: meeting ? pick(['פגישת היכרות', 'פגישת זום — הצגת פרויקט', 'פגישה במשרד']) : pick(['לחזור ללקוח', 'לשלוח הצעת מחיר', 'לשלוח תוכניות דירה', 'לבדוק מימון']),
      start_at: iso(start), end_at: iso(end), location: meeting ? pick(['משרד', 'זום']) : null, reminder_minutes: 15,
      status: d < 0 && rnd() < 0.7 ? 'done' : 'open', created_at: iso(daysAgo(Math.max(0, -d) + 1)),
    }))
  }
}

const me = (): User => users[0]
const findC = (id: string) => contacts.find((c) => c.id === id)!
const listeners = new Set<Parameters<Api['subscribe']>[0]>()
const emit = (t: 'leads' | 'activities' | 'contacts', e: 'INSERT' | 'UPDATE') => listeners.forEach((l) => l(t, e))
const digits = (s: string) => s.replace(/\D/g, '').replace(/^0+/, '')
const normPhone = (p: string) => { const d = p.replace(/\D/g, ''); return d ? '+972' + d.replace(/^972/, '').replace(/^0/, '') : '' }

function matchContact(c: Contact, s: string) {
  const q = s.trim().toLowerCase()
  if (!q) return true
  const d = digits(q)
  return c.full_name.toLowerCase().includes(q) || (c.email ?? '').includes(q) || (d.length >= 3 && (c.phone_e164 ?? '').includes(d))
}
const toRow = (l: Lead): LeadRow => {
  const c = findC(l.contact_id)
  return { ...l, contact_name: c.full_name, contact_phone: c.phone, contact_email: c.email, contact_status_id: c.status_id, contact_owner_id: c.owner_id, contact_objections: c.objections }
}
function filterLeads(q: LeadQuery, withStatus = true) {
  return leads.filter((l) => {
    if (q.from && l.created_at < q.from) return false
    if (q.to && l.created_at > q.to) return false
    if (q.repIds?.length && !q.repIds.includes(l.rep_id ?? '')) return false
    if (withStatus && q.status && l.status !== q.status) return false
    if (q.mediaId && l.media_id !== q.mediaId) return false
    if (q.search?.trim()) {
      const s = q.search.trim().toLowerCase()
      const mn = (media.find((m) => m.id === l.media_id)?.name ?? '').toLowerCase()
      if (!matchContact(findC(l.contact_id), s) && !(l.content ?? '').includes(s) && !(l.city ?? '').includes(s) && !mn.includes(s) && !(l.campaign ?? '').includes(s)) return false
    }
    return true
  })
}
function touch(contactId: string | null) {
  if (!contactId) return
  findC(contactId).last_activity_at = iso(new Date())
  for (const l of leads) if (l.contact_id === contactId && l.status === 'new') {
    l.status = 'handled'; l.handled_at = iso(new Date())
    l.response_seconds = Math.round((Date.now() - new Date(l.created_at).getTime()) / 1000)
  }
}

const invites: Invite[] = []
let signedIn = true
const authCbs = new Set<() => void>()

export const demoApi: Api = {
  mode: 'demo',
  async getSession(): Promise<Session> { return signedIn ? { state: 'ready', user: me(), account } : { state: 'signed_out' } },
  onAuthChange(cb) { authCbs.add(cb); return () => authCbs.delete(cb) },
  async signIn() { signedIn = true; authCbs.forEach((c) => c()) },
  async signUp() { signedIn = true; authCbs.forEach((c) => c()) },
  async signOut() { signedIn = false; authCbs.forEach((c) => c()) },
  async bootstrap() {},

  lookups: () => wait<Lookups>({ users, statuses, stages, media, projects, templates, customFields }),

  async listLeads(q) {
    const all = filterLeads(q).map(toRow)
    const sort = q.sort ?? { col: 'created_at', dir: 'desc' }
    all.sort((a, b) => {
      const x = (a as unknown as Record<string, unknown>)[sort.col] ?? '', y = (b as unknown as Record<string, unknown>)[sort.col] ?? ''
      return (x < y ? -1 : x > y ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1)
    })
    return wait({ rows: all.slice(q.page * q.pageSize, (q.page + 1) * q.pageSize), total: all.length })
  },
  async leadStats(q) {
    const all = filterLeads(q, false)
    const unhandled = all.filter((l) => l.status === 'new').length
    const secs = all.filter((l) => l.response_seconds != null).map((l) => l.response_seconds!)
    const meetings = activities.filter((a) => a.kind === 'meeting' && (!q.from || (a.start_at ?? '') >= q.from) && (!q.to || (a.start_at ?? '') <= q.to)
      && (!q.repIds?.length || q.repIds.includes(a.owner_id ?? ''))).length
    return wait({ total: all.length, unhandled, handled: all.length - unhandled, meetings, avgResponseMin: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length / 60) : null })
  },
  async updateLeads(ids, patch) {
    for (const l of leads) if (ids.includes(l.id)) {
      Object.assign(l, patch)
      if (patch.status === 'handled') l.handled_at = iso(new Date())
    }
    emit('leads', 'UPDATE')
  },
  async ingestLead(input) {
    const e164 = normPhone(input.phone)
    let c = contacts.find((x) => (e164 && x.phone_e164 === e164) || (input.email && x.email === input.email.toLowerCase()))
    const isNew = !c
    if (!c) {
      const [fn, ...rest] = input.name.trim().split(' ')
      c = await demoApi.createContact({ first_name: fn, last_name: rest.join(' ') || null, phone: input.phone, email: input.email || null, city: input.city || null, owner_id: input.rep_id ?? null })
      c = findC(c.id)
    }
    const m = media.find((x) => x.name === input.media)
    const p = projects.find((x) => x.name === input.project)
    const l = addLead(c, new Date(), { media_id: m?.id ?? null, project_id: p?.id ?? null, content: input.content ?? null, is_returning: !isNew, rep_id: input.rep_id ?? c.owner_id, campaign: null, utm_source: null, utm_medium: null, utm_campaign: null })
    activities.push(act({ contact_id: c.id, kind: 'lead', subject: isNew ? 'ליד חדש' : 'ליד חוזר', body: input.content ?? null, status: 'done', lead_id: l.id }))
    emit('leads', 'INSERT')
    return { contact_id: c.id, lead_id: l.id, new_contact: isNew }
  },

  async listContacts(q) {
    const week = iso(new Date(Date.now() - 7 * 864e5)), stale = iso(new Date(Date.now() - 14 * 864e5))
    const all = contacts.filter((c) =>
      (!q.statusId || c.status_id === q.statusId) && (!q.ownerId || c.owner_id === q.ownerId) && matchContact(c, q.search ?? '')
      && (!q.onlyNew || c.created_at >= week) && (!q.needsCare || (!c.not_relevant && (!c.last_activity_at || c.last_activity_at < stale))))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    return wait({ rows: all.slice(q.page * q.pageSize, (q.page + 1) * q.pageSize), total: all.length })
  },
  async searchContacts(q) { return q.trim().length < 2 ? [] : wait(contacts.filter((c) => matchContact(c, q)).slice(0, 8)) },
  getContact: (id) => wait(findC(id)),
  async findDuplicates(phone, email) {
    const e164 = normPhone(phone), em = email.trim().toLowerCase()
    if (!e164 && !em) return []
    return wait(contacts.filter((c) => (e164 && c.phone_e164 === e164) || (em && c.email === em)).slice(0, 5))
  },
  async createContact(input: ContactInput) {
    const now = iso(new Date())
    const c: Contact = {
      id: uid(), first_name: null, last_name: null, phone: null, email: null, status_id: statuses.find((s) => s.is_default)!.id,
      owner_id: null, is_public: false, registered_at: now, not_relevant: false, consent_whatsapp: false, consent_sms: false,
      consent_email: false, custom: {}, created_at: now, updated_at: now, ...input, full_name: '',
    }
    c.full_name = `${c.first_name ?? ''} ${c.last_name ?? ''}`.trim()
    c.phone_e164 = c.phone ? normPhone(c.phone) : null
    contacts.unshift(c)
    log(c.id, 'contacts', 'create')
    emit('contacts', 'INSERT')
    return wait(c)
  },
  async updateContact(id, patch) {
    const c = findC(id)
    const before: Record<string, unknown> = {}, after: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(patch)) {
      const old = (c as unknown as Record<string, unknown>)[k]
      if (JSON.stringify(old ?? null) !== JSON.stringify(v ?? null)) { before[k] = old ?? null; after[k] = v ?? null }
    }
    Object.assign(c, patch, { updated_at: iso(new Date()), updated_by: 'u1' })
    c.full_name = `${c.first_name ?? ''} ${c.last_name ?? ''}`.trim()
    c.phone_e164 = c.phone ? normPhone(c.phone) : null
    if (Object.keys(after).length) log(id, 'contacts', 'update', before, after)
    emit('contacts', 'UPDATE')
    return wait(c)
  },
  contactLeads: (id) => wait(leads.filter((l) => l.contact_id === id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),
  contactPersons: (id) => wait(persons.filter((p) => p.contact_id === id)),
  async saveContactPerson(p) {
    const ex = persons.find((x) => x.id === p.id)
    if (ex) Object.assign(ex, p); else persons.push({ id: uid(), ...p })
  },
  async deleteContactPerson(id) { const i = persons.findIndex((p) => p.id === id); if (i >= 0) persons.splice(i, 1) },
  contactLog: (id) => wait(audit.filter((a) => a.contact_id === id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),

  async listActivities(q) {
    const rows = activities.filter((a) => {
      if (q.contactId) return a.contact_id === q.contactId
      if (q.ownerIds?.length && !q.ownerIds.includes(a.owner_id ?? '')) return false
      if (q.kinds?.length && !q.kinds.includes(a.kind)) return false
      if (q.status && q.status !== 'all' && a.status !== q.status) return false
      if (q.overdueBefore) return !!a.start_at && a.start_at < q.overdueBefore
      if (!a.start_at) return false
      if (q.from && a.start_at < q.from) return false
      if (q.to && a.start_at > q.to) return false
      return true
    }).map((a) => ({ ...a, contact_name: a.contact_id ? findC(a.contact_id).full_name : null }))
    rows.sort((a, b) => q.contactId ? (a.created_at < b.created_at ? 1 : -1) : ((a.start_at ?? '') < (b.start_at ?? '') ? -1 : 1))
    return wait(rows)
  },
  async createActivity(input: ActivityInput) {
    const a = act({ ...input, created_at: iso(new Date()) })
    activities.push(a)
    if (a.kind !== 'lead') touch(a.contact_id)
    if (a.contact_id) log(a.contact_id, 'activities', 'create')
    emit('activities', 'INSERT')
    return wait(a)
  },
  async updateActivity(id, patch) {
    const a = activities.find((x) => x.id === id)
    if (!a) return
    Object.assign(a, patch)
    if (patch.status === 'done') a.completed_at = iso(new Date())
    emit('activities', 'UPDATE')
  },

  async saveSetting(table, row) {
    const list = tables[table] as Record<string, unknown>[]
    const ex = list.find((x) => x.id === row.id)
    if (ex) Object.assign(ex, row); else list.push({ is_active: true, ...row, id: uid() })
  },
  async deleteSetting(table, id) { const l = tables[table]; const i = l.findIndex((x) => x.id === id); if (i >= 0) l.splice(i, 1) },
  async updateUser(id, patch) { Object.assign(users.find((u) => u.id === id)!, patch) },
  async updateAccount(patch) { Object.assign(account, patch) },

  listInvites: () => wait(invites),
  async createInvite(i) { invites.push({ id: uid(), accepted_at: null, ...i }) },
  async deleteInvite(id) { const i = invites.findIndex((x) => x.id === id); if (i >= 0) invites.splice(i, 1) },

  subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb) },
}

// הדגמת זמן אמת: ליד חדש נכנס כל כדקה, בלי רענון
if (typeof window !== 'undefined') {
  setInterval(() => {
    if (!signedIn || document.hidden) return
    const m = pick(media.filter((x) => x.is_active))
    void demoApi.ingestLead({
      name: `${pick(firstNames)} ${pick(lastNames)}`, phone: `05${Math.floor(Math.random() * 9)}-${Math.floor(1000000 + Math.random() * 8999999)}`,
      media: m?.name, project: pick(projects).name, content: pick(contents), city: pick(cities), rep_id: pick(['u1', 'u2', 'u3']),
    })
  }, 60000)
}

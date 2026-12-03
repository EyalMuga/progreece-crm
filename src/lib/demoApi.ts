// מצב הדגמה: אותו ממשק כמו Supabase, עם נתוני דוגמה בזיכרון. שום דבר לא נשמר.
import type {
  Api, Account, Activity, ActivityInput, AuditEntry, Contact, ContactInput, ContactPerson, Goal, Interface, Invite, Lead, LeadQuery, LeadRow, Lookups, Opportunity, ReportDim, ReportRow, Session, SettingsTable, Summary, Unit, User, Project, Message, WaChat,
  ConvRow, FloorPlan, ShareLink } from './types'

let seed = 42
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]
let idc = 1000
const uid = () => `d-${(idc++).toString(36)}`
const iso = (d: Date) => d.toISOString()
const daysAgo = (n: number, h = 10, m = 0) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, m, 0, 0); return d }
const wait = <T,>(v: T) => new Promise<T>((r) => setTimeout(() => r(structuredClone(v)), 60))

const account: Account = { id: 'acc', name: 'פרו גריס', timezone: 'Asia/Jerusalem', default_country_code: '972', auto_assign: true }
const users: User[] = [
  { id: 'u1', account_id: 'acc', full_name: 'מוגה', email: 'muga@example.com', role: 'admin', color: '#29abe2', is_active: true },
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
  { name: 'פגישה', color: '#8b5cf6', sort_order: 30, kind: 'open' as const },
  { name: 'הצעת מחיר', color: '#f59e0b', sort_order: 40, kind: 'open' as const },
  { name: 'עסקה נסגרה', color: '#16a34a', sort_order: 60, kind: 'won' as const },
  { name: 'לא נסגר', color: '#94a3b8', sort_order: 70, kind: 'lost' as const },
])
const media = mk([
  { name: 'facebook', channel: 'ממומן', monthly_cost: 9000 as number | null }, { name: 'TABOOLA', channel: 'ממומן', monthly_cost: 4500 },
  { name: 'OUTBRAIN', channel: 'ממומן', monthly_cost: 3000 }, { name: 'Website', channel: 'אורגני', monthly_cost: null },
  { name: 'מלווי משקיעים', channel: 'שותפים', monthly_cost: null },
])
const projects: Project[] = mk([
  { name: 'Porfira 5', city: 'סלוניקי', status: 'active' }, { name: 'Kristalli 4', city: 'סלוניקי', status: 'active' },
  { name: 'Lagkada 222', city: 'סלוניקי', status: 'active' }, { name: 'NERÓ Halkidiki', city: 'חלקידיקי', status: 'active' },
] as Project[]).map((p) => ({ lead_mode: 'account', lead_rep_id: null, team_ids: [], separate_leads: false, ...p }))
const templates = mk([
  { name: 'נציגנו עסוקים כרגע', body: 'שלום {שם}, נציגינו עסוקים כרגע. נחזור אליך בהקדם.', sort_order: 10 },
  { name: 'נשמח לחזור אליך', body: 'שלום {שם}, נשמח לחזור אליך. מתי נוח לך?', sort_order: 20 },
  { name: 'נסיתי ליצור עמך קשר', body: 'שלום {שם}, ניסיתי ליצור עמך קשר ולא הצלחתי.', sort_order: 30 },
])
const customFields = mk([
  { entity: 'activity' as 'activity' | 'contact', key: 'meeting_place', label: 'היכן התקיימה', field_type: 'select' as const, options: ['במשרד', 'בזום'], is_required: false, sort_order: 10 },
  { entity: 'contact' as 'activity' | 'contact', key: 'seriousness', label: 'רצינות מתעניין', field_type: 'select' as const, options: ['גבוהה', 'בינונית', 'נמוכה'], is_required: false, sort_order: 10 },
])
const units: Unit[] = []
for (const p of projects) for (const b of ['A', 'B']) for (let f = 1; f <= 4; f++) for (let n = 1; n <= 3; n++) {
  const rooms = pick([1, 2, 2, 3]); const sqm = 28 + rooms * 14 + Math.floor(rnd() * 8)
  units.push({ id: uid(), project_id: p.id, building: b, floor: f, unit_number: `${b}${f}${n}`, unit_type: rooms === 1 ? 'סטודיו' : `${rooms} חדרים`,
    sqm, balcony_sqm: pick([0, 4, 6, 9]), rooms, list_price: Math.round((sqm * (2300 + rnd() * 900)) / 500) * 500, currency: 'EUR', status: 'available', sku: `${p.name.slice(0, 3).toUpperCase()}-${b}${f}${n}`,
    net_sqm: Math.round(sqm * 0.86 * 10) / 10,
    rent: (() => { const night = Math.round(30 + sqm * 0.7); return { mode: 'short' as const, short: { low: { night: night - 10, occ: 75 }, mid: { night, occ: 85 }, high: { night: night + 10, occ: 95 } } } })() })
}
// ב-Porfira 5 הדירות תואמות לשרטוטים שב-public/demo/plans: בכל קומה 2 חדרים, סטודיו ו-3 חדרים; בקומה 4 מרפסות גג
const planBase = `${import.meta.env.BASE_URL}demo/plans/`
for (const u of units.filter((x) => x.project_id === projects[0].id)) {
  const n = Number(u.unit_number.slice(-1)), top = u.floor === 4, mir = u.building === 'B'
  const t = ([[70, 2, '2 חדרים', 9.6, 16.3], [50, 1, 'סטודיו', 8.8, 15], [80, 3, '3 חדרים', 12, 20.4]] as const)[n - 1]
  u.sqm = t[0]; u.rooms = t[1]; u.unit_type = t[2]; u.balcony_sqm = top ? t[4] : t[3]; u.net_sqm = Math.round(t[0] * 0.86 * 10) / 10
  u.list_price = Math.round((t[0] * 2350 + (u.floor ?? 1) * 3500 + (top ? 18000 : 0) + (mir ? -2000 : 0)) / 500) * 500
  u.plan_url = `${planBase}porfira5-${u.building}-apt${n}.svg`
  const night = [72, 58, 88][n - 1] + (top ? 12 : 0)
  u.rent = { mode: 'short', short: { low: { night: night - 12, occ: 72 }, mid: { night, occ: 82 }, high: { night: night + 12, occ: 90 } } }
}
const opportunities: Opportunity[] = []
const shareLinks: ShareLink[] = []
// ארבעה שרטוטים: קומה טיפוסית (1-3) וקומת גג (4) לכל בניין; B הוא תמונת מראה של A. הנקודות במרכז הסלון של כל דירה
const floorPlans: FloorPlan[] = (['A', 'B'] as const).flatMap((b) => ([[false, [1, 2, 3]], [true, [4]]] as const).map(([top, floors]) => {
  const p = projects[0]
  const pts: [number, number][] = [[405, 600], [620, 600], [1185, 625]]
  return {
    id: uid(), project_id: p.id, building: b, name: top ? 'קומה 4 (גג)' : 'קומה טיפוסית', image_url: `${planBase}porfira5-${b}-${top ? 'top' : 'typical'}.svg`, floors: [...floors],
    areas: pts.map(([x, y], i) => ({ id: uid(), points: [[(b === 'B' ? 1400 - x : x) / 1400, y / 1000]] as [number, number][],
      units: Object.fromEntries(floors.map((f) => [String(f), units.find((u) => u.project_id === p.id && u.unit_number === `${b}${f}${i + 1}`)?.id ?? ''])) })),
  }
}))
const interfaces: Interface[] = [
  { id: uid(), name: 'טופס אתר פרו גריס', kind: 'form', default_media_id: media[3].id, default_rep_id: null, project_id: null, landing_url: 'https://example.com/contact', is_active: true, last_lead_at: iso(daysAgo(0, 9)) },
  { id: uid(), name: 'Facebook Lead Ads', kind: 'webhook', default_media_id: media[0].id, default_rep_id: 'u2', project_id: null, landing_url: null, is_active: true, last_lead_at: iso(daysAgo(0, 11)) },
  { id: uid(), name: '25/7', kind: 'api', default_media_id: null, default_rep_id: null, project_id: null, landing_url: null, is_active: true, last_lead_at: iso(daysAgo(1, 16)) },
]
const month0 = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`
const goals: Goal[] = [
  { id: uid(), user_id: null, month: month0, metric: 'leads', target: 160 }, { id: uid(), user_id: null, month: month0, metric: 'meetings', target: 40 },
  { id: uid(), user_id: null, month: month0, metric: 'won', target: 6 },
]
const tables: Record<SettingsTable, { id: string }[]> = {
  contact_statuses: statuses, pipeline_stages: stages, media_sources: media, sms_templates: templates,
  custom_field_defs: customFields, projects, units, interfaces, goals, opportunities, saved_views: [], lead_routing_rules: [], floor_plans: floorPlans,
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

// מודעות לדוגמה למצב הדגמה (בלי תמונות אמיתיות)
const demoAds = [
  { id: '120210000000001', campaign: 'סלוניקי | לידים | נובמבר', adset: 'משקיעים 35-60 | ישראל', name: 'דירה מניבה בסלוניקי – וידאו', form: 'טופס השקעה בסלוניקי', video: true,
    title: 'דירה מניבה בסלוניקי מ-120 אלף €', body: 'תשואה שנתית צפויה של 6–7%, ניהול מלא עד מפתח. השאירו פרטים ונחזור אליכם עם הדירות הזמינות.' },
  { id: '120210000000002', campaign: 'Porfira 5 | השקה', adset: 'Lookalike 3% | רוכשים', name: 'Porfira 5 – קרוסלה', form: 'Porfira 5 – הרשמה מוקדמת', video: false,
    title: 'Porfira 5: 12 דירות חדשות בקלמריה', body: 'מחירי השקה למשקיעים ישראלים, ליווי משפטי ומימון. הרשמה מוקדמת לפני הפתיחה לציבור.' },
  { id: '120210000000003', campaign: 'גולדן ויזה | לידים', adset: 'Broad | 30-65', name: 'גולדן ויזה – תמונה', form: 'גולדן ויזה ביוון', video: false,
    title: 'אזרחות אירופית דרך נדל"ן ביוון', body: 'כל התנאים של תוכנית הגולדן ויזה במקום אחד. השאירו פרטים לשיחת התאמה.' },
]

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
  if (/face|insta/i.test(m.name) && !extra.custom) {
    const ad = pick(demoAds)
    Object.assign(l, {
      campaign: ad.campaign, ad_group: ad.adset, ad: ad.name, campaign_id: '1202' + Math.floor(rnd() * 1e9), adgroup_id: '1203' + Math.floor(rnd() * 1e9), ad_id: ad.id,
      utm_source: rnd() < 0.3 ? 'instagram' : 'facebook',
      custom: {
        form_name: ad.form, platform: rnd() < 0.3 ? 'ig' : 'fb',
        answers: [
          { q: 'מה התקציב שלך להשקעה?', a: pick(['עד 150 אלף €', '150–250 אלף €', '250–400 אלף €', 'מעל 400 אלף €']) },
          { q: 'מתי מתכננים לרכוש?', a: pick(['בחודשים הקרובים', 'תוך חצי שנה', 'תוך שנה', 'רק בודק']) },
          { q: 'האם יש לך הון עצמי זמין?', a: pick(['כן', 'כן, חלקי', 'לא']) },
          { q: 'איזה אזור מעניין אותך?', a: pick(['סלוניקי', 'אתונה', 'חלקידיקי', 'פתוח להצעות']) },
        ],
        ad: { name: ad.name, title: ad.title, body: ad.body, preview_url: null, is_video: ad.video },
      },
    })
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
    phone_work: rnd() < 0.25 ? `0${pick(['3', '9', '8', '4'])}-${String(Math.floor(5000000 + rnd() * 4999999))}` : null,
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
    const meeting = d === 0 && k < 2 ? true : rnd() < 0.5
    const start = daysAgo(-d, 9 + Math.floor(rnd() * 9), pick([0, 30]))
    if (start.getDay() === 6) continue
    const end = new Date(start.getTime() + (meeting ? 60 : 30) * 6e4)
    activities.push(act({
      contact_id: c.id, kind: meeting ? 'meeting' : 'task', owner_id: d === 0 && k < 4 ? 'u1' : c.owner_id ?? 'u1',
      subject: meeting ? pick(['פגישת היכרות', 'פגישת זום — הצגת פרויקט', 'פגישה במשרד']) : pick(['לחזור ללקוח', 'לשלוח הצעת מחיר', 'לשלוח תוכניות דירה', 'לבדוק מימון']),
      start_at: iso(start), end_at: iso(end), location: meeting ? pick(['משרד', 'זום']) : null, reminder_minutes: 15,
      status: d < 0 && rnd() < 0.7 ? 'done' : 'open', created_at: iso(new Date(Math.max(daysAgo(Math.max(0, -d) + 1).getTime(), new Date(c.created_at).getTime() + 36e5))),
    }))
  }
}

// הזדמנויות מכירה לדוגמה
{
  const free = [...units]
  const cands = contacts.filter((c) => !c.not_relevant && c.last_activity_at).slice(0, 34)
  cands.forEach((c, i) => {
    const u = free.splice(Math.floor(rnd() * free.length), 1)[0]
    const status: Opportunity['status'] = i < 6 ? 'won' : i < 10 ? 'lost' : 'open'
    const openStages = stages.filter((x) => x.kind === 'open')
    const stage = status === 'won' ? stages.find((x) => x.kind === 'won')! : status === 'lost' ? stages.find((x) => x.kind === 'lost')! : openStages[i % openStages.length]
    const created = daysAgo(2 + Math.floor(rnd() * 40))
    u.status = status === 'won' ? 'sold' : status === 'open' ? 'reserved' : 'available'
    opportunities.push({
      id: uid(), contact_id: c.id, project_id: u.project_id, unit_id: u.id, stage_id: stage.id, owner_id: c.owner_id, price: u.list_price,
      discount: pick([0, 0, 2000, 5000]), currency: 'EUR', status, expected_close: iso(daysAgo(-Math.floor(rnd() * 45))).slice(0, 10),
      closed_at: status === 'open' ? null : iso(daysAgo(Math.floor(rnd() * 20))), lost_reason: status === 'lost' ? pick(['מחיר', 'בחר מתחרה', 'דחה החלטה']) : null,
      created_at: iso(created), updated_at: iso(i % 5 === 0 ? daysAgo(20) : daysAgo(Math.floor(rnd() * 6))),
    })
  })
}
// תרחיש מכירה מלא ב-Porfira 5, כדי לראות את כל המסלול בלי לבנות אותו ביד:
// דנה כהן: פגישה אתמול, הצעת מחיר שנשלחה כקישור אישי (שתי דירות, מחיר שסוכם), צפתה בה פעמיים ושריינה את A13 לשבוע.
// לקוח נוסף עם שריון שפג (B22), ודירה שנמכרה (A41). ועוד קישור כללי לפרויקט שנפתח 14 פעמים.
{
  const p5 = projects[0]
  const U = (n: string) => units.find((u) => u.project_id === p5.id && u.unit_number === n)!
  const mine = ['A12', 'A13', 'B22', 'A41'].map(U)
  for (let i = opportunities.length - 1; i >= 0; i--) if (mine.some((u) => u.id === opportunities[i].unit_id)) opportunities.splice(i, 1)
  for (const u of mine) u.status = 'available'
  const dana = contacts.find((c) => c.full_name === 'דנה כהן') ?? contacts[0]
  Object.assign(dana, { not_relevant: false, status_id: (statuses.find((x) => x.name.includes('טיפול')) ?? statuses[1]).id, owner_id: 'u1',
    notes: 'משקיעה. תקציב עד 220 אלף אירו, מחפשת דירה מניבה בהשכרה קצרה בסלוניקי.', objections: 'חוששת מניהול מרחוק' })
  const quoteStage = stages.find((x) => x.name === 'הצעת מחיר') ?? stages[0]
  const at = (d: number, h: number, m = 0) => iso(daysAgo(d, h, m))
  const until = iso(daysAgo(-5)).slice(0, 10)
  const a12 = U('A12'), a13 = U('A13'), agreed = Math.round(((a12.list_price ?? 0) * 0.96) / 500) * 500
  const eurS = (n: number) => `€${Math.round(n).toLocaleString('en-US')}`
  activities.push(
    act({ contact_id: dana.id, kind: 'meeting', subject: 'פגישה במשרד: הצגת Porfira 5', body: 'הצגנו במצב פגישה. התעניינה ב-A12 וב-A13, ביקשה הנחה על A12.', status: 'done', owner_id: 'u1', start_at: at(1, 11), end_at: at(1, 12), created_at: at(4, 9) }),
    act({ contact_id: dana.id, kind: 'note', subject: 'הצעת מחיר: Porfira 5', body: `דירה A12: ${eurS(agreed)} · תשואה נטו 10.4%\nדירה A13: ${eurS(a13.list_price ?? 0)} · תשואה נטו 10.1%`, status: 'done', owner_id: 'u1', created_at: at(1, 12, 10) }),
    act({ contact_id: dana.id, kind: 'note', subject: 'צפה בדף הזמינות', body: `פתח את דף הזמינות של ${p5.name}`, status: 'done', owner_id: 'u1', start_at: at(1, 21, 40), created_at: at(1, 21, 40), custom: { auto: 'true', share_link: 'demo-client' } }),
    act({ contact_id: dana.id, kind: 'note', subject: 'צפה בדף הזמינות', body: `פתח את דף הזמינות של ${p5.name}`, status: 'done', owner_id: 'u1', start_at: at(0, 8, 55), created_at: at(0, 8, 55), custom: { auto: 'true', share_link: 'demo-client' } }),
    act({ contact_id: dana.id, kind: 'whatsapp', subject: 'בקשת שריון מדף הזמינות', body: 'היי, אני רוצה לשריין את דירה A13 ב-Porfira 5', status: 'done', owner_id: 'u1', start_at: at(0, 9, 5), created_at: at(0, 9, 5) }),
    act({ contact_id: dana.id, kind: 'note', subject: 'שריון דירה', body: `שוריינה דירה A13 בפרויקט ${p5.name}, ${eurS(a13.list_price ?? 0)}, עד ${new Date(until).toLocaleDateString('he-IL')}`, status: 'done', owner_id: 'u1', unit_id: a13.id, created_at: at(0, 9, 20) }),
    act({ contact_id: dana.id, kind: 'task', subject: 'השריון על דירה A13 מסתיים היום: להתקדם לחוזה או לשחרר', status: 'open', owner_id: 'u1', unit_id: a13.id, start_at: iso(daysAgo(-5, 10)), end_at: iso(daysAgo(-5, 10, 30)), created_at: at(0, 9, 20) }),
  )
  dana.last_activity_at = at(0, 9, 20)
  opportunities.push({ id: uid(), contact_id: dana.id, project_id: p5.id, unit_id: a13.id, stage_id: quoteStage.id, owner_id: 'u1', price: a13.list_price, discount: 0, currency: 'EUR', status: 'open',
    expected_close: until, closed_at: null, lost_reason: null, created_at: at(1, 12, 10), updated_at: at(0, 9, 20), custom: { notes: 'הצעת מחיר מהמלאי\nשוריין בפגישה' } })
  a13.status = 'reserved'
  shareLinks.push({ id: uid(), project_id: p5.id, contact_id: dana.id, token: 'demo-client', show_prices: true, views: 2, last_viewed_at: at(0, 8, 55), created_at: at(1, 12, 10),
    unit_ids: [a12.id, a13.id], overrides: { [a12.id]: { list_price: agreed } }, calc: null })
  shareLinks.push({ id: uid(), project_id: p5.id, contact_id: null, token: 'demo', show_prices: true, views: 14, last_viewed_at: at(0, 7, 30), created_at: at(9, 10), unit_ids: [], overrides: {}, calc: null })
  // שריון שפג אצל לקוח אחר, ועסקה שנסגרה
  const others = contacts.filter((c) => c.id !== dana.id && !c.not_relevant).slice(3, 5)
  const b22 = U('B22'), a41 = U('A41')
  opportunities.push({ id: uid(), contact_id: others[0].id, project_id: p5.id, unit_id: b22.id, stage_id: quoteStage.id, owner_id: others[0].owner_id, price: b22.list_price, discount: 0, currency: 'EUR', status: 'open',
    expected_close: iso(daysAgo(2)).slice(0, 10), closed_at: null, lost_reason: null, created_at: at(10, 12), updated_at: at(9, 12), custom: { notes: 'שוריין בפגישה' } })
  b22.status = 'reserved'
  activities.push(act({ contact_id: others[0].id, kind: 'task', subject: 'השריון על דירה B22 מסתיים היום: להתקדם לחוזה או לשחרר', status: 'open', owner_id: others[0].owner_id ?? 'u1', unit_id: b22.id, start_at: iso(daysAgo(2, 10)), end_at: iso(daysAgo(2, 10, 30)), created_at: at(9, 12) }))
  const won = stages.find((x) => x.kind === 'won')!
  opportunities.push({ id: uid(), contact_id: others[1].id, project_id: p5.id, unit_id: a41.id, stage_id: won.id, owner_id: others[1].owner_id, price: a41.list_price, discount: 3000, currency: 'EUR', status: 'won',
    expected_close: null, closed_at: at(6, 15), lost_reason: null, created_at: at(20, 12), updated_at: at(6, 15) })
  a41.status = 'sold'
}
const oppView = (o: Opportunity): Opportunity => {
  const c = contacts.find((x) => x.id === o.contact_id); const u = units.find((x) => x.id === o.unit_id)
  return { ...o, contact_name: c?.full_name ?? '', contact_phone: c?.phone, project_name: projects.find((p) => p.id === o.project_id)?.name ?? null, unit_number: u?.unit_number ?? null }
}
const net = (o: Opportunity) => (o.price ?? 0) - (o.discount ?? 0)
function syncUnit(o: Opportunity, prevUnit?: string | null) {
  const u = units.find((x) => x.id === o.unit_id)
  if (u) u.status = o.status === 'won' ? 'sold' : o.status === 'open' ? 'reserved' : 'available'
  if (prevUnit && prevUnit !== o.unit_id) { const p = units.find((x) => x.id === prevUnit); if (p) p.status = 'available' }
}

const me = (): User => users[0]
const findC = (id: string) => contacts.find((c) => c.id === id)!
const listeners = new Set<Parameters<Api['subscribe']>[0]>()
const emit = (t: 'leads' | 'activities' | 'contacts' | 'messages', e: 'INSERT' | 'UPDATE') => listeners.forEach((l) => l(t, e))

/* ── וואטסאפ בהדגמה: שיחות לדוגמה, חיבור מדומה, ומענה אוטומטי של "הלקוח" ── */
const waMsgs: Message[] = []
const wa = { configured: false, state: 'notAuthorized' as string, phone: null as string | null, new_chat_as_lead: true }
// מספר אישי של המשתמש בהדגמה
let waMine: { state: string; phone: string | null } | null = null
const waNumbers = () => [
  ...(wa.configured ? [{ id: 'demo-co', user_id: null, label: null, phone: wa.phone, state: wa.state, new_chat_as_lead: wa.new_chat_as_lead }] : []),
  ...(waMine ? [{ id: 'demo-me', user_id: me().id, label: me().full_name, phone: waMine.phone, state: waMine.state, new_chat_as_lead: true }] : []),
]
const chatOf = (e164: string) => e164.replace(/\D/g, '') + '@c.us'
const addMsg = (m: Partial<Message> & Pick<Message, 'direction' | 'body' | 'chat_id'>, at = new Date()) => {
  const x: Message = { id: uid(), contact_id: null, channel: 'whatsapp', sender_kind: m.direction === 'in' ? 'contact' : 'user', created_at: iso(at), read_at: m.direction === 'in' ? null : iso(at), delivery_status: m.direction === 'out' ? 'read' : null, ...m }
  waMsgs.push(x); return x
}
{
  const scripts = [
    ['היי, ראיתי את המודעה על סלוניקי. אפשר פרטים?', 'היי! בשמחה. מה התקציב שאתה חושב עליו?', 'בערך 200 אלף יורו', 'מעולה, יש לנו כמה דירות מניבות בטווח הזה. מתי נוח לך לשיחה קצרה?', 'מחר אחרי 17:00'],
    ['שלום, מעוניינת בגולדן ויזה', 'שלום! נשמח לעזור. את מתכוונת לרכישה לבד או עם משפחה?', 'עם בעלי ושני ילדים'],
    ['כמה עולה דירה בחלקידיקי?', 'יש לנו וילות ודירות נופש מ-180 אלף €. רוצה שאשלח מצגת?', 'כן בבקשה'],
    ['מתי אפשר להגיע למשרד ברמת גן?'],
  ]
  const withPhone = contacts.filter((c) => c.phone_e164).slice(0, 8)
  withPhone.forEach((c, i) => {
    const sc = scripts[i % scripts.length]
    const start = Date.now() - (i * 5 + 1) * 3.6e6
    sc.forEach((t, k) => addMsg({ contact_id: c.id, chat_id: chatOf(c.phone_e164!), phone_e164: c.phone_e164, direction: k % 2 === 0 ? 'in' : 'out', body: t, sender_id: k % 2 ? c.owner_id : null }, new Date(start + k * 4 * 6e4)))
    if (i > 2) waMsgs.filter((m) => m.contact_id === c.id).forEach((m) => { m.read_at = m.read_at ?? iso(new Date()) })
  })
  addMsg({ chat_id: '972548881234@c.us', phone_e164: '+972548881234', direction: 'in', body: 'ערב טוב, קיבלתי את המספר מחבר. אתם עושים גם השקעות באתונה?', sender_name: 'רון' }, new Date(Date.now() - 50 * 6e4))
}
const digits = (s: string) => s.replace(/\D/g, '').replace(/^0+/, '')
const normPhone = (p: string) => { const d = p.replace(/\D/g, ''); return d ? '+972' + d.replace(/^972/, '').replace(/^0/, '') : '' }

function matchContact(c: Contact, s: string) {
  const q = s.trim().toLowerCase()
  if (!q) return true
  const d = digits(q)
  const hay = `${c.full_name} ${c.email ?? ''} ${c.company ?? ''}`.toLowerCase()
  return q.split(/\s+/).every((t) => hay.includes(t)) || (d.length >= 3 && (c.phone_e164 ?? '').includes(d))
}
const toRow = (l: Lead): LeadRow => {
  const c = findC(l.contact_id)
  return { ...l, contact_name: c.full_name, contact_phone: c.phone, contact_email: c.email, contact_status_id: c.status_id, contact_owner_id: c.owner_id, contact_objections: c.objections, contact_phone_work: c.phone_work }
}
function filterLeads(q: LeadQuery, withStatus = true) {
  return leads.filter((l) => {
    if (q.from && l.created_at < q.from) return false
    if (q.to && l.created_at > q.to) return false
    if (q.repIds?.length && !q.repIds.includes(l.rep_id ?? '')) return false
    if (withStatus && q.status && l.status !== q.status) return false
    if (q.mediaId && l.media_id !== q.mediaId) return false
    if (q.projectId && l.project_id !== q.projectId) return false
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

type DemoDoc = import('./types').ContactDoc & { deleted_at?: string }
const demoDocs: DemoDoc[] = []
let demoKinds: ('meeting' | 'task')[] = ['meeting', 'task']
export const demoApi: Api = {
  mode: 'demo',
  setWorkspace() { /* בהדגמה אין סביבות עבודה */ },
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
  async updateLead(id, patch) { await demoApi.updateLeads([id], patch) },
  async ingestLead(input) {
    const e164 = normPhone(input.phone)
    let c = contacts.find((x) => (e164 && x.phone_e164 === e164) || (input.email && x.email === input.email.toLowerCase()))
    const isNew = !c
    if (c?.is_blocked) return { contact_id: c.id, lead_id: '', new_contact: false }
    const itf = interfaces.find((x) => x.id === input.interface_id)
    // שיוך איש מכירות: מהפנייה ← ברירת המחדל של הממשק ← איש המכירות של המתעניין ← סבב
    // פרויקט עם קליטה משלו: נציג קבוע, סבב בצוות הפרויקט, או מאגר לא משויך
    const proj = projects.find((x) => x.name === input.project) ?? projects.find((x) => x.id === itf?.project_id)
    let rep: string | null = input.rep_id ?? itf?.default_rep_id ?? null
    let projRule = false
    if (!rep && proj && proj.lead_mode && proj.lead_mode !== 'account') {
      if (proj.lead_mode === 'fixed') rep = users.find((u) => u.id === proj.lead_rep_id && u.is_active)?.id ?? null
      if (proj.lead_mode === 'rotation') {
        const lastP = (u: User) => leads.filter((l) => l.rep_id === u.id && l.project_id === proj.id).reduce((m, l) => (l.created_at > m ? l.created_at : m), '')
        rep = users.filter((u) => u.is_active && (proj.team_ids ?? []).includes(u.id)).sort((a, b) => (lastP(a) < lastP(b) ? -1 : 1))[0]?.id ?? null
      }
      projRule = !!rep || proj.lead_mode === 'pool'
    }
    if (!rep && !projRule) rep = c?.owner_id ?? null
    if (!rep && !projRule) {
      // כלל חלוקה לפי פרויקט / מקור: הספציפי ביותר קובע
      const pm = media.find((x) => x.name === input.media)?.id ?? itf?.default_media_id, pp = projects.find((x) => x.name === input.project)?.id ?? itf?.project_id
      const rules = (tables.lead_routing_rules as unknown as { project_id: string | null; media_id: string | null; rep_id: string; sort_order: number; is_active: boolean }[])
        .filter((r) => r.is_active !== false && (!r.project_id || r.project_id === pp) && (!r.media_id || r.media_id === pm))
        .sort((a, b) => (Number(!!b.project_id) + Number(!!b.media_id)) - (Number(!!a.project_id) + Number(!!a.media_id)) || a.sort_order - b.sort_order)
      rep = rules[0]?.rep_id ?? null
    }
    if (!rep && !projRule && account.auto_assign !== false) {
      const last = (u: User) => leads.filter((l) => l.rep_id === u.id).reduce((m, l) => (l.created_at > m ? l.created_at : m), '')
      rep = users.filter((u) => u.is_active && u.role === 'rep').sort((a, b) => (last(a) < last(b) ? -1 : 1))[0]?.id ?? null
    }
    if (!c) {
      const [fn, ...rest] = input.name.trim().split(' ')
      c = await demoApi.createContact({ first_name: fn, last_name: rest.join(' ') || null, phone: input.phone, email: input.email || null, city: input.city || null, owner_id: rep })
      c = findC(c.id)
    } else if (!c.owner_id && rep) c.owner_id = rep
    const m = media.find((x) => x.name === input.media) ?? media.find((x) => x.id === itf?.default_media_id)
    const p = projects.find((x) => x.name === input.project) ?? projects.find((x) => x.id === itf?.project_id)
    const l = addLead(c, new Date(), { media_id: m?.id ?? null, project_id: p?.id ?? null, content: input.content ?? null, is_returning: !isNew, rep_id: rep, campaign: input.campaign ?? null, utm_source: null, utm_medium: null, utm_campaign: null })
    if (itf) itf.last_lead_at = iso(new Date())
    activities.push(act({ contact_id: c.id, kind: 'lead', subject: isNew ? 'ליד חדש' : 'ליד חוזר', body: input.content ?? null, status: 'done', lead_id: l.id, owner_id: rep }))
    if (rep) activities.push(act({ contact_id: c.id, kind: 'task', subject: 'ליד חדש: ליצור קשר', body: input.content ?? null, lead_id: l.id, owner_id: rep, priority: 'high', start_at: iso(new Date()), end_at: iso(new Date(Date.now() + 30 * 6e4)), custom: { auto: true } }))
    emit('leads', 'INSERT'); emit('activities', 'INSERT')
    return { contact_id: c.id, lead_id: l.id, new_contact: isNew, rep_id: rep }
  },

  async listContacts(q) {
    const week = iso(new Date(Date.now() - 7 * 864e5)), stale = iso(new Date(Date.now() - 14 * 864e5))
    const all = contacts.filter((c) =>
      (!q.statusId || c.status_id === q.statusId) && (!q.ownerId || c.owner_id === q.ownerId) && matchContact(c, q.search ?? '')
      && (!q.activeOnly || !c.not_relevant) && (!q.onlyNew || c.created_at >= week) && (!q.needsCare || (!c.not_relevant && (!c.last_activity_at || c.last_activity_at < stale))))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    return wait({ rows: all.slice(q.page * q.pageSize, (q.page + 1) * q.pageSize), total: all.length })
  },
  async searchContacts(q) {
    if (q.trim().length < 2) return []
    const hit = contacts.filter((c) => matchContact(c, q))
    if (hit.length) return wait(hit.slice(0, 8))
    // בלי התאמה מלאה: שמות שמתחילים כמו אחת המילים
    const ts = q.toLowerCase().split(/\s+/).filter((t) => t.length >= 2)
    return wait(contacts.filter((c) => ts.some((t) => c.full_name.toLowerCase().split(/\s+/).some((w) => w.startsWith(t.slice(0, 3))))).slice(0, 5))
  },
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
    { const cur = contacts.find((x) => x.id === id); if (cur && patch.owner_id && patch.owner_id !== cur.owner_id) for (const a of activities) if (a.contact_id === id && a.status === 'open' && (a.kind === 'task' || a.kind === 'meeting') && a.owner_id === cur.owner_id) a.owner_id = patch.owner_id }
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
  async setLeadNotRelevant(id, reason) {
    const l = leads.find((x) => x.id === id); if (!l) throw new Error('lead not found')
    l.status = 'not_relevant'; l.custom = { ...(l.custom ?? {}), not_relevant_reason: reason || undefined }
    const c = contacts.find((x) => x.id === l.contact_id)
    if (c && reason && !(c.objections ?? '').includes(reason)) c.objections = c.objections ? `${c.objections} · ${reason}` : reason
    await wait(null)
  },
  latestLeads: (ids) => {
    const out: Record<string, Pick<Lead, 'id' | 'status' | 'custom' | 'media_id' | 'project_id' | 'is_returning' | 'created_at'>> = {}
    for (const l of [...leads].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))) if (ids.includes(l.contact_id) && !out[l.contact_id]) out[l.contact_id] = { id: l.id, status: l.status, custom: l.custom, media_id: l.media_id, project_id: l.project_id, is_returning: l.is_returning, created_at: l.created_at }
    return wait(out)
  },
  contactLeads: (id) => wait(leads.filter((l) => l.contact_id === id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),
  contactPersons: (id) => wait(persons.filter((p) => p.contact_id === id)),
  async saveContactPerson(p) {
    const ex = persons.find((x) => x.id === p.id)
    if (ex) Object.assign(ex, p); else persons.push({ id: uid(), ...p })
  },
  async deleteContactPerson(id) { const i = persons.findIndex((p) => p.id === id); if (i >= 0) persons.splice(i, 1) },
  contactLog: (id) => wait(audit.filter((a) => a.contact_id === id).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))),

  async segment(f) {
    const rows = contacts.map((c) => {
      const ls = leads.filter((l) => l.contact_id === c.id); const ms = activities.filter((a) => a.contact_id === c.id && a.kind === 'meeting' && a.status !== 'cancelled')
      const os = opportunities.filter((o) => o.contact_id === c.id); const won = os.filter((o) => o.status === 'won')
      const d = (xs: string[]) => (xs.length ? xs.sort()[xs.length - 1] : null)
      return { id: c.id, full_name: c.full_name, phone: c.phone, phone_work: c.phone_work ?? null, email: c.email, city: c.city ?? null, status_name: statuses.find((s) => s.id === c.status_id)?.name ?? null,
        owner_name: users.find((u) => u.id === c.owner_id)?.full_name ?? null, sources: [...new Set(ls.map((l) => media.find((m) => m.id === l.media_id)?.name).filter(Boolean))].join(', '),
        leads_count: ls.length, meetings_count: ms.length, meetings_done: ms.filter((a) => a.status === 'done').length, purchases: won.length, purchases_sum: won.reduce((t, o) => t + (o.price ?? 0), 0), open_opps: os.filter((o) => o.status === 'open').length,
        first_lead_at: ls.length ? [...ls.map((l) => l.created_at)].sort()[0] : null, last_lead_at: d(ls.map((l) => l.created_at)), last_meeting_at: d(ms.map((a) => a.start_at ?? '')), last_activity_at: c.last_activity_at ?? null,
        not_relevant: c.not_relevant, objections: c.objections ?? null, notes: c.notes ?? null, _c: c, _ls: ls }
    }).filter((r) => {
      const m = f.meetings_done_only ? r.meetings_done : r.meetings_count; const tri = (v: string | undefined, b: boolean) => !v || v === 'any' || (v === 'yes') === b
      return r.leads_count >= (f.min_leads ?? 0) && (f.max_leads == null || r.leads_count <= f.max_leads) && m >= (f.min_meetings ?? 0) && (f.max_meetings == null || m <= f.max_meetings)
        && tri(f.purchased, r.purchases > 0) && tri(f.open_opp, r.open_opps > 0) && tri(f.relevant, !r.not_relevant)
        && (!f.status_ids?.length || f.status_ids.includes(r._c.status_id ?? '')) && (!f.owner_ids?.length || f.owner_ids.includes(r._c.owner_id ?? ''))
        && (!f.media_ids?.length || r._ls.some((l) => f.media_ids!.includes(l.media_id ?? ''))) && (!f.project_id || r._ls.some((l) => l.project_id === f.project_id))
        && (!f.lead_from || (r.last_lead_at ?? '') >= f.lead_from) && (!f.lead_to || (!!r.last_lead_at && r.last_lead_at <= f.lead_to))
        && (!f.idle_days || new Date(r.last_activity_at ?? r._c.created_at).getTime() < Date.now() - f.idle_days * 864e5)
    }).map(({ _c, _ls, ...r }) => { void _c; void _ls; return r })
    return wait(rows)
  },
  async listActivities(q) {
    const rows = activities.filter((a) => {
      if (q.contactId) return a.contact_id === q.contactId
      if (q.ownerIds?.length && !q.ownerIds.includes(a.owner_id ?? '') && !a.participants.some((x) => q.ownerIds!.includes(x))) return false
      if (q.kinds?.length && !q.kinds.includes(a.kind)) return false
      if (q.status && q.status !== 'all' && a.status !== q.status) return false
      if (q.overdueBefore) return !!a.start_at && a.start_at < q.overdueBefore
      if (!a.start_at) return false
      if (q.from && a.start_at < q.from) return false
      if (q.to && a.start_at > q.to) return false
      return true
    }).map((a) => ({ ...a, contact_name: a.contact_id ? findC(a.contact_id).full_name : null, contact_phone: a.contact_id ? findC(a.contact_id).phone : null, contact_status_id: a.contact_id ? findC(a.contact_id).status_id : null }))
    rows.sort((a, b) => q.contactId ? (a.created_at < b.created_at ? 1 : -1) : ((a.start_at ?? '') < (b.start_at ?? '') ? -1 : 1))
    return wait(rows)
  },
  async createActivity(input: ActivityInput) {
    const a = act({ ...input, created_at: iso(new Date()) })
    activities.push(a)
    if (a.kind !== 'lead' && !a.custom?.auto) touch(a.contact_id)
    if (a.contact_id) log(a.contact_id, 'activities', 'create')
    emit('activities', 'INSERT')
    return wait(a)
  },
  async contactScores(ids) {
    return ids.map((id) => {
      const ls = leads.filter((l) => l.contact_id === id); const fresh = ls.some((l) => l.status === 'new')
      const meet = activities.some((a) => a.contact_id === id && a.kind === 'meeting' && a.status === 'done')
      const next = activities.some((a) => a.contact_id === id && a.status === 'open' && (a.kind === 'task' || a.kind === 'meeting'))
      const reasons = [{ t: 'ליד טרי', p: fresh ? 25 : 7 }, ...(ls.length > 1 ? [{ t: 'השאיר פרטים כמה פעמים', p: 8 }] : []), ...(meet ? [{ t: 'היה בפגישה', p: 15 }] : [])]
      const score = Math.min(100, 20 + reasons.reduce((t, r) => t + r.p, 0))
      return { contact_id: id, score, tier: score >= 65 ? 'hot' as const : score >= 40 ? 'warm' as const : 'cold' as const, reasons,
        action_code: fresh ? 'call_now' : next ? 'waiting' : 'set_next', action_text: fresh ? 'ליד חדש שלא טופל: להתקשר עכשיו' : next ? 'ממתין למשימה שנקבעה' : 'אין צעד הבא: לקבוע משימה',
        suggest_subject: fresh ? 'להתקשר לליד חדש' : next ? null : 'משימת המשך', suggest_days: fresh ? 0 : next ? null : 1 }
    })
  },
  async deleteContact(id) {
    for (const list of [leads, activities, opportunities] as { contact_id?: string | null }[][]) for (let i = list.length - 1; i >= 0; i--) if (list[i].contact_id === id) list.splice(i, 1)
    const i = contacts.findIndex((x) => x.id === id); if (i >= 0) contacts.splice(i, 1); emit('contacts', 'UPDATE')
  },
  async deleteLeads(ids) { let n = 0; for (let i = leads.length - 1; i >= 0; i--) if (ids.includes(leads[i].id)) { leads.splice(i, 1); n++ } emit('leads', 'UPDATE'); return n },
  async deleteActivity(id) { const i = activities.findIndex((x) => x.id === id); if (i >= 0) activities.splice(i, 1); emit('activities', 'UPDATE') },
  async deleteOpportunity(id) { const i = opportunities.findIndex((x) => x.id === id); if (i >= 0) opportunities.splice(i, 1) },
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
    const prevUnit = ex?.unit_id as string | undefined
    const now = iso(new Date())
    if (ex) {
      if (table === 'opportunities' && row.status && row.status !== ex.status) ex.closed_at = row.status === 'open' ? null : now
      Object.assign(ex, row, { updated_at: now })
    } else list.push({ is_active: true, status: table === 'units' ? 'available' : table === 'opportunities' ? 'open' : undefined, currency: 'EUR', created_at: now, updated_at: now, ...row, id: uid() })
    if (table === 'opportunities') { syncUnit((ex ?? list[list.length - 1]) as unknown as Opportunity, prevUnit); emit('contacts', 'UPDATE') }
  },
  async deleteSetting(table, id) { const l = tables[table]; const i = l.findIndex((x) => x.id === id); if (i >= 0) l.splice(i, 1) },
  async updateUser(id, patch) { Object.assign(users.find((u) => u.id === id)!, patch) },
  async leadsByDay(from, to, projectId) {
    const m = new Map<string, { day: string; media_id: string | null; leads: number }>()
    for (const l of leads) {
      if (l.created_at < from || l.created_at > to || (projectId && l.project_id !== projectId)) continue
      const d = new Date(l.created_at); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const k = day + '|' + (l.media_id ?? '')
      const r = m.get(k) ?? { day, media_id: l.media_id ?? null, leads: 0 }
      r.leads++; m.set(k, r)
    }
    return [...m.values()]
  },
  async contactDocs(contactId) { return demoDocs.filter((d) => d.contact_id === contactId && !d.deleted_at) },
  async saveContactDoc(d) { const x = d.id && demoDocs.find((r) => r.id === d.id); if (x) Object.assign(x, d); else demoDocs.unshift({ id: String(Date.now()), created_at: new Date().toISOString(), status: 'sent', name: '', contact_id: '', ...d } as DemoDoc) },
  async importContacts(rows) { return { created: rows.length, duplicates: 0, skipped: 0 } },
  async facebook() { return { ready: true, pages: [{ page_id: '1', name: 'Pro Greece', subscribed: true, connected_at: new Date().toISOString() }] } },
  async calendarFeed() { return 'https://example.supabase.co/functions/v1/calendar?t=cal_demo' },
  async calendarKinds(kinds) { if (kinds) demoKinds = kinds; return demoKinds },
  async updateAccount(patch) { Object.assign(account, patch) },

  async conversionTimes(from, to, repIds) {
    const out: ConvRow[] = []
    for (const c of contacts) {
      if (repIds?.length && !repIds.includes(c.owner_id ?? '')) continue
      const ls = leads.filter((l) => l.contact_id === c.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
      const ms = activities.filter((a) => a.contact_id === c.id && a.kind === 'meeting' && a.status !== 'cancelled' && a.start_at && a.start_at <= iso(new Date())).map((a) => a.start_at!).sort()
      const ws = opportunities.filter((o) => o.contact_id === c.id && o.status === 'won').map((o) => o.closed_at ?? o.created_at).sort()
      const fm = ms[0] ?? null, fw = ws[0] ?? null
      if (!((fm && fm >= from && fm <= to) || (fw && fw >= from && fw <= to))) continue
      const entered = ls[0] && ls[0].created_at < c.created_at ? ls[0].created_at : c.created_at
      out.push({ id: c.id, name: c.full_name, phone: c.phone ?? null, owner_id: c.owner_id ?? null, media_id: ls[0]?.media_id ?? null, entered, first_meet: fm, first_won: fw,
        deals: ws.length, won_value: null, currency: null, meets: ms.filter((x) => !fw || x <= fw).length,
        leads_to_meet: fm ? ls.filter((l) => l.created_at <= fm).length : 0, leads_to_won: fw ? ls.filter((l) => l.created_at <= fw).length : 0 })
    }
    return wait(out)
  },
  async summary(from, to, repIds) {
    const inR = (d?: string | null) => !!d && d >= from && d <= to
    const mine = (id?: string | null) => !repIds?.length || repIds.includes(id ?? '')
    const ls = leads.filter((l) => inR(l.created_at) && mine(l.rep_id))
    const secs = ls.filter((l) => l.response_seconds != null).map((l) => l.response_seconds!)
    const ops = opportunities.filter((o) => mine(o.owner_id)); const open = ops.filter((o) => o.status === 'open')
    const stale = iso(new Date(Date.now() - 14 * 864e5))
    const won = ops.filter((o) => o.status === 'won' && inR(o.closed_at))
    return wait<Summary>({
      leads: ls.length, unhandled: ls.filter((l) => l.status === 'new').length,
      avg_response_min: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length / 60) : null,
      new_contacts: contacts.filter((c) => inR(c.created_at) && mine(c.owner_id)).length,
      meetings: activities.filter((a) => a.kind === 'meeting' && a.status !== 'cancelled' && inR(a.start_at) && mine(a.owner_id)).length,
      opps_created: ops.filter((o) => inR(o.created_at)).length, opps_open: open.length, opps_open_value: open.reduce((s, o) => s + net(o), 0),
      opps_neglected: open.filter((o) => o.updated_at < stale).length,
      forecast_value: open.filter((o) => o.expected_close && o.expected_close >= from.slice(0, 10) && o.expected_close <= to.slice(0, 10)).reduce((s, o) => s + net(o), 0),
      won: won.length, won_value: won.reduce((s, o) => s + net(o), 0),
      cancelled: ops.filter((o) => (o.status === 'lost' || o.status === 'cancelled') && inR(o.closed_at)).length,
    })
  },
  async report(dim: ReportDim, from, to, repIds) {
    const name = (l: Lead): string => {
      const c = findC(l.contact_id); const d = new Date(l.created_at); const p2 = (n: number) => String(n).padStart(2, '0')
      switch (dim) {
        case 'media': return media.find((m) => m.id === l.media_id)?.name ?? 'ללא מקור'
        case 'rep': return users.find((u) => u.id === l.rep_id)?.full_name ?? 'לא משויך'
        case 'status': return l.status
        case 'contact_status': return statuses.find((x) => x.id === c.status_id)?.name ?? 'ללא סטטוס'
        case 'stage': return stages.find((x) => x.id === l.stage_id)?.name ?? 'ללא תחנה'
        case 'city': return l.city || c.city || 'לא ידוע'
        case 'device': return l.device || 'לא ידוע'
        case 'project': return projects.find((x) => x.id === l.project_id)?.name ?? 'ללא פרויקט'
        case 'campaign': return l.campaign || l.utm_campaign || 'ללא קמפיין'
        case 'utm_source': return l.utm_source || 'ללא'
        case 'utm_medium': return l.utm_medium || 'ללא'
        case 'interface': return 'הזנה ידנית'
        case 'day': return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
        case 'month': return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`
        case 'hour': return `${p2(d.getHours())}:00`
        case 'weekday': return String(d.getDay() + 1)
      }
    }
    const g = new Map<string, ReportRow & { secs: number[] }>()
    for (const l of leads) {
      if (l.created_at < from || l.created_at > to || (repIds?.length && !repIds.includes(l.rep_id ?? ''))) continue
      const k = name(l)
      const r = g.get(k) ?? { key: k, leads: 0, handled: 0, unhandled: 0, not_relevant: 0, meetings: 0, won: 0, won_value: 0, avg_response_min: null, cost: null, returning_leads: 0, secs: [] }
      if (l.is_returning) r.returning_leads++
      r.leads++; if (l.status === 'handled') r.handled++; else if (l.status === 'new') r.unhandled++; else r.not_relevant++
      if (activities.some((a) => a.contact_id === l.contact_id && a.kind === 'meeting' && a.status !== 'cancelled' && a.created_at >= l.created_at)) r.meetings++
      const w = opportunities.filter((o) => o.contact_id === l.contact_id && o.status === 'won')
      if (w.length) { r.won++; r.won_value += w.reduce((s, o) => s + net(o), 0) }
      if (l.response_seconds != null) r.secs.push(l.response_seconds)
      g.set(k, r)
    }
    const months = Math.max(1, (new Date(to).getTime() - new Date(from).getTime()) / 2629800000)
    return wait([...g.values()].map(({ secs, ...r }) => ({
      ...r, avg_response_min: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length / 60) : null,
      cost: dim === 'media' ? ((c) => (c == null ? null : Math.round(c * months)))(media.find((m) => m.name === r.key)?.monthly_cost) : null,
    })).sort((a, b) => b.leads - a.leads))
  },
  async aiAsk(contactId, question) {
    // בהדגמה אין מודל: תשובה לדוגמה מתוך הנתונים
    const c = findC(contactId)
    await new Promise((r) => setTimeout(r, 900))
    const q = question
    const answer = /מתכון|עוגה|בדיחה|שיר|מזג אוויר/.test(q) ? 'אני עוזר רק לגבי המתעניין הזה ועבודת המכירה מולו.'
      : /התנגד/.test(q) ? (c.objections ? `ההתנגדות שנרשמה: ${c.objections}.` : 'לא נרשמו התנגדויות בכרטיס. כדאי לשאול בשיחה הבאה מה מעכב אותו.')
      : /מחפש|רוצה|צורך/.test(q) ? `${c.full_name} ${c.property_need ? `מחפש ${c.property_need}` : 'עוד לא פירט מה הוא מחפש'}. ${c.notes ?? ''}`.trim()
      : /הודעה|נסח|וואטסאפ/.test(q) ? `היי ${c.first_name ?? c.full_name}, כאן מצוות ${'Pro Greece'}. רציתי לבדוק אם יש לך זמן השבוע לשיחה קצרה על האפשרויות שמתאימות לך. מתי נוח לך?`
      : (c.ai_summary ?? `${c.full_name}: במצב הדגמה העוזר עונה מתוך נתוני הדוגמה. במערכת האמיתית הוא קורא את כל הכרטיס, הלידים, הפגישות והוואטסאפ.`)
    return { answer }
  },
  async uploadUnitPlan(_accountId, file) { return URL.createObjectURL(file) },
  async aiKeyStatus() { return { configured: true, last4: 'demo' } },
  async setAiKey(key) { return { configured: !!key, last4: key ? key.slice(-4) : null } },
  async aiSummary(contactId) {
    // בהדגמה אין מודל: סיכום שמורכב מהנתונים עצמם, כדי להראות איך זה נראה
    const c = findC(contactId); const ls = leads.filter((l) => l.contact_id === contactId)
    const as = activities.filter((a) => a.contact_id === contactId).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
    const os = opportunities.filter((o) => o.contact_id === contactId); const open = as.find((a) => a.status === 'open' && (a.kind === 'task' || a.kind === 'meeting'))
    const src = [...new Set(ls.map((l) => media.find((m) => m.id === l.media_id)?.name).filter(Boolean))].join(', ')
    const st = statuses.find((s) => s.id === c.status_id)?.name
    const summary = [`${c.full_name} הגיע דרך ${src || 'מקור לא ידוע'}${ls.length > 1 ? ` (${ls.length} פניות)` : ''} ונמצא בסטטוס "${st}".`,
      ls[0]?.content ? `בפנייה האחרונה: ${ls[0].content}.` : '', c.notes ? `מההערות: ${c.notes}` : '', c.objections ? `התנגדות: ${c.objections}.` : '',
      os.length ? `יש ${os.length} הזדמנויות מכירה, ${os.filter((o) => o.status === 'open').length} פתוחות.` : 'עוד לא נפתחה הזדמנות מכירה.',
      as.length ? `פעילות אחרונה: ${as[0].subject ?? as[0].body ?? ''}.` : 'עוד לא בוצעה שום פעילות.'].filter(Boolean).join(' ')
    const next_step = ls.some((l) => l.status === 'new') ? 'ליצור קשר ראשון עוד היום, הליד עדיין לא טופל.' : open ? `להשלים: ${open.subject}.` : os.some((o) => o.status === 'open') ? 'לקדם את ההזדמנות הפתוחה ולתאם פגישת סגירה.' : 'לקבוע פגישת היכרות ולברר תקציב ולוח זמנים.'
    Object.assign(c, { ai_summary: summary, ai_next_step: next_step, ai_summary_at: iso(new Date()) })
    await new Promise((r) => setTimeout(r, 700))
    return { summary, next_step, at: c.ai_summary_at! }
  },
  async createInterfaceKey(interfaceId) {
    const key = 'lk_' + Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
    const i = interfaces.find((x) => x.id === interfaceId); if (i) i.key_prefix = key.slice(0, 9)
    return wait({ key, url: `https://YOUR-PROJECT.supabase.co/functions/v1/leads?key=${key}` })
  },
  auditLog: (from, to) => wait(audit.filter((a) => a.created_at >= from && a.created_at <= to).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 500)),
  async listRows<T>(table: 'units' | 'interfaces' | 'goals' | 'saved_views' | 'lead_routing_rules' | 'floor_plans', eq?: Record<string, string>) {
    const rows = (tables[table] as unknown as Record<string, unknown>[]).filter((r) => Object.entries(eq ?? {}).every(([k, v]) => r[k] === v))
    return wait(rows) as Promise<T[]>
  },
  async listOpportunities(q) {
    return wait(opportunities.filter((o) => (!q.status || o.status === q.status) && (!q.ownerIds?.length || q.ownerIds.includes(o.owner_id ?? '')) && (!q.contactId || o.contact_id === q.contactId) && (!q.unitIds || q.unitIds.includes(o.unit_id ?? '')))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).map(oppView))
  },

  async listShareLinks(projectId) { return wait(shareLinks.filter((l) => l.project_id === projectId).map((l) => ({ ...l, contact_name: contacts.find((c) => c.id === l.contact_id)?.full_name ?? null }))) },
  async createShareLink(l) { const r: ShareLink = { id: uid(), token: uid().replace(/-/g, '').padEnd(32, '0'), views: 0, last_viewed_at: null, created_at: iso(new Date()), ...l }; shareLinks.unshift(r); return wait(r) },
  async revokeShareLink(id) { const i = shareLinks.findIndex((l) => l.id === id); if (i >= 0) shareLinks.splice(i, 1) },
  async shareView(token) {
    // בהדגמה גם "demo" פותח את הדף של הפרויקט הראשון
    // בהדגמה: "demo" = קישור כללי, "demo-client" = קישור אישי עם שתי דירות שנבחרו ומחיר שסוכם
    const free = units.filter((u) => u.project_id === projects[0].id && u.status === 'available').slice(0, 2)
    const l = shareLinks.find((x) => x.token === token) ?? (token === 'demo' ? { project_id: projects[0].id, show_prices: true, contact_id: null } as ShareLink
      : token === 'demo-client' ? { project_id: projects[0].id, show_prices: true, contact_id: contacts[0].id, unit_ids: free.map((u) => u.id), overrides: free[0] ? { [free[0].id]: { list_price: Math.round((free[0].list_price ?? 0) * 0.96) } } : {} } as ShareLink : null)
    if (!l) return wait(null)
    const p = projects.find((x) => x.id === l.project_id)!
    const c = contacts.find((x) => x.id === l.contact_id)
    if ('id' in l && l.id) {
      if (c && (!l.last_viewed_at || Date.now() - new Date(l.last_viewed_at).getTime() > 6 * 36e5))
        activities.push(act({ kind: 'note', contact_id: c.id, owner_id: users[0].id, status: 'done', subject: 'צפה בדף הזמינות', body: `פתח את דף הזמינות של ${p.name}`, start_at: iso(new Date()), created_at: iso(new Date()), custom: { auto: 'true', share_link: l.id } }))
      l.views++; l.last_viewed_at = iso(new Date())
    }
    const ov = l.overrides ?? {}
    return wait({ project: { name: p.name, city: p.city, description: p.description }, company: { name: account.name, logo_url: account.logo_url }, agent: { name: users[0].full_name, phone: users[0].phone ?? '0501234567' },
      show_prices: l.show_prices, calc: l.calc ?? p.calc ?? account.settings?.calc ?? null, client: c ? { first_name: c.first_name } : null, picked: l.unit_ids ?? [], mine: c ? opportunities.filter((o) => o.contact_id === c.id && o.unit_id && (o.status === 'open' || o.status === 'won')).map((o) => o.unit_id!) : [],
      units: units.filter((u) => u.project_id === p.id).map((u) => (l.show_prices ? { ...u, ...ov[u.id] } : { ...u, list_price: null, rent: {} })), plans: floorPlans.filter((f) => f.project_id === p.id) })
  },
  async shareRequest(token, unitId, note) {
    const l = shareLinks.find((x) => x.token === token), u = units.find((x) => x.id === unitId)
    if (!l?.contact_id || !u) return wait(false)
    if (activities.some((a) => a.contact_id === l.contact_id && a.custom?.share_request === u.id && Date.now() - new Date(a.created_at).getTime() < 36e5)) return wait(true)
    const now = new Date()
    activities.push(act({ kind: 'task', contact_id: l.contact_id, owner_id: users[0].id, status: 'open', priority: 'high', unit_id: u.id, subject: `הלקוח ביקש לשריין את דירה ${u.unit_number}`,
      body: `בקשה מדף הזמינות של ${projects.find((p) => p.id === l.project_id)?.name ?? ''}${note?.trim() ? `: ${note.trim()}` : ''}`, start_at: iso(now), end_at: iso(new Date(now.getTime() + 30 * 6e4)), created_at: iso(now), custom: { share_request: u.id, share_link: l.id } }))
    return wait(true)
  },
  listInvites: () => wait(invites),
  async createInvite(i) { invites.push({ id: uid(), accepted_at: null, ...i }) },
  async deleteInvite(id) { const i = invites.findIndex((x) => x.id === id); if (i >= 0) invites.splice(i, 1) },

  subscribe(cb) { listeners.add(cb); return () => listeners.delete(cb) },
  async wa(action, body = {}) {
    const out = (v: unknown) => wait(v) as never
    switch (action) {
      case 'status':
        if (body.connection_id === 'demo-me') return out(waMine ? { configured: true, ...waMine, connection_id: 'demo-me', user_id: me().id } : { configured: false })
        return out({ ...wa, connection_id: 'demo-co' })
      case 'connect': Object.assign(wa, { configured: true, state: 'notAuthorized' }); return out({ configured: true, state: wa.state })
      case 'connect_mine':
        if (!wa.configured) throw new Error('קודם אדמין מחבר את הוואטסאפ של החברה (הגדרות ← וואטסאפ)')
        waMine ??= { state: 'notAuthorized', phone: null }; return out({ configured: true, state: waMine.state, connection_id: 'demo-me' })
      case 'qr':
        if (body.connection_id === 'demo-me' && waMine) {
          if (body.scanned) { waMine = { state: 'authorized', phone: '972501234567' }; return out({ type: 'alreadyLogged' }) }
          return out(waMine.state === 'authorized' ? { type: 'alreadyLogged' } : { type: 'demo', message: '' })
        }
        if (body.scanned) { Object.assign(wa, { state: 'authorized', phone: '972586021864' }); return out({ type: 'alreadyLogged' }) }
        return out(wa.state === 'authorized' ? { type: 'alreadyLogged' } : { type: 'demo', message: '' })
      case 'logout':
        if (body.connection_id === 'demo-me') { if (waMine) waMine = { state: 'notAuthorized', phone: null }; return out({ ok: true }) }
        Object.assign(wa, { state: 'notAuthorized', phone: null }); return out({ ok: true })
      case 'disconnect':
        if (body.connection_id === 'demo-me') { waMine = null; return out({ ok: true }) }
        Object.assign(wa, { configured: false, state: 'notAuthorized', phone: null }); return out({ ok: true })
      case 'settings': wa.new_chat_as_lead = !!body.new_chat_as_lead; return out({ ok: true })
      case 'history': return out({ imported: 0 })
      case 'sync_all': return out({ imported: 0, next: 0, total: 0, done: true })
      case 'read': {
        waMsgs.filter((m) => m.direction === 'in' && !m.read_at && (body.contact_id ? m.contact_id === body.contact_id : m.chat_id === body.chat_id)).forEach((m) => { m.read_at = iso(new Date()) })
        emit('messages', 'UPDATE'); return out({ ok: true })
      }
      case 'send': {
        const text = String(body.text ?? '').trim()
        if (!text) throw new Error('הודעה ריקה')
        const c = body.contact_id ? findC(String(body.contact_id)) : null
        const chat = c?.phone_e164 ? chatOf(c.phone_e164) : String(body.chat_id ?? '')
        const prev = waMsgs.find((m) => m.chat_id === chat)
        const m = addMsg({ contact_id: c?.id ?? prev?.contact_id ?? null, chat_id: chat, phone_e164: c?.phone_e164 ?? prev?.phone_e164, direction: 'out', body: text, sender_id: users[0].id, delivery_status: 'sent' })
        emit('messages', 'INSERT')
        // בהדגמה "הלקוח" עונה אחרי כמה שניות
        setTimeout(() => { m.delivery_status = 'read'; addMsg({ contact_id: m.contact_id, chat_id: chat, phone_e164: m.phone_e164, direction: 'in', body: pick(['תודה! אחזור אליך בערב', 'מעולה, מתאים לי', 'אפשר לקבל עוד פרטים במייל?', '👍']) }); emit('messages', 'INSERT') }, 3500)
        return out({ ok: true, message: m })
      }
    }
    return out({})
  },
  async adminUsers(action, body) {
    if (action === 'create') {
      if (String(body.password ?? '').length < 8) throw new Error('הסיסמה צריכה לפחות 8 תווים')
      if (users.some((u) => u.email === String(body.email).toLowerCase())) throw new Error('המשתמש כבר קיים במערכת')
      const u = { ...users[1], id: uid(), full_name: String(body.full_name), email: String(body.email).toLowerCase(), role: body.role as User['role'], phone: (body.phone as string) || null, is_active: true, color: '#0f766e' }
      users.push(u); return wait({ ok: true, id: u.id })
    }
    if (action === 'set_password' && String(body.password ?? '').length < 8) throw new Error('הסיסמה צריכה לפחות 8 תווים')
    if (action === 'set_active') { const u = users.find((x) => x.id === body.user_id); if (u) u.is_active = !!body.active }
    return wait({ ok: true })
  },
  async waStatus() { return wait({ configured: wa.configured, state: wa.state, phone: wa.phone, new_chat_as_lead: wa.new_chat_as_lead, connection_id: wa.configured ? 'demo-co' : undefined, numbers: waNumbers() }) },
  async listMessages(q) { return wait(waMsgs.filter((m) => (q.contactId ? m.contact_id === q.contactId : m.chat_id === q.chatId)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1))) },
  async listChats() {
    const by = new Map<string, Message[]>()
    for (const m of waMsgs) by.set(m.chat_id!, [...(by.get(m.chat_id!) ?? []), m])
    const rows: WaChat[] = [...by.entries()].map(([chat_id, list]) => {
      const last = list.reduce((a, b) => (a.created_at > b.created_at ? a : b))
      const c = last.contact_id ? contacts.find((x) => x.id === last.contact_id) : null
      return { chat_id, contact_id: last.contact_id, phone_e164: last.phone_e164 ?? null, name: c?.full_name ?? list.find((x) => x.sender_name)?.sender_name ?? last.phone_e164 ?? chat_id, owner_id: c?.owner_id ?? null,
        last_body: last.body, last_media: last.media_type ?? null, last_direction: last.direction, last_at: last.created_at, unread: list.filter((x) => x.direction === 'in' && !x.read_at).length }
    })
    return wait(rows.sort((a, b) => (a.last_at < b.last_at ? 1 : -1)))
  },
  async linkChat(chatId, contactId) { waMsgs.filter((m) => m.chat_id === chatId && !m.contact_id).forEach((m) => { m.contact_id = contactId }); emit('messages', 'UPDATE'); return wait(undefined) },
}

// הדגמת זמן אמת: ליד חדש נכנס כל כדקה, בלי רענון
if (typeof window !== 'undefined') {
  setInterval(() => {
    if (!signedIn || document.hidden) return
    const m = pick(media.filter((x) => x.is_active))
    void demoApi.ingestLead({
      name: `${pick(firstNames)} ${pick(lastNames)}`, phone: `05${Math.floor(Math.random() * 9)}-${Math.floor(1000000 + Math.random() * 8999999)}`,
      media: m?.name, project: pick(projects).name, content: pick(contents), city: pick(cities),
    })
  }, 60000)
}

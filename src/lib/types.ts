export type Role = 'admin' | 'manager' | 'rep' | 'callcenter'
export type ActivityKind = 'task' | 'meeting' | 'note' | 'call' | 'email' | 'service' | 'lead' | 'sms' | 'whatsapp'
export type ActivityStatus = 'open' | 'done' | 'cancelled'
export type LeadStatus = 'new' | 'handled' | 'not_relevant'

export interface AccountSettings {
  followup_noanswer?: { on?: boolean; days?: number }   // משימה אוטומטית אחרי "אין מענה"
  followup_meeting?: { on?: boolean; days?: number }    // משימת פולואפ אחרי פגישה שהתקיימה
  lead_alert?: { on?: boolean; minutes?: number }       // התראה על ליד שלא טופל (כבוי כברירת מחדל)
  require_next_step?: { on?: boolean }                   // כל ליד מסתיים במשימה או בלא רלוונטי עם סיבה
  auto_whatsapp?: { on?: boolean; text?: string; returning?: boolean; workspaces?: string[] }   // הודעת וואטסאפ אוטומטית לכל ליד חדש
  signing_in_stats?: { on?: boolean }                   // לספור מפגשי חתימה בסטטיסטיקות הפגישות (כבוי כברירת מחדל)
  onboarded?: boolean                                   // אשף ההקמה הושלם
  calc?: CalcModel                                      // פרמטרי החישוב של החברה (עלויות רכישה, הוצאות השכרה)
}
export interface Account { id: string; name: string; logo_url?: string | null; timezone: string; default_country_code: string; currency?: string; auto_assign?: boolean; settings?: AccountSettings }
export interface User {
  id: string; account_id: string; full_name: string; email: string; phone?: string | null
  role: Role; team?: string | null; color: string; is_active: boolean
  /** אם לא ריק: המשתמש רואה רק לידים ומתעניינים של הפרויקטים האלה */
  project_scope?: string[]
  /** שפת הממשק של המשתמש */
  lang?: 'he' | 'en'
}
export interface ContactStatus { id: string; name: string; /** שם באנגלית, והשם המקורי כשהתצוגה באנגלית */ name_en?: string | null; name_he?: string; color: string; sort_order: number; is_default: boolean; is_active: boolean }
export interface PipelineStage { id: string; name: string; /** שם באנגלית, והשם המקורי כשהתצוגה באנגלית */ name_en?: string | null; name_he?: string; color: string; sort_order: number; kind: 'open' | 'won' | 'lost'; is_active: boolean }
export interface MediaSource { id: string; name: string; /** שם באנגלית, והשם המקורי כשהתצוגה באנגלית */ name_en?: string | null; name_he?: string; channel?: string | null; monthly_cost?: number | null; is_active: boolean }
export type ProjectLeadMode = 'account' | 'fixed' | 'rotation' | 'pool'
export interface Project {
  id: string; name: string; city?: string | null; status: string
  lead_mode?: ProjectLeadMode; lead_rep_id?: string | null; team_ids?: string[]; separate_leads?: boolean
  /** סביבת עבודה (מקור לידים נפרד) ולא בניין במלאי. רק אלה מופיעות בבורר שבסרגל העליון */
  is_workspace?: boolean
  calc?: CalcModel | null   // null = לפי הפרמטרים של החברה
  description?: string | null
}
export interface SmsTemplate { id: string; name: string; body: string; sort_order: number; is_active: boolean }
export interface CustomFieldDef {
  id: string; entity: 'contact' | 'lead' | 'activity' | 'opportunity' | 'unit'; key: string; label: string
  field_type: 'text' | 'number' | 'date' | 'select' | 'multiselect' | 'checkbox'; options: string[]
  is_required: boolean; sort_order: number; is_active: boolean
}

export interface Contact {
  id: string; first_name: string | null; last_name: string | null; full_name: string; company?: string | null
  phone: string | null; phone_e164?: string | null; phone2?: string | null; phone_work?: string | null; email: string | null
  address?: string | null; mailing_address?: string | null; country?: string | null; region?: string | null; city?: string | null
  neighborhood?: string | null; zip?: string | null
  party_type?: 'buyer' | 'seller' | null
  status_id: string | null; owner_id: string | null; is_public: boolean
  registered_at: string; not_relevant: boolean
  notes?: string | null; objections?: string | null; property_need?: string | null; influencer?: string | null
  consent_whatsapp: boolean; consent_sms: boolean; consent_email: boolean
  waiting_for_project_id?: string | null; is_blocked?: boolean
  custom: Record<string, unknown>
  last_activity_at?: string | null; updated_by?: string | null
  ai_summary?: string | null; ai_next_step?: string | null; ai_summary_at?: string | null
  created_at: string; updated_at: string
}
export type ContactInput = Partial<Omit<Contact, 'id' | 'full_name' | 'created_at' | 'updated_at'>>

export interface ContactPerson { id: string; contact_id: string; name: string; phone?: string | null; email?: string | null; relation?: string | null }

/** המודעה שממנה הגיע הליד (נשמרת על הליד ברגע הקליטה) */
export interface AdCreative { name?: string | null; title?: string | null; body?: string | null; image_url?: string | null; preview_url?: string | null; permalink?: string | null; is_video?: boolean }
/** שדות נוספים על הליד: תשובות לשאלות הסינון בטופס, פרטי הטופס והמודעה */
export interface LeadCustom { not_relevant_reason?: string; answers?: { q: string; a: string }[]; form_name?: string; form_id?: string; platform?: string; leadgen_id?: string; ad?: AdCreative; [k: string]: unknown }
/** הודעת וואטסאפ (נכנסת או יוצאת) */
export interface Message {
  id: string; contact_id: string | null; channel: 'whatsapp' | 'sms' | 'email'; direction: 'in' | 'out'
  body: string | null; media_url?: string | null; media_type?: string | null; file_name?: string | null
  wa_connection_id?: string | null
  delivery_status?: string | null; sender_kind: 'user' | 'bot' | 'system' | 'contact'; sender_id?: string | null; sender_name?: string | null
  chat_id: string | null; phone_e164?: string | null; read_at?: string | null; created_at: string
}
export interface WaChat { chat_id: string; contact_id: string | null; phone_e164: string | null; name: string; owner_id: string | null; last_body: string | null; last_media: string | null; last_direction: 'in' | 'out'; last_at: string; unread: number; last_connection_id?: string | null }
/** מספר וואטסאפ שמחובר לחברה: של החברה (user_id ריק) או אישי של איש מכירות */
export interface WaNumber { id: string; user_id: string | null; label: string | null; phone: string | null; state: string | null; new_chat_as_lead?: boolean }
export interface WaStatus { configured: boolean; state?: string | null; phone?: string | null; id_instance?: string; new_chat_as_lead?: boolean; connection_id?: string; user_id?: string | null; numbers?: WaNumber[] }
export type WaAction = 'status' | 'connect' | 'qr' | 'logout' | 'disconnect' | 'settings' | 'send' | 'history' | 'sync_all' | 'read' | 'connect_mine'
export interface Lead {
  id: string; contact_id: string; project_id: string | null; media_id: string | null
  campaign?: string | null; ad_group?: string | null; ad?: string | null
  utm_source?: string | null; utm_medium?: string | null; utm_campaign?: string | null
  utm_content?: string | null; utm_term?: string | null
  gclid?: string | null; fbclid?: string | null; fbc?: string | null; unit_id?: string | null; campaign_id?: string | null; adgroup_id?: string | null; ad_id?: string | null
  device?: string | null; city?: string | null; content?: string | null
  custom?: LeadCustom | null
  status: LeadStatus; stage_id: string | null; rep_id: string | null
  handled_at: string | null; response_seconds: number | null; is_returning: boolean
  created_at: string
}
export type LatestLead = Pick<Lead, 'id' | 'status' | 'custom' | 'media_id' | 'project_id' | 'is_returning' | 'created_at'>
export interface LeadRow extends Lead {
  contact_name: string; contact_phone: string | null; contact_email: string | null
  contact_status_id: string | null; contact_owner_id: string | null; contact_objections?: string | null; media_name?: string | null; contact_phone_work?: string | null
}

export interface Activity {
  id: string; contact_id: string | null; lead_id?: string | null; kind: ActivityKind
  subject: string | null; body: string | null
  start_at: string | null; end_at: string | null; all_day: boolean; location?: string | null
  /** פגישה: מכירה (ריק) או מפגש חתימה במשרד, שלא נספר בסטטיסטיקות הפגישות */
  meeting_type?: 'sale' | 'signing' | null
  owner_id: string | null; participants: string[]; reminder_minutes: number | null
  auto_sms: boolean; is_private: boolean; is_pinned?: boolean; status: ActivityStatus; priority: 'low' | 'normal' | 'high'
  media_id?: string | null; unit_id?: string | null; file_url?: string | null
  custom: Record<string, unknown>
  completed_at?: string | null; created_by?: string | null; created_at: string
  contact_name?: string | null; contact_phone?: string | null; contact_status_id?: string | null
}
export type ActivityInput = Partial<Omit<Activity, 'id' | 'created_at' | 'contact_name' | 'contact_phone' | 'contact_status_id'>> & { kind: ActivityKind }

export interface AuditEntry {
  id: number; entity: string; action: string; user_id: string | null
  before: Record<string, unknown> | null; after: Record<string, unknown> | null; created_at: string
}

export interface Invite { id: string; email: string; full_name: string; role: Role; accepted_at: string | null }

export interface Lookups {
  users: User[]; statuses: ContactStatus[]; stages: PipelineStage[]; media: MediaSource[]
  projects: Project[]; templates: SmsTemplate[]; customFields: CustomFieldDef[]
}

/** תנאים לייצוא מודולרי של מתעניינים */
export interface SegmentFilter {
  min_leads?: number; max_leads?: number; min_meetings?: number; max_meetings?: number; meetings_done_only?: boolean
  purchased?: 'any' | 'yes' | 'no'; open_opp?: 'any' | 'yes' | 'no'; relevant?: 'any' | 'yes' | 'no'
  status_ids?: string[]; owner_ids?: string[]; media_ids?: string[]; project_id?: string
  lead_from?: string; lead_to?: string; idle_days?: number
}
export interface SegmentRow {
  id: string; full_name: string | null; phone: string | null; phone_work: string | null; email: string | null; city: string | null
  status_name: string | null; owner_name: string | null; sources: string | null
  leads_count: number; meetings_count: number; meetings_done: number; purchases: number; purchases_sum: number; open_opps: number
  first_lead_at: string | null; last_lead_at: string | null; last_meeting_at: string | null; last_activity_at: string | null
  not_relevant: boolean; objections: string | null; notes: string | null
}
export interface LeadQuery {
  page: number; pageSize: number
  from?: string; to?: string; repIds?: string[]; status?: LeadStatus | ''; mediaId?: string; projectId?: string; search?: string
  sort?: { col: string; dir: 'asc' | 'desc' }
  /** לספור גם מפגשי חתימה בפגישות */
  includeSigning?: boolean
}
export interface ContactQuery {
  page: number; pageSize: number
  statusId?: string; ownerId?: string; search?: string; onlyNew?: boolean; needsCare?: boolean; activeOnly?: boolean
}
export interface ActivityQuery {
  from?: string; to?: string; ownerIds?: string[]; kinds?: ActivityKind[]; status?: ActivityStatus | 'all'
  overdueBefore?: string
}
export interface Paged<T> { rows: T[]; total: number }
export interface LeadStats { total: number; handled: number; unhandled: number; meetings: number; avgResponseMin: number | null }

export type SettingsTable = 'contact_statuses' | 'pipeline_stages' | 'media_sources' | 'sms_templates' | 'custom_field_defs' | 'projects'
  | 'units' | 'interfaces' | 'goals' | 'opportunities' | 'saved_views' | 'lead_routing_rules' | 'floor_plans'

export interface Unit {
  id: string; project_id: string; building: string | null; floor: number | null; unit_number: string; unit_type: string | null
  sqm: number | null; balcony_sqm: number | null; rooms: number | null; list_price: number | null; currency: string
  status: 'available' | 'reserved' | 'sold'; sku: string | null; plan_url?: string | null
  /** sqm הוא השטח ברוטו; net_sqm הוא נטו */
  net_sqm?: number | null
  rent?: UnitRent
}
/** דירה על תוכנית קומה: נקודה במרכז הדירה (יחסית לתמונה, 0..1) ולכל קומה הדירה שבמקום הזה */
export interface FloorArea { id: string; points: [number, number][]; units: Record<string, string> }
/** תוכנית קומה (שרטוט) שעליה מסמנים את הדירות; floors: הקומות שבנויות לפיה */
export interface FloorPlan { id: string; project_id: string; building: string | null; name: string; image_url: string; floors: number[]; areas: FloorArea[] }
/** קישור לדף זמינות למשקיעים: כללי לפרויקט או אישי ללקוח (אז הצפיות נרשמות בכרטיס שלו) */
export interface ShareLink {
  id: string; project_id: string; contact_id: string | null; contact_name?: string | null; token: string; show_prices: boolean; views: number; last_viewed_at: string | null; created_at: string
  /** קישור אישי מפגישה/הצעה: הדירות שנבחרו, מחיר וצפי שכירות שסוכמו, פרמטרי חישוב שהותאמו */
  unit_ids?: string[]; overrides?: Record<string, { list_price?: number | null; rent?: UnitRent }>; calc?: CalcModel | null
}
/** מה שהדף הציבורי מקבל */
export interface SharePayload {
  project: { name: string; city?: string | null; description?: string | null }
  company: { name: string; logo_url?: string | null }
  agent: { name: string; phone?: string | null } | null
  show_prices: boolean; calc: unknown
  client?: { first_name?: string | null } | null; picked?: string[]
  /** דירות שהלקוח של הקישור כבר מחזיק (שריון או קנייה) */
  mine?: string[]
  units: Unit[]; plans: FloorPlan[]
}
export interface RentScenario { night?: number | null; occ?: number | null }
/** צפי שכירות לדירה: לטווח קצר (שלושה תרחישים: מחיר ללילה ואחוז תפוסה) או לטווח ארוך (שכר דירה חודשי) */
export interface UnitRent { mode?: 'short' | 'long'; short?: { low?: RentScenario; mid?: RentScenario; high?: RentScenario }; long?: { monthly?: number | null } }
/** שורת חישוב: עלות רכישה (אחוז משווי הנכס נטו, סכום קבוע או לפי מ"ר ברוטו) או הוצאת השכרה (אחוז מההכנסה או סכום לשנה) */
export interface CalcLine { id: string; label: string; kind: 'pct' | 'fixed' | 'per_sqm'; value: number; vat?: boolean; on?: boolean }
/** הפרמטרים של החברה לחישוב הצעות מחיר ותשואות. נשמר בהגדרות החברה; פרויקט יכול לקבל פרמטרים משלו */
export interface CalcModel {
  vat_pct: number
  price_includes_costs: boolean
  purchase: CalcLine[]
  short: { days: number; lines: CalcLine[] }
  long: { lines: CalcLine[] }
}
/** @deprecated השם הישן; נשאר לתאימות */
export type ProjectCalc = CalcModel
/** שורה בדוח זמני המרה: מתי נכנס, מתי נפגש לראשונה, מתי רכש, וכמה פגישות ופניות היו בדרך */
export interface ConvRow {
  id: string; name: string; phone: string | null; owner_id: string | null; media_id: string | null
  entered: string; first_meet: string | null; first_won: string | null; deals: number; won_value: number | null; currency: string | null
  meets: number; leads_to_meet: number; leads_to_won: number
}
export interface Opportunity {
  id: string; contact_id: string; project_id: string | null; unit_id: string | null; stage_id: string | null; owner_id: string | null
  price: number | null; discount: number | null; currency: string; status: 'open' | 'won' | 'lost' | 'cancelled'
  expected_close: string | null; closed_at: string | null; lost_reason: string | null; created_at: string; updated_at: string
  contact_name?: string; contact_phone?: string | null; project_name?: string | null; unit_number?: string | null
  custom?: OppCustom
}
/** פרטים שנשמרים בהזדמנות: שורות ההצעה, תשלומים ופרטים מ-Bmby */
export interface OppItem { product?: string; quantity?: number; unit_type?: string; price?: number; discount?: number; total?: number; status?: string; delivery_date?: string; comment?: string }
export interface OppCustom { items?: OppItem[]; paid?: number; paid_currency?: string; status_label?: string; status_date?: string; contract_end?: string; relevant?: boolean; products?: string; amount_text?: string; notes?: string; bmby_offer_id?: string; [k: string]: unknown }
export type OpportunityInput = Partial<Omit<Opportunity, 'id' | 'created_at' | 'updated_at' | 'contact_name' | 'contact_phone' | 'project_name' | 'unit_number'>>
export interface Interface {
  id: string; name: string; kind: 'form' | 'api' | 'webhook'; default_media_id: string | null; default_rep_id: string | null
  project_id: string | null; landing_url: string | null; is_active: boolean; last_lead_at: string | null; key_prefix?: string | null
}
export interface SavedView { id: string; screen: string; name: string; filters: Record<string, unknown>; columns: string[] }
export interface Goal { id: string; user_id: string | null; month: string; metric: string; target: number }
export interface Summary {
  leads: number; unhandled: number; avg_response_min: number | null; new_contacts: number; meetings: number
  opps_created: number; opps_open: number; opps_open_value: number; opps_neglected: number; forecast_value: number
  won: number; won_value: number; cancelled: number
}
export type ReportDim = 'media' | 'rep' | 'status' | 'contact_status' | 'stage' | 'city' | 'device' | 'project' | 'campaign'
  | 'utm_source' | 'utm_medium' | 'interface' | 'day' | 'month' | 'hour' | 'weekday'
export interface ReportRow {
  key: string; leads: number; handled: number; unhandled: number; not_relevant: number; meetings: number
  won: number; won_value: number; avg_response_min: number | null; cost: number | null; returning_leads: number
}

export type Session =
  | { state: 'signed_out' }
  | { state: 'needs_account'; email: string }
  | { state: 'ready'; user: User; account: Account }

export interface NewLeadInput {
  name: string; phone: string; email?: string; media?: string; project?: string; content?: string; city?: string; rep_id?: string
  direction?: 'inbound' | 'outbound'; interface_id?: string; campaign?: string
}

export interface Api {
  mode: 'demo' | 'supabase'
  /** סביבת העבודה שנבחרה בסרגל העליון: '' = הכול, 'main' = הראשית, אחרת מזהה. כל הרשימות מסוננות לפיה */
  setWorkspace(id: string): void
  getSession(): Promise<Session>
  onAuthChange(cb: () => void): () => void
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string): Promise<void>
  signOut(): Promise<void>
  bootstrap(company: string, fullName: string): Promise<void>

  lookups(): Promise<Lookups>

  listLeads(q: LeadQuery): Promise<Paged<LeadRow>>
  leadStats(q: LeadQuery): Promise<LeadStats>
  updateLeads(ids: string[], patch: Partial<Pick<Lead, 'status' | 'rep_id' | 'stage_id' | 'project_id' | 'media_id'>>): Promise<void>
  updateLead(id: string, patch: Partial<Pick<Lead, 'status' | 'rep_id' | 'stage_id' | 'project_id' | 'media_id'>>): Promise<void>
  ingestLead(input: NewLeadInput): Promise<{ contact_id: string; lead_id: string; new_contact: boolean; rep_id?: string | null }>

  listContacts(q: ContactQuery): Promise<Paged<Contact>>
  searchContacts(q: string): Promise<Contact[]>
  getContact(id: string): Promise<Contact>
  findDuplicates(phone: string, email: string): Promise<Contact[]>
  createContact(input: ContactInput): Promise<Contact>
  updateContact(id: string, patch: ContactInput): Promise<Contact>
  contactLeads(id: string): Promise<Lead[]>
  /** הליד האחרון של כל מתעניין ברשימה (לסימון טופל / רלוונטי) */
  /** סימון ליד כלא רלוונטי, עם סיבה (נוספת גם להתנגדויות של המתעניין) */
  setLeadNotRelevant(id: string, reason: string): Promise<void>
  latestLeads(contactIds: string[]): Promise<Record<string, LatestLead>>
  contactPersons(id: string): Promise<ContactPerson[]>
  saveContactPerson(p: Partial<ContactPerson> & { contact_id: string; name: string }): Promise<void>
  deleteContactPerson(id: string): Promise<void>
  contactLog(id: string): Promise<AuditEntry[]>

  listActivities(q: ActivityQuery & { contactId?: string }): Promise<Activity[]>
  createActivity(input: ActivityInput): Promise<Activity>
  updateActivity(id: string, patch: Partial<ActivityInput>): Promise<void>
  /** ציון וצעד מומלץ למתעניינים (לפי כללים, בלי AI) */
  contactScores(ids: string[]): Promise<ContactScore[]>
  /** מחיקת מתעניין עם כל מה ששייך לו (מנהלים בלבד) */
  deleteContact(id: string): Promise<void>
  /** מחיקת לידים. המתעניין נשאר */
  deleteLeads(ids: string[]): Promise<number>
  /** מחיקת הערה, משימה או פגישה (נשמרת בלוג, לא מוצגת יותר) */
  deleteActivity(id: string): Promise<void>
  /** מחיקת הזדמנות מכירה / הצעת מחיר. יחידה ששויכה אליה חוזרת למלאי */
  deleteOpportunity(id: string): Promise<void>

  saveSetting(table: SettingsTable, row: Record<string, unknown> & { id?: string }): Promise<void>
  deleteSetting(table: SettingsTable, id: string): Promise<void>
  /** ניהול משתמשים בידי אדמין: הוספה עם סיסמה, החלפת סיסמה, חסימה */
  adminUsers(action: 'create' | 'set_password' | 'set_active', body: Record<string, unknown>): Promise<{ ok: boolean; id?: string }>
  updateUser(id: string, patch: Partial<Pick<User, 'full_name' | 'phone' | 'role' | 'team' | 'color' | 'is_active' | 'project_scope' | 'lang'>>): Promise<void>
  updateAccount(patch: Partial<Pick<Account, 'name' | 'timezone' | 'auto_assign' | 'settings' | 'currency' | 'logo_url' | 'default_country_code'>>): Promise<void>
  /** לידים לפי יום ומקור הגעה, לגרף בדף הבית */
  leadsByDay(from: string, to: string, projectId?: string): Promise<{ day: string; media_id: string | null; leads: number }[]>
  /** מסמכים וחתימות דיגיטליות של מתעניין */
  contactDocs(contactId: string): Promise<ContactDoc[]>
  saveContactDoc(d: Partial<ContactDoc> & { deleted_at?: string }): Promise<void>
  /** ייבוא מתעניינים מקובץ, עד 500 שורות בקריאה */
  importContacts(rows: Record<string, string>[]): Promise<{ created: number; duplicates: number; skipped: number }>
  /** חיבור עמוד פייסבוק לקבלת לידים (פונקציית הקצה facebook) */
  facebook(action: 'status' | 'start' | 'subscribe' | 'disconnect', pageId?: string): Promise<FbStatus>
  /** קישור המנוי האישי ליומן (ICS). rotate מחליף את הקישור ומבטל את הקודם */
  calendarFeed(rotate?: boolean): Promise<string>
  /** מה מסתנכרן ליומן: בלי פרמטר מחזיר את הבחירה, עם פרמטר שומר אותה */
  calendarKinds(kinds?: ('meeting' | 'task')[]): Promise<('meeting' | 'task')[]>
  listInvites(): Promise<Invite[]>
  createInvite(i: Pick<Invite, 'email' | 'full_name' | 'role'>): Promise<void>
  deleteInvite(id: string): Promise<void>

  summary(from: string, to: string, repIds?: string[]): Promise<Summary>
  /** מתעניינים שנפגשו לראשונה או רכשו בתקופה, עם מועדי הכניסה, הפגישה והרכישה שלהם */
  conversionTimes(from: string, to: string, repIds?: string[]): Promise<ConvRow[]>
  segment(f: SegmentFilter): Promise<SegmentRow[]>
  report(dim: ReportDim, from: string, to: string, repIds?: string[]): Promise<ReportRow[]>
  listRows<T>(table: 'units' | 'interfaces' | 'goals' | 'saved_views' | 'lead_routing_rules' | 'floor_plans', eq?: Record<string, string>): Promise<T[]>
  /** תקציר AI למתעניין + הצעד הבא; נשמר על הכרטיס */
  aiSummary(contactId: string): Promise<{ summary: string; next_step: string; at: string }>
  /** שאלה חופשית לעוזר ה-AI על מתעניין אחד */
  aiAsk(contactId: string, question: string, history: { role: 'user' | 'assistant'; content: string }[]): Promise<{ answer: string }>
  /** העלאת תוכנית דירה (תמונה או PDF). מחזיר קישור ציבורי */
  uploadUnitPlan(accountId: string, file: File): Promise<string>
  aiKeyStatus(): Promise<{ configured: boolean; last4?: string | null; updated_at?: string }>
  /** אדמין: שמירה או מחיקה (null) של מפתח Anthropic. המפתח נשמר בשרת בלבד */
  setAiKey(key: string | null): Promise<{ configured: boolean; last4?: string | null }>
  /** יוצר מפתח חדש לממשק ומחזיר את קישור הקליטה המלא. המפתח מוצג פעם אחת בלבד. */
  createInterfaceKey(interfaceId: string): Promise<{ key: string; url: string }>
  auditLog(from: string, to: string): Promise<(AuditEntry & { contact_id: string | null })[]>
  listOpportunities(q: { status?: Opportunity['status']; ownerIds?: string[]; contactId?: string; unitIds?: string[] }): Promise<Opportunity[]>
  listShareLinks(projectId: string): Promise<ShareLink[]>
  createShareLink(l: { project_id: string; contact_id: string | null; show_prices: boolean; unit_ids?: string[]; overrides?: ShareLink['overrides']; calc?: CalcModel | null }): Promise<ShareLink>
  revokeShareLink(id: string): Promise<void>
  /** הדף הציבורי (בלי כניסה): null אם הקישור לא קיים או בוטל */
  shareView(token: string): Promise<SharePayload | null>
  /** בקשת שריון מהדף הציבורי (קישור אישי בלבד): משימה דחופה לנציג */
  shareRequest(token: string, unitId: string, note?: string): Promise<boolean>

  /** עדכוני זמן אמת: נקרא כשיש שינוי בטבלה */
  subscribe(cb: (table: 'leads' | 'activities' | 'contacts' | 'messages', event: 'INSERT' | 'UPDATE') => void): () => void
  /** וואטסאפ: פעולה בשרת (חיבור, QR, שליחה, היסטוריה, סימון כנקרא) */
  wa<T = Record<string, unknown>>(action: WaAction, body?: Record<string, unknown>): Promise<T>
  waStatus(): Promise<WaStatus>
  listMessages(q: { contactId?: string; chatId?: string }): Promise<Message[]>
  listChats(): Promise<WaChat[]>
  /** משייך שיחה ממספר לא מוכר לכרטיס מתעניין */
  linkChat(chatId: string, contactId: string): Promise<void>
}

export interface FbPage { page_id: string; name: string; subscribed: boolean; connected_at: string }
export interface FbStatus { ready?: boolean; redirect?: string; url?: string; pages?: FbPage[] }

export interface ContactDoc {
  id: string; contact_id: string; name: string; doc_type?: string | null; file_path?: string | null
  status: 'file' | 'sent' | 'viewed' | 'signed' | 'declined' | 'expired'; provider?: string | null; external_id?: string | null
  sign_url?: string | null; signed_url?: string | null; sent_at?: string | null; signed_at?: string | null; created_at: string
}

export interface ContactScore {
  contact_id: string; score: number; tier: 'hot' | 'warm' | 'cold' | 'none'
  action_code: string | null; action_text: string | null; suggest_subject: string | null; suggest_days: number | null
  reasons: { t: string; p: number }[]
}

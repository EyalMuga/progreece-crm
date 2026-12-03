import { tx, isEn } from './i18n'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Api, ConvRow, ContactDoc, ContactScore, SegmentRow, LatestLead, Account, Activity, AuditEntry, Contact, ContactPerson, Invite, Lead, LeadQuery, LeadRow, Lookups, Opportunity, ReportRow, Session, Summary, User, Message, WaChat, WaStatus, ShareLink, SharePayload } from './types'

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}
const esc = (s: string) => s.replace(/[%,()]/g, ' ').trim()
/** מילות החיפוש, מנוקות מתווים שמשבשים את הסינון. עד 5 מילים */
const words = (s?: string) => esc(s ?? '').replace(/["'.*\\:]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 5)

export function createSupabaseApi(url: string, anonKey: string): Api {
  const sb: SupabaseClient = createClient(url, anonKey)
  // סביבת העבודה שנבחרה: מתעניינים, לידים, פעולות והזדמנויות מוצגים רק ממנה
  let ws = ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inWs = (qb: any, col: string) => (ws === 'main' ? qb.is(col, null) : ws ? qb.eq(col, ws) : qb)

  // מסנני טבלת הלידים — משותפים לרשימה ולסטטיסטיקה
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const leadFilters = (qb: any, q: LeadQuery, withStatus = true) => {
    if (q.from) qb = qb.gte('created_at', q.from)
    if (q.to) qb = qb.lte('created_at', q.to)
    if (q.repIds?.length) qb = qb.in('rep_id', q.repIds)
    if (withStatus && q.status) qb = qb.eq('status', q.status)
    if (q.mediaId) qb = qb.eq('media_id', q.mediaId)
    if (q.projectId) qb = qb.eq('project_id', q.projectId)
    qb = inWs(qb, 'contact_workspace_id')
    // כל מילה בחיפוש צריכה להופיע (באחד השדות), בכל סדר: "יואב אסא" מוצא גם את "אסא יואב"
    for (const s of words(q.search)) {
      const digits = s.replace(/\D/g, '').replace(/^0+/, '')
      const parts = [`contact_name.ilike.%${s}%`, `contact_email.ilike.%${s}%`, `content.ilike.%${s}%`, `city.ilike.%${s}%`, `media_name.ilike.%${s}%`, `campaign.ilike.%${s}%`]
      if (digits.length >= 3) parts.push(`contact_phone_e164.ilike.%${digits}%`)
      qb = qb.or(parts.join(','))
    }
    return qb
  }

  const api: Api = {
    mode: 'supabase',
    setWorkspace(id) { ws = id },

    async getSession(): Promise<Session> {
      const { data } = await sb.auth.getSession()
      const authUser = data.session?.user
      if (!authUser) return { state: 'signed_out' }
      const load = async () => check(await sb.from('users').select('*').eq('id', authUser.id).maybeSingle()) as User | null
      let user = await load()
      // משתמש חדש שהוזמן לחשבון קיים מצורף אוטומטית
      if (!user && check(await sb.rpc('accept_invite'))) user = await load()
      if (!user) return { state: 'needs_account', email: authUser.email ?? '' }
      const account = check(await sb.from('accounts').select('*').eq('id', user.account_id).single()) as Account
      return { state: 'ready', user, account }
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') cb()
      })
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password })
      if (error) throw new Error(error.message)
    },
    async signUp(email, password) {
      const { error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } })
      if (error) throw new Error(error.message)
    },
    async signOut() {
      // אם השרת לא זמין או שהחיבור כבר פג, עדיין מוחקים את הכניסה מהמכשיר הזה
      const { error } = await sb.auth.signOut()
      if (error) await sb.auth.signOut({ scope: 'local' })
    },
    async bootstrap(company, fullName) {
      check(await sb.rpc('bootstrap_account', { p_company: company, p_full_name: fullName }))
    },

    async lookups(): Promise<Lookups> {
      const live = <T,>(t: string, order: string) =>
        sb.from(t).select('*').is('deleted_at', null).order(order).then((r) => check(r) as T[])
      const [users, statuses, stages, media, projects, templates, customFields] = await Promise.all([
        live<User>('users', 'full_name'),
        live<Lookups['statuses'][number]>('contact_statuses', 'sort_order'),
        live<Lookups['stages'][number]>('pipeline_stages', 'sort_order'),
        live<Lookups['media'][number]>('media_sources', 'name'),
        live<Lookups['projects'][number]>('projects', 'name'),
        live<Lookups['templates'][number]>('sms_templates', 'sort_order'),
        live<Lookups['customFields'][number]>('custom_field_defs', 'sort_order'),
      ])
      // באנגלית מציגים את השם האנגלי של סטטוסים, תחנות ומקורות (אם הוגדר); השם המקורי נשמר ב-name_he לעריכה בהגדרות
      if (isEn) for (const list of [statuses, stages, media]) for (const r of list) if (r.name_en?.trim()) { r.name_he = r.name; r.name = r.name_en.trim() }
      return { users, statuses, stages, media, projects, templates, customFields }
    },

    async listLeads(q) {
      const from = q.page * q.pageSize
      let qb = sb.from('leads_view').select('*', { count: 'exact' })
      qb = leadFilters(qb, q)
      const sort = q.sort ?? { col: 'created_at', dir: 'desc' as const }
      const res = await qb.order(sort.col, { ascending: sort.dir === 'asc' }).range(from, from + q.pageSize - 1)
      if (res.error) throw new Error(res.error.message)
      return { rows: (res.data ?? []) as LeadRow[], total: res.count ?? 0 }
    },
    async leadStats(q) {
      const count = async (status?: string) => {
        let qb = sb.from('leads_view').select('id', { count: 'exact', head: true })
        qb = leadFilters(qb, q, false)
        if (status) qb = qb.eq('status', status)
        const r = await qb
        if (r.error) throw new Error(r.error.message)
        return r.count ?? 0
      }
      // פגישות של מתעניינים בסביבה שנבחרה בלבד
      let mq = sb.from('activities').select(ws ? 'id, contacts!inner(workspace_id)' : 'id', { count: 'exact', head: true }).eq('kind', 'meeting').is('deleted_at', null).neq('status', 'cancelled')
      if (ws === 'main') mq = mq.is('contacts.workspace_id', null)
      else if (ws) mq = mq.eq('contacts.workspace_id', ws)
      if (q.from) mq = mq.gte('start_at', q.from)
      if (q.to) mq = mq.lte('start_at', q.to)
      if (q.repIds?.length) mq = mq.in('owner_id', q.repIds)
      if (!q.includeSigning) mq = mq.or('meeting_type.is.null,meeting_type.neq.signing')
      let rq = sb.from('leads_view').select('response_seconds').not('response_seconds', 'is', null).limit(1000)
      rq = leadFilters(rq, q, false)
      const [total, unhandled, meetings, resp] = await Promise.all([count(), count('new'), mq, rq])
      const secs = ((resp.data ?? []) as { response_seconds: number }[]).map((r) => r.response_seconds)
      return {
        total, unhandled, handled: total - unhandled, meetings: meetings.count ?? 0,
        avgResponseMin: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length / 60) : null,
      }
    },
    async updateLeads(ids, patch) {
      const p: Record<string, unknown> = { ...patch }
      if (patch.status === 'handled') p.handled_at = new Date().toISOString()
      check(await sb.from('leads').update(p).in('id', ids).select('id'))
    },
    async updateLead(id, patch) { await api.updateLeads([id], patch) },
    async ingestLead(input) {
      const s = await api.getSession()
      if (s.state !== 'ready') throw new Error('not signed in')
      return check(await sb.rpc('ingest_lead', { p_account: s.account.id, payload: input }))
    },

    async listContacts(q) {
      const from = q.page * q.pageSize
      let qb = inWs(sb.from('contacts').select('*', { count: 'exact' }).is('deleted_at', null), 'workspace_id')
      if (q.statusId) qb = qb.eq('status_id', q.statusId)
      if (q.ownerId) qb = qb.eq('owner_id', q.ownerId)
      if (q.activeOnly) qb = qb.eq('not_relevant', false)
      if (q.onlyNew) qb = qb.gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString())
      if (q.needsCare) qb = qb.eq('not_relevant', false).or(`last_activity_at.is.null,last_activity_at.lt.${new Date(Date.now() - 14 * 864e5).toISOString()}`)
      for (const s of words(q.search)) {
        const digits = s.replace(/\D/g, '').replace(/^0+/, '')
        const parts = [`full_name.ilike.%${s}%`, `email.ilike.%${s}%`, `company.ilike.%${s}%`]
        if (digits.length >= 3) parts.push(`phone_e164.ilike.%${digits}%`)
        qb = qb.or(parts.join(','))
      }
      const res = await qb.order('last_lead_at', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).range(from, from + q.pageSize - 1)
      if (res.error) throw new Error(res.error.message)
      return { rows: (res.data ?? []) as Contact[], total: res.count ?? 0 }
    },
    async searchContacts(q) {
      if (q.trim().length < 2) return []
      return check(await sb.rpc('search_contacts', { q, lim: 8 })) as Contact[]
    },
    async getContact(id) { return check(await sb.from('contacts').select('*').eq('id', id).single()) as Contact },
    async findDuplicates(phone, email) {
      if (!phone.trim() && !email.trim()) return []
      return check(await sb.rpc('find_duplicate_contact', { p_phone: phone, p_email: email })) as Contact[]
    },
    async createContact(input) { return check(await sb.from('contacts').insert(input).select().single()) as Contact },
    async updateContact(id, patch) { return check(await sb.from('contacts').update(patch).eq('id', id).select().single()) as Contact },
    async setLeadNotRelevant(id, reason) { check(await sb.rpc('set_lead_not_relevant', { p_lead: id, p_reason: reason })) },
    async latestLeads(ids) {
      if (!ids.length) return {}
      const res = await sb.from('leads').select('id, contact_id, status, custom, media_id, project_id, is_returning, created_at').in('contact_id', ids).is('deleted_at', null).order('created_at', { ascending: false })
      if (res.error) throw new Error(res.error.message)
      const out: Record<string, LatestLead> = {}
      for (const l of res.data ?? []) if (!out[l.contact_id]) { const { contact_id: _c, ...rest } = l; void _c; out[l.contact_id] = rest as LatestLead }
      return out
    },
    async contactLeads(id) {
      return check(await sb.from('leads').select('*').eq('contact_id', id).is('deleted_at', null).order('created_at', { ascending: false })) as Lead[]
    },
    async contactPersons(id) {
      return check(await sb.from('contact_persons').select('*').eq('contact_id', id).is('deleted_at', null).order('created_at')) as ContactPerson[]
    },
    async saveContactPerson(p) {
      if (p.id) check(await sb.from('contact_persons').update(p).eq('id', p.id).select('id'))
      else check(await sb.from('contact_persons').insert(p).select('id'))
    },
    async deleteContactPerson(id) {
      check(await sb.from('contact_persons').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id'))
    },
    async contactLog(id) {
      return check(await sb.from('audit_log').select('*').eq('contact_id', id).order('created_at', { ascending: false }).limit(200)) as AuditEntry[]
    },

    async listActivities(q) {
      // בסביבת עבודה: רק פעולות של המתעניינים שלה. בראשית: מתעניינים בלי סביבה, ועוד פעולות כלליות (בלי מתעניין)
      const scoped = !q.contactId && !!ws
      const build = (general: boolean) => {
        let qb = general
          ? sb.from('activities').select('*, contacts(full_name, phone, status_id, workspace_id)').is('deleted_at', null).is('contact_id', null)
          : sb.from('activities').select(scoped ? '*, contacts!inner(full_name, phone, status_id, workspace_id)' : '*, contacts(full_name, phone, status_id, workspace_id)').is('deleted_at', null)
        if (scoped && !general) qb = ws === 'main' ? qb.is('contacts.workspace_id', null) : qb.eq('contacts.workspace_id', ws)
        if (q.contactId) qb = qb.eq('contact_id', q.contactId)
        // משימה או פגישה מופיעה גם אצל המשתתפים הנוספים שלה
        if (q.ownerIds?.length) qb = qb.or(`owner_id.in.(${q.ownerIds.join(',')}),participants.ov.{${q.ownerIds.join(',')}}`)
        if (q.kinds?.length) qb = qb.in('kind', q.kinds)
        if (q.status && q.status !== 'all') qb = qb.eq('status', q.status)
        if (q.overdueBefore) qb = qb.lt('start_at', q.overdueBefore)
        else {
          if (q.from) qb = qb.gte('start_at', q.from)
          if (q.to) qb = qb.lte('start_at', q.to)
        }
        return qb.order(q.contactId ? 'created_at' : 'start_at', { ascending: !q.contactId }).limit(500)
      }
      type Row = Activity & { contacts?: { full_name: string; phone: string | null; status_id: string | null; workspace_id?: string | null } | null }
      let rows = check(await build(false)) as unknown as Row[]
      if (scoped && ws === 'main') {
        const gen = check(await build(true)) as unknown as Row[]
        rows = [...rows, ...gen].sort((a, b) => ((a.start_at ?? '') < (b.start_at ?? '') ? -1 : 1)).slice(0, 500)
      }
      return rows.map(({ contacts, ...a }) => ({ ...a, contact_name: contacts?.full_name ?? null, contact_phone: contacts?.phone ?? null, contact_status_id: contacts?.status_id ?? null }))
    },
    async createActivity(input) { return check(await sb.from('activities').insert(input).select().single()) as Activity },
    async updateActivity(id, patch) { check(await sb.from('activities').update(patch).eq('id', id).select('id')) },

    async saveSetting(table, row) {
      const { id, ...rest } = row
      if (table === 'saved_views' && !id) rest.user_id = (await sb.auth.getUser()).data.user?.id
      if (id) check(await sb.from(table).update(rest).eq('id', id).select('id'))
      else check(await sb.from(table).insert(rest).select('id'))
    },
    async deleteSetting(table, id) {
      check(await sb.from(table).update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id'))
    },
    async updateUser(id, patch) { check(await sb.from('users').update(patch).eq('id', id).select('id')) },
    async calendarFeed(rotate = false) {
      const t = check(await sb.rpc('calendar_feed', { p_rotate: rotate })) as string
      return `${url}/functions/v1/calendar?t=${t}`
    },
    async calendarKinds(kinds) { return check(await sb.rpc('calendar_feed_kinds', { p_kinds: kinds ?? null })) as ('meeting' | 'task')[] },
    async updateAccount(patch) {
      const s = await api.getSession()
      if (s.state !== 'ready') return
      check(await sb.from('accounts').update(patch).eq('id', s.account.id).select('id'))
    },

    async listInvites() {
      return check(await sb.from('invites').select('*').is('deleted_at', null).is('accepted_at', null).order('created_at')) as Invite[]
    },
    async createInvite(i) { check(await sb.from('invites').insert({ ...i, email: i.email.trim().toLowerCase() }).select('id')) },
    async deleteInvite(id) { check(await sb.from('invites').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id')) },

    async conversionTimes(from, to, repIds) {
      return (check(await sb.rpc('conversion_times', { p_from: from, p_to: to, p_workspace: ws || null, p_reps: repIds?.length ? repIds : null })) ?? []) as ConvRow[]
    },
    async summary(from, to, repIds) {
      return check(await sb.rpc('dashboard_summary', { p_from: from, p_to: to, p_reps: repIds?.length ? repIds : null, p_workspace: ws })) as Summary
    },
    async report(dim, from, to, repIds) {
      return check(await sb.rpc('leads_report', { p_dim: dim, p_from: from, p_to: to, p_reps: repIds?.length ? repIds : null, p_workspace: ws })) as ReportRow[]
    },
    async listRows<T>(table: string, eq?: Record<string, string>) {
      let qb = sb.from(table).select('*').is('deleted_at', null)
      for (const [k, v] of Object.entries(eq ?? {})) qb = qb.eq(k, v)
      return check(await qb.order('created_at').limit(2000)) as T[]
    },
    async leadsByDay(from, to, projectId) {
      return check(await sb.rpc('leads_by_day', { p_from: from, p_to: to, p_workspace: ws || null }).limit(20000)) as { day: string; media_id: string | null; leads: number }[]
    },
    async contactScores(ids) { return ids.length ? check(await sb.rpc('contact_scores', { p_ids: ids })) as ContactScore[] : [] },
    async deleteContact(id) { check(await sb.rpc('delete_contact', { p_contact: id })) },
    async deleteLeads(ids) { return check(await sb.rpc('delete_leads', { p_ids: ids })) as number },
    async deleteActivity(id) {
      const r = check(await sb.from('activities').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id')) as unknown[]
      if (!r.length) throw new Error(tx('אין הרשאה למחוק את הפעולה הזו. רק מי שיצר אותה, מי שאחראי עליה או מנהל.'))
    },
    async deleteOpportunity(id) {
      const r = check(await sb.from('opportunities').update({ deleted_at: new Date().toISOString(), status: 'cancelled' }).eq('id', id).select('id')) as unknown[]
      if (!r.length) throw new Error(tx('אין הרשאה למחוק את ההזדמנות הזו.'))
    },
    async contactDocs(contactId) {
      return check(await sb.from('documents').select('*').eq('contact_id', contactId).is('deleted_at', null).order('created_at', { ascending: false }).limit(200)) as ContactDoc[]
    },
    async saveContactDoc(d) {
      const { id, ...rest } = d
      if (id) check(await sb.from('documents').update(rest).eq('id', id).select('id'))
      else check(await sb.from('documents').insert(rest).select('id'))
    },
    async importContacts(rows) { return check(await sb.rpc('import_contacts', { p_rows: rows })) as { created: number; duplicates: number; skipped: number } },
    async facebook(action, pageId) {
      const { data, error } = await sb.functions.invoke('facebook', { body: { action, page_id: pageId } })
      if (error) {
        const b = await (error as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(b?.error ?? error.message)
      }
      return data
    },
    async adminUsers(action, body) {
      const { data, error } = await sb.functions.invoke('admin-users', { body: { action, ...body } })
      if (error) {
        const b = await (error as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(b?.error ?? error.message)
      }
      return data
    },
    async wa(action, body = {}) {
      const { data, error } = await sb.functions.invoke('whatsapp', { body: { action, ...body } })
      if (error) {
        const b = await (error as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(b?.error ?? error.message)
      }
      return data
    },
    async waStatus() { return check(await sb.rpc('wa_status')) as WaStatus },
    async listMessages(q) {
      let qb = sb.from('messages').select('*').eq('channel', 'whatsapp').is('deleted_at', null).order('created_at', { ascending: true }).limit(500)
      qb = q.contactId ? qb.eq('contact_id', q.contactId) : qb.eq('chat_id', q.chatId ?? '')
      return check(await qb) as Message[]
    },
    async listChats() { return check(await sb.from('wa_chats').select('*').order('last_at', { ascending: false }).limit(300)) as WaChat[] },
    async linkChat(chatId, contactId) { check(await sb.from('messages').update({ contact_id: contactId }).eq('chat_id', chatId).is('contact_id', null)) },
    async aiAsk(contactId, question, history) {
      const { data, error } = await sb.functions.invoke('ai-summary', { body: { contact_id: contactId, question, history } })
      if (error) {
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(body?.error ?? error.message)
      }
      return data as { answer: string }
    },
    async uploadUnitPlan(accountId, file) {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '')
      const path = `${accountId}/${crypto.randomUUID()}.${ext}`
      const { error } = await sb.storage.from('unit-plans').upload(path, file, { contentType: file.type, upsert: false })
      if (error) throw new Error(error.message)
      return sb.storage.from('unit-plans').getPublicUrl(path).data.publicUrl
    },
    async aiKeyStatus() { return check(await sb.rpc('ai_key_status')) as { configured: boolean; last4?: string | null; updated_at?: string } },
    async setAiKey(key) { return check(await sb.rpc('set_ai_key', { p_key: key ?? '' })) as { configured: boolean; last4?: string | null } },
    async aiSummary(contactId) {
      const { data, error } = await sb.functions.invoke('ai-summary', { body: { contact_id: contactId } })
      if (error) {
        // הודעת השגיאה מהפונקציה נמצאת בגוף התשובה
        const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
        throw new Error(body?.error ?? error.message)
      }
      return data as { summary: string; next_step: string; at: string }
    },
    async createInterfaceKey(interfaceId) {
      const key = check(await sb.rpc('create_interface_key', { p_interface: interfaceId })) as string
      return { key, url: `${url}/functions/v1/leads?key=${key}` }
    },
    async auditLog(from, to) {
      return check(await sb.from('audit_log').select('*').gte('created_at', from).lte('created_at', to).order('created_at', { ascending: false }).limit(500)) as (AuditEntry & { contact_id: string | null })[]
    },
    async segment(f) {
      const out: SegmentRow[] = []
      for (let from = 0; from < 10000; from += 1000) {   // ה-API מחזיר עד 1000 שורות בקריאה
        const page = check(await sb.rpc('contact_segment', { p: { ...f, workspace: ws } }).range(from, from + 999)) as SegmentRow[]
        out.push(...page); if (page.length < 1000) break
      }
      return out
    },
    async listOpportunities(q) {
      let qb = sb.from('opportunities_view').select('*')
      // מי מחזיק יחידה במלאי: לכל סביבות העבודה, כי היחידה שייכת לפרויקט ולא לסביבה
      if (!q.contactId && !q.unitIds) qb = inWs(qb, 'contact_workspace_id')
      if (q.unitIds) qb = qb.in('unit_id', q.unitIds.length ? q.unitIds : ['00000000-0000-0000-0000-000000000000'])
      if (q.status) qb = qb.eq('status', q.status)
      if (q.ownerIds?.length) qb = qb.in('owner_id', q.ownerIds)
      if (q.contactId) qb = qb.eq('contact_id', q.contactId)
      return check(await qb.order('created_at', { ascending: false }).limit(1000)) as Opportunity[]
    },

    async listShareLinks(projectId) {
      const rows = check(await sb.from('share_links').select('*, contact:contacts(full_name)').eq('project_id', projectId).is('deleted_at', null).order('created_at', { ascending: false })) as (ShareLink & { contact?: { full_name: string } | null })[]
      return rows.map(({ contact, ...r }) => ({ ...r, contact_name: contact?.full_name ?? null }))
    },
    async createShareLink(l) { return check(await sb.from('share_links').insert(l).select().single()) as ShareLink },
    async revokeShareLink(id) { check(await sb.from('share_links').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id')) },
    async shareView(token) { return check(await sb.rpc('share_view', { p_token: token })) as SharePayload | null },
    async shareRequest(token, unitId, note) { return check(await sb.rpc('share_request', { p_token: token, p_unit: unitId, p_note: note ?? null })) as boolean },

    subscribe(cb) {
      const ch = sb.channel('crm-live')
      for (const table of ['leads', 'activities', 'contacts', 'messages'] as const) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table }, (p) => {
          if (p.eventType === 'INSERT' || p.eventType === 'UPDATE') cb(table, p.eventType)
        })
      }
      ch.subscribe()
      return () => { sb.removeChannel(ch) }
    },
  }
  return api
}

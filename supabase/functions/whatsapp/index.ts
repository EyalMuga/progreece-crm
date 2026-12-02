// וואטסאפ בתוך המערכת: המספר של החברה ומספר אישי לכל איש מכירות, כל אחד מכשיר מקושר (סריקת QR כמו WhatsApp Web)
// בשרת הוואטסאפ שלנו (wa-bridge), שמדבר בפרוטוקול של GREEN-API.
//
// פעולות מהאפליקציה (POST עם טוקן המשתמש): status, connect, connect_mine, qr, logout, disconnect, settings, send, history, sync_all, read
//   connection_id בגוף הבקשה בוחר מספר; בלי connection_id: המספר של החברה.
// Webhook מהשרת:  POST ?hook=1&a=<account_id>&c=<connection_id>  עם Authorization: Bearer <hook_token>
//
// פריסה: supabase functions deploy whatsapp --no-verify-jwt  (הפונקציה בודקת את המשתמש בעצמה; ה-webhook נבדק לפי hook_token)
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

type Conn = { id: string; account_id: string; user_id: string | null; label: string | null; api_url: string; id_instance: string; api_token: string; hook_token: string; phone: string | null; state: string | null; new_chat_as_lead: boolean }

const UNAVAILABLE = 'שרת הוואטסאפ לא זמין כרגע. בודקים שהמחשב במשרד דלוק ושחלון "שרת הוואטסאפ של אבלון" פתוח, ומנסים שוב בעוד דקה.'
async function green(c: Conn, method: string, body?: unknown) {
  const base = c.api_url.replace(/\/+$/, '')
  // שגיאת רשת: הודעה בלי הכתובת המלאה, כי היא כוללת את סיסמת השרת
  const r = await fetch(`${base}/waInstance${c.id_instance}/${method}/${c.api_token}`, body === undefined
    ? { method: 'GET' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .catch(() => { throw new Error(UNAVAILABLE) })
  const text = await r.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  // הכתובת של השרת לא עונה (המחשב כבוי או ישן, או שהכתובת התחלפה ועוד לא עודכנה)
  if (!r.ok && ([502, 503, 504, 521, 522, 523, 530].includes(r.status) || /^\s*<!doctype html|^\s*<html/i.test(text)))
    throw new Error(UNAVAILABLE)
  if (!r.ok) throw new Error(`WhatsApp ${method}: ${r.status} ${typeof data === 'string' ? data.slice(0, 200) : JSON.stringify(data).slice(0, 200)}`)
  return data as Record<string, unknown> | null
}
const hookUrl = (c: Conn) => `${URL_}/functions/v1/whatsapp?hook=1&a=${c.account_id}&c=${c.id}`
async function setHook(c: Conn) {
  await green(c, 'setSettings', {
    webhookUrl: hookUrl(c), webhookUrlToken: `Bearer ${c.hook_token}`,
    incomingWebhook: 'yes', outgoingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes',
    delaySendMessagesMilliseconds: 1000, markIncomingMessagesReaded: 'no',
  })
}

const phoneOf = (chatId: string) => '+' + chatId.split('@')[0].replace(/\D/g, '')
const chatOf = (e164: string) => e164.replace(/\D/g, '') + '@c.us'

const mediaLabel: Record<string, string> = { imageMessage: 'image', videoMessage: 'video', documentMessage: 'document', audioMessage: 'audio', locationMessage: 'location', contactMessage: 'contact', stickerMessage: 'image' }
// טקסט ומדיה מתוך הודעה (פורמט ה-webhook)
function parseWebhookMessage(md: Record<string, any> = {}) {
  const t = md.typeMessage as string
  const file = md.fileMessageData ?? {}
  const text = md.textMessageData?.textMessage ?? md.extendedTextMessageData?.text ?? file.caption
    ?? (t === 'locationMessage' ? `מיקום: ${md.locationMessageData?.latitude},${md.locationMessageData?.longitude}` : null)
    ?? (t === 'contactMessage' ? `איש קשר: ${md.contactMessageData?.displayName ?? ''}` : null)
    ?? (t === 'pollMessage' ? `סקר: ${md.pollMessageData?.name ?? ''}` : null)
  return { text: text ?? null, media_type: mediaLabel[t] ?? null, media_url: file.downloadUrl ?? null, file_name: file.fileName ?? null }
}
// אותו דבר מפורמט getChatHistory
function parseHistory(m: Record<string, any>) {
  const t = m.typeMessage as string
  const text = m.textMessage ?? m.extendedTextMessage?.text ?? m.caption
    ?? (t === 'locationMessage' ? `מיקום: ${m.location?.latitude ?? ''},${m.location?.longitude ?? ''}` : null)
  return { text: text ?? null, media_type: mediaLabel[t] ?? null, media_url: m.downloadUrl ?? null, file_name: m.fileName ?? null }
}
// הודעות מההיסטוריה של מספר אחד => שורות לטבלת messages
function historyRows(c: Conn, chatId: string, contactId: string | null, list: Record<string, any>[] | null, readAt: string) {
  return (Array.isArray(list) ? list : []).map((m) => {
    const p = parseHistory(m)
    return {
      account_id: c.account_id, contact_id: contactId, channel: 'whatsapp', direction: m.type === 'incoming' ? 'in' : 'out',
      body: p.text, media_url: p.media_url, media_type: p.media_type, file_name: p.file_name,
      sender_kind: m.type === 'incoming' ? 'contact' : 'user', sender_name: m.type === 'incoming' ? (m.senderName ?? null) : null,
      chat_id: chatId, phone_e164: phoneOf(chatId), external_id: m.idMessage, delivery_status: m.type === 'incoming' ? null : (m.statusMessage ?? 'sent'),
      read_at: readAt, created_at: new Date((m.timestamp ?? Date.now() / 1000) * 1000).toISOString(), wa_connection_id: c.id,
    }
  }).filter((r) => r.external_id && (r.body || r.media_type))
}

async function contactByPhone(account: string, e164: string) {
  const { data } = await admin.from('contacts').select('id').eq('account_id', account).eq('phone_e164', e164).is('deleted_at', null).order('created_at').limit(1).maybeSingle()
  return data?.id as string | undefined
}

// ── Webhook ──
async function webhook(req: Request, url: URL) {
  const account = url.searchParams.get('a') ?? ''
  const cid = url.searchParams.get('c')
  // חיבורים ישנים (לפני מספרים אישיים) שולחים בלי c: המספר של החברה
  const q = admin.from('wa_connections').select('*').eq('account_id', account)
  const { data: conn } = await (cid ? q.eq('id', cid) : q.is('user_id', null)).maybeSingle() as { data: Conn | null }
  const auth = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!conn || !auth || auth !== conn.hook_token) return json({ error: 'unauthorized' }, 401)
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const type = b.typeWebhook as string

  // השרת פתח כתובת חיצונית חדשה (tunnel): מעדכנים את כל המספרים שרצים עליו
  if (type === 'bridgeUrl') {
    const u = String(b.url ?? '').replace(/\/+$/, '')
    if (!/^https:\/\/[a-z0-9.-]+$/i.test(u)) return json({ error: 'bad url' }, 400)
    await admin.from('wa_connections').update({ api_url: u, updated_at: new Date().toISOString() }).eq('account_id', account).eq('api_token', conn.api_token)
    return json({ ok: true })
  }
  if (type === 'stateInstanceChanged') {
    await admin.from('wa_connections').update({ state: b.stateInstance, updated_at: new Date().toISOString() }).eq('id', conn.id)
    return json({ ok: true })
  }
  if (type === 'outgoingMessageStatus') {
    if (b.idMessage) await admin.from('messages').update({ delivery_status: b.status }).eq('account_id', account).eq('external_id', b.idMessage)
    return json({ ok: true })
  }
  if (!['incomingMessageReceived', 'outgoingMessageReceived', 'outgoingAPIMessageReceived'].includes(type)) return json({ ok: true, ignored: type })

  const chatId = b.senderData?.chatId as string | undefined
  if (!chatId || !chatId.endsWith('@c.us')) return json({ ok: true, ignored: 'not a private chat' })   // קבוצות וסטטוסים לא נכנסים
  const incoming = type === 'incomingMessageReceived'
  const e164 = phoneOf(chatId)
  const msg = parseWebhookMessage(b.messageData)
  let contactId = await contactByPhone(account, e164)

  // מספר חדש שכותב: נפתח כליד מוואטסאפ, עם שיוך נציג ומשימת טיפול. למספר אישי: הליד של בעל המספר.
  if (!contactId && incoming && conn.new_chat_as_lead) {
    const { data } = await admin.rpc('ingest_lead', { p_account: account, payload: {
      name: b.senderData?.senderName || b.senderData?.chatName || e164, phone: e164, media: 'WhatsApp', content: msg.text ?? undefined,
      idempotency_key: `wa_${b.idMessage}`, ...(conn.user_id ? { rep_id: conn.user_id } : {}),
    } })
    contactId = (data as { contact_id?: string } | null)?.contact_id
  }

  const { error } = await admin.from('messages').insert({
    account_id: account, contact_id: contactId ?? null, channel: 'whatsapp', direction: incoming ? 'in' : 'out',
    body: msg.text, media_url: msg.media_url, media_type: msg.media_type, file_name: msg.file_name,
    sender_kind: incoming ? 'contact' : 'user', sender_name: incoming ? (b.senderData?.senderName ?? null) : (type === 'outgoingMessageReceived' ? 'מהטלפון' : null),
    chat_id: chatId, phone_e164: e164, external_id: b.idMessage ?? null, delivery_status: incoming ? null : 'sent',
    created_at: b.timestamp ? new Date(b.timestamp * 1000).toISOString() : new Date().toISOString(), wa_connection_id: conn.id,
  })
  if (error && error.code !== '23505') return json({ error: error.message }, 500)   // 23505 = כבר נשמרה (נשלחה מהמערכת)
  return json({ ok: true })
}

// ── הודעה אוטומטית לליד חדש ──
// נקרא מפונקציית הלידים מיד אחרי שליד נקלט (?auto=1, עם מפתח השירות). ההגדרות בחשבון: settings.auto_whatsapp
type AutoWa = { on?: boolean; text?: string; returning?: boolean; workspaces?: string[] }
const fill = (t: string, v: Record<string, string>) => t.replace(/\{(שם פרטי|שם מלא|שם|פרויקט|נציג|חברה)\}/g, (_m, k: string) => v[k] ?? '').replace(/[ \t]{2,}/g, ' ').replace(/ ([,.!?])/g, '$1')
async function autoMessage(req: Request) {
  if (req.headers.get('x-internal') !== Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) return json({ error: 'unauthorized' }, 401)
  const { lead_id } = await req.json().catch(() => ({})) as { lead_id?: string }
  const { data: lead } = await admin.from('leads').select('id, account_id, contact_id, project_id, rep_id, media_id, is_returning').eq('id', lead_id ?? '').maybeSingle()
  if (!lead?.contact_id) return json({ skipped: 'no lead' })
  const { data: acc } = await admin.from('accounts').select('name, settings').eq('id', lead.account_id).single()
  const cfg = ((acc?.settings ?? {}) as { auto_whatsapp?: AutoWa }).auto_whatsapp ?? {}
  if (!cfg.on || !cfg.text?.trim()) return json({ skipped: 'off' })
  if (lead.is_returning && !cfg.returning) return json({ skipped: 'returning' })
  const { data: c } = await admin.from('contacts').select('id, first_name, full_name, phone_e164, workspace_id, owner_id, is_blocked, consent_whatsapp, not_relevant').eq('id', lead.contact_id).single()
  if (!c?.phone_e164 || c.is_blocked || c.consent_whatsapp === false || c.not_relevant) return json({ skipped: 'contact' })
  const ws = cfg.workspaces?.length ? cfg.workspaces : ['main']
  if (!ws.includes(c.workspace_id ?? 'main')) return json({ skipped: 'workspace' })
  // ליד שהגיע מוואטסאפ כבר כתב לנו: לא שולחים לו הודעה אוטומטית
  if (lead.media_id) {
    const { data: m } = await admin.from('media_sources').select('name, name_en').eq('id', lead.media_id).maybeSingle()
    if (/whatsapp|וואטסאפ/i.test(`${m?.name ?? ''} ${m?.name_en ?? ''}`)) return json({ skipped: 'whatsapp lead' })
  }
  const { data: conn } = await admin.from('wa_connections').select('*').eq('account_id', lead.account_id).is('user_id', null).maybeSingle() as { data: Conn | null }
  if (!conn || conn.state !== 'authorized') return json({ skipped: 'not connected' })
  // לא שולחים פעמיים: כבר נשלחה הודעה למספר הזה ב-24 השעות האחרונות
  const since = new Date(Date.now() - 24 * 36e5).toISOString()
  const { count } = await admin.from('messages').select('id', { count: 'exact', head: true }).eq('account_id', lead.account_id).eq('phone_e164', c.phone_e164).eq('direction', 'out').gte('created_at', since)
  if (count) return json({ skipped: 'recently messaged' })
  const [{ data: pr }, { data: rep }] = await Promise.all([
    lead.project_id ? admin.from('projects').select('name').eq('id', lead.project_id).maybeSingle() : Promise.resolve({ data: null }),
    admin.from('users').select('full_name').eq('id', lead.rep_id ?? c.owner_id ?? '00000000-0000-0000-0000-000000000000').maybeSingle(),
  ])
  const first = (c.first_name || c.full_name || '').trim().split(/\s+/)[0] ?? ''
  const text = fill(cfg.text, { 'שם פרטי': first, 'שם': first, 'שם מלא': c.full_name ?? '', 'פרויקט': pr?.name ?? '', 'נציג': (rep?.full_name ?? '').split(/\s+/)[0] ?? '', 'חברה': acc?.name ?? '' }).trim()
  const chatId = chatOf(c.phone_e164)
  const r = await green(conn, 'sendMessage', { chatId, message: text })
  await admin.from('messages').insert({
    account_id: lead.account_id, contact_id: c.id, channel: 'whatsapp', direction: 'out', body: text, sender_kind: 'system', sender_name: 'הודעה אוטומטית',
    chat_id: chatId, phone_e164: c.phone_e164, external_id: (r?.idMessage as string) ?? null, delivery_status: 'sent', wa_connection_id: conn.id,
  })
  // ביומן של המתעניין, בלי לסמן את הליד כמטופל
  await admin.from('activities').insert({ account_id: lead.account_id, contact_id: c.id, kind: 'whatsapp', subject: 'הודעת וואטסאפ אוטומטית', body: text.slice(0, 500), status: 'done', owner_id: lead.rep_id ?? c.owner_id, custom: { auto: 'true', auto_wa_lead: lead.id } })
  return json({ sent: true })
}

// ── פעולות מהאפליקציה ──
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405)
  const url = new URL(req.url)
  if (url.searchParams.get('hook')) return webhook(req, url)
  if (url.searchParams.get('auto')) return autoMessage(req).catch((e) => json({ error: e instanceof Error ? e.message.split('/waInstance')[0] : 'error' }, 502))

  const authz = req.headers.get('Authorization') ?? ''
  const userSb = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authz } } })
  const { data: au } = await userSb.auth.getUser(authz.replace(/^Bearer\s+/i, ''))
  if (!au?.user) return json({ error: 'צריך להתחבר' }, 401)
  const { data: me } = await admin.from('users').select('id, account_id, role, is_active').eq('id', au.user.id).is('deleted_at', null).maybeSingle()
  if (!me?.is_active) return json({ error: 'אין הרשאה' }, 403)
  const isAdmin = me.role === 'admin'
  const body = await req.json().catch(() => ({})) as Record<string, any>

  const { data: all } = await admin.from('wa_connections').select('*').eq('account_id', me.account_id) as { data: Conn[] | null }
  const conns = all ?? []
  const company = conns.find((c) => !c.user_id) ?? null
  const mine = conns.find((c) => c.user_id === me.id) ?? null
  // המספר שהפעולה עליו: לפי connection_id, אחרת המספר של החברה
  const conn = body.connection_id ? conns.find((c) => c.id === body.connection_id) ?? null : company
  if (body.connection_id && !conn) return json({ error: 'המספר לא נמצא' }, 404)
  // מי מנהל מספר: אדמין את כולם, ואיש מכירות את המספר האישי שלו
  const canManage = (c: Conn | null): c is Conn => !!c && (isAdmin || c.user_id === me.id)

  try {
    switch (body.action) {
      case 'connect': {
        // המספר של החברה: כתובת השרת והסיסמה שלו (אדמין בלבד)
        if (!isAdmin) return json({ error: 'רק אדמין מחבר את הוואטסאפ של החברה' }, 403)
        const id = String(body.id_instance ?? '').trim() || '1', token = String(body.api_token ?? '').trim()
        const apiUrl = String(body.api_url ?? '').trim() || 'https://api.green-api.com'
        if (!/^\d+$/.test(id) || token.length < 10 || !/^https:\/\/[a-z0-9.-]+$/i.test(apiUrl.replace(/\/+$/, ''))) return json({ error: 'חסרים כתובת שרת וסיסמה תקינים' }, 400)
        const row = { account_id: me.account_id, id_instance: id, api_token: token, api_url: apiUrl, connected_by: me.id, updated_at: new Date().toISOString() }
        const { data: saved, error } = company
          ? await admin.from('wa_connections').update(row).eq('id', company.id).select('*').single()
          : await admin.from('wa_connections').insert(row).select('*').single()
        if (error) throw new Error(error.message)
        const c = saved as Conn
        await setHook(c)
        // המספרים האישיים יושבים באותו שרת: מעדכנים גם להם כתובת וסיסמה
        for (const p of conns.filter((x) => x.user_id)) {
          await admin.from('wa_connections').update({ api_url: apiUrl, api_token: token }).eq('id', p.id)
          await setHook({ ...p, api_url: apiUrl, api_token: token }).catch(() => undefined)
        }
        const st = await green(c, 'getStateInstance')
        await admin.from('wa_connections').update({ state: st?.stateInstance ?? null }).eq('id', c.id)
        return json({ configured: true, state: st?.stateInstance ?? null, connection_id: c.id })
      }
      case 'connect_mine': {
        // המספר האישי של המשתמש, באותו שרת של המספר של החברה
        if (!company) return json({ error: 'קודם אדמין מחבר את הוואטסאפ של החברה (הגדרות ← וואטסאפ)' }, 400)
        let c = mine
        if (!c) {
          let inst = ''
          for (let i = 0; i < 5 && (!inst || conns.some((x) => x.id_instance === inst)); i++) inst = String(100000 + Math.floor(Math.random() * 899999))
          const { data: saved, error } = await admin.from('wa_connections').insert({
            account_id: me.account_id, user_id: me.id, id_instance: inst, api_url: company.api_url, api_token: company.api_token,
            connected_by: me.id, new_chat_as_lead: true,
          }).select('*').single()
          if (error) throw new Error(error.message)
          c = saved as Conn
        }
        await setHook(c)
        const st = await green(c, 'getStateInstance')
        await admin.from('wa_connections').update({ state: st?.stateInstance ?? null, updated_at: new Date().toISOString() }).eq('id', c.id)
        return json({ configured: true, state: st?.stateInstance ?? null, connection_id: c.id })
      }
      case 'status': {
        if (!conn) return json({ configured: false })
        const st = await green(conn, 'getStateInstance')
        let phone = conn.phone
        if (st?.stateInstance === 'authorized' && !phone) {
          const s = await green(conn, 'getWaSettings').catch(() => null)
          phone = (s?.phone as string) ?? null
        }
        await admin.from('wa_connections').update({ state: st?.stateInstance ?? null, phone, updated_at: new Date().toISOString() }).eq('id', conn.id)
        return json({ configured: true, state: st?.stateInstance ?? null, phone, id_instance: conn.id_instance, new_chat_as_lead: conn.new_chat_as_lead, connection_id: conn.id, user_id: conn.user_id })
      }
      case 'qr': {
        if (!conn) return json({ error: 'קודם מחברים את השרת' }, 400)
        if (!canManage(conn)) return json({ error: 'אפשר לסרוק רק את המספר שלך' }, 403)
        const q = await green(conn, 'qr')
        return json({ type: q?.type, message: q?.message })   // type: qrCode (message = PNG ב-base64) / alreadyLogged / error
      }
      case 'logout': {
        if (!canManage(conn)) return json({ error: 'אין הרשאה למספר הזה' }, 403)
        await green(conn, 'logout')
        await admin.from('wa_connections').update({ state: 'notAuthorized', phone: null }).eq('id', conn.id)
        return json({ ok: true })
      }
      case 'disconnect': {
        if (!canManage(conn)) return json({ error: 'אין הרשאה למספר הזה' }, 403)
        if (conn.user_id) await green(conn, 'logout').catch(() => undefined)   // מספר אישי: מנתקים גם את המכשיר המקושר
        await admin.from('wa_connections').delete().eq('id', conn.id)
        return json({ ok: true })
      }
      case 'settings': {
        if (!canManage(conn)) return json({ error: 'אין הרשאה למספר הזה' }, 403)
        const patch: Record<string, unknown> = {}
        if (body.new_chat_as_lead !== undefined) patch.new_chat_as_lead = !!body.new_chat_as_lead
        if (body.label !== undefined) patch.label = String(body.label ?? '').trim().slice(0, 60) || null
        await admin.from('wa_connections').update(patch).eq('id', conn.id)
        return json({ ok: true })
      }
      case 'send': {
        // מאיזה מספר: מה שנבחר, אחרת המספר של החברה, אחרת המספר שלי
        const sender = body.connection_id ? conn : [company, mine].find((c) => c?.state === 'authorized') ?? company ?? mine
        if (!sender) return json({ error: 'הוואטסאפ לא מחובר. מחברים בהגדרות ← וואטסאפ.' }, 400)
        const text = String(body.text ?? '').trim()
        if (!text) return json({ error: 'הודעה ריקה' }, 400)
        let contactId: string | null = body.contact_id ?? null, chatId: string | null = body.chat_id ?? null
        if (contactId) {
          // הרשאה לכרטיס נבדקת עם טוקן המשתמש
          const { data: c } = await userSb.from('contacts').select('id, phone_e164').eq('id', contactId).maybeSingle()
          if (!c) return json({ error: 'אין הרשאה למתעניין הזה' }, 403)
          if (!c.phone_e164) return json({ error: 'למתעניין אין מספר טלפון' }, 400)
          chatId = chatOf(c.phone_e164)
        } else if (chatId) {
          const { data: seen } = await userSb.from('messages').select('id, contact_id').eq('chat_id', chatId).limit(1).maybeSingle()
          if (!seen) return json({ error: 'אין הרשאה לשיחה הזו' }, 403)
          contactId = seen.contact_id ?? null
        } else return json({ error: 'חסר נמען' }, 400)
        const r = await green(sender, 'sendMessage', { chatId, message: text })
        const idMessage = r?.idMessage as string | undefined
        const { data: row, error } = await admin.from('messages').insert({
          account_id: me.account_id, contact_id: contactId, channel: 'whatsapp', direction: 'out', body: text, sender_kind: 'user', sender_id: me.id,
          chat_id: chatId, phone_e164: phoneOf(chatId!), external_id: idMessage ?? null, delivery_status: 'sent', created_by: me.id, wa_connection_id: sender.id,
        }).select('*').single()
        if (error && error.code !== '23505') throw new Error(error.message)
        // מענה ראשון למתעניין שיש לו ליד שלא טופל: נרשם כטיפול בליד
        if (contactId) {
          const { count } = await admin.from('leads').select('id', { count: 'exact', head: true }).eq('contact_id', contactId).eq('status', 'new').is('deleted_at', null)
          if (count) await admin.from('activities').insert({ account_id: me.account_id, contact_id: contactId, kind: 'whatsapp', subject: 'מענה בוואטסאפ', body: text.slice(0, 500), status: 'done', owner_id: me.id, created_by: me.id })
        }
        return json({ ok: true, message: row })
      }
      case 'history': {
        // טעינת ההיסטוריה של שיחה מכל המספרים המחוברים, בפעם הראשונה שפותחים אותה במערכת
        let contactId: string | null = body.contact_id ?? null, chatId: string | null = body.chat_id ?? null
        if (contactId) {
          const { data: c } = await userSb.from('contacts').select('id, phone_e164').eq('id', contactId).maybeSingle()
          if (!c?.phone_e164) return json({ imported: 0 })
          chatId = chatOf(c.phone_e164)
        } else if (chatId) {
          const { data: seen } = await userSb.from('messages').select('contact_id').eq('chat_id', chatId).limit(1).maybeSingle()
          if (!seen) return json({ error: 'אין הרשאה לשיחה הזו' }, 403)
          contactId = seen.contact_id ?? null
        } else return json({ imported: 0 })
        let imported = 0
        const now = new Date().toISOString()
        for (const c of conns.filter((x) => x.state === 'authorized')) {
          const list = await green(c, 'getChatHistory', { chatId, count: Math.min(Number(body.count) || 100, 300) }).catch(() => null) as unknown as Record<string, any>[] | null
          const rows = historyRows(c, chatId!, contactId, list, now)
          if (!rows.length) continue
          const { error } = await admin.from('messages').upsert(rows, { onConflict: 'account_id,external_id', ignoreDuplicates: true })
          if (error) throw new Error(error.message)
          imported += rows.length
        }
        return json({ imported })
      }
      case 'sync_all': {
        // כל השיחות מהטלפון של מספר אחד אל ה-CRM, במנות (הלקוח קורא שוב עם next עד done). לידים לא נפתחים מהיסטוריה.
        if (!conn) return json({ error: 'הוואטסאפ לא מחובר' }, 400)
        if (!canManage(conn)) return json({ error: 'אפשר לסנכרן רק את המספר שלך' }, 403)
        const chats = ((await green(conn, 'getChats')) as unknown as { id: string }[] | null ?? []).filter((c) => c?.id?.endsWith('@c.us'))
        const offset = Math.max(0, Number(body.offset) || 0), size = 20
        const part = chats.slice(offset, offset + size)
        const phones = part.map((c) => phoneOf(c.id))
        const { data: cs } = phones.length ? await admin.from('contacts').select('id, phone_e164').eq('account_id', me.account_id).in('phone_e164', phones).is('deleted_at', null).order('created_at') : { data: [] }
        const byPhone = new Map<string, string>()
        for (const c of cs ?? []) if (!byPhone.has(c.phone_e164)) byPhone.set(c.phone_e164, c.id)
        const now = new Date().toISOString()
        let imported = 0
        for (const c of part) {
          const list = await green(conn, 'getChatHistory', { chatId: c.id, count: 500 }) as unknown as Record<string, any>[] | null
          const rows = historyRows(conn, c.id, byPhone.get(phoneOf(c.id)) ?? null, list, now)
          if (!rows.length) continue
          const { error } = await admin.from('messages').upsert(rows, { onConflict: 'account_id,external_id', ignoreDuplicates: true })
          if (error) throw new Error(error.message)
          imported += rows.length
        }
        const next = offset + part.length
        return json({ imported, next, total: chats.length, done: next >= chats.length })
      }
      case 'read': {
        const q = userSb.from('messages').update({ read_at: new Date().toISOString() }).eq('direction', 'in').is('read_at', null)
        const { error } = body.contact_id ? await q.eq('contact_id', body.contact_id) : await q.eq('chat_id', String(body.chat_id ?? ''))
        if (error) throw new Error(error.message)
        return json({ ok: true })
      }
      default: return json({ error: 'unknown action' }, 400)
    }
  } catch (e) {
    // לעולם לא מחזירים את סיסמת השרת בהודעת שגיאה
    const msg = (e instanceof Error ? e.message : String(e)).split(conn?.api_token || '\u0000').join('***').split(String(body.api_token || '\u0000')).join('***')
    return json({ error: msg }, 502)
  }
})

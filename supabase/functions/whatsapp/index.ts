// וואטסאפ בתוך המערכת, דרך GREEN-API (המספר מחובר כמכשיר מקושר, בסריקת QR כמו WhatsApp Web).
//
// פעולות מהאפליקציה (POST עם טוקן המשתמש): status, connect, qr, logout, disconnect, settings, send, history, sync_all, read
// Webhook מ-GREEN-API:  POST ?hook=1&a=<account_id>  עם Authorization: Bearer <hook_token>
//
// פריסה: supabase functions deploy whatsapp --no-verify-jwt  (הפונקציה בודקת את המשתמש בעצמה; ה-webhook נבדק לפי hook_token)
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

type Conn = { account_id: string; api_url: string; id_instance: string; api_token: string; hook_token: string; phone: string | null; state: string | null; new_chat_as_lead: boolean }

async function green(c: Conn, method: string, body?: unknown) {
  const base = c.api_url.replace(/\/+$/, '')
  const r = await fetch(`${base}/waInstance${c.id_instance}/${method}/${c.api_token}`, body === undefined
    ? { method: 'GET' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const text = await r.text()
  let data: unknown = null
  try { data = text ? JSON.parse(text) : null } catch { data = text }
  if (!r.ok) throw new Error(`GREEN-API ${method}: ${r.status} ${typeof data === 'string' ? data.slice(0, 200) : JSON.stringify(data).slice(0, 200)}`)
  return data as Record<string, unknown> | null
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

async function contactByPhone(account: string, e164: string) {
  const { data } = await admin.from('contacts').select('id').eq('account_id', account).eq('phone_e164', e164).is('deleted_at', null).order('created_at').limit(1).maybeSingle()
  return data?.id as string | undefined
}

// ── Webhook ──
async function webhook(req: Request, url: URL) {
  const account = url.searchParams.get('a') ?? ''
  const { data: conn } = await admin.from('wa_connections').select('*').eq('account_id', account).maybeSingle()
  const auth = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!conn || !auth || auth !== conn.hook_token) return json({ error: 'unauthorized' }, 401)
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const type = b.typeWebhook as string

  if (type === 'stateInstanceChanged') {
    await admin.from('wa_connections').update({ state: b.stateInstance, updated_at: new Date().toISOString() }).eq('account_id', account)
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

  // מספר חדש שכותב: נפתח כליד מוואטסאפ, עם שיוך נציג ומשימת טיפול
  if (!contactId && incoming && conn.new_chat_as_lead) {
    const { data } = await admin.rpc('ingest_lead', { p_account: account, payload: {
      name: b.senderData?.senderName || b.senderData?.chatName || e164, phone: e164, media: 'WhatsApp', content: msg.text ?? undefined,
      idempotency_key: `wa_${b.idMessage}`,
    } })
    contactId = (data as { contact_id?: string } | null)?.contact_id
  }

  const { error } = await admin.from('messages').insert({
    account_id: account, contact_id: contactId ?? null, channel: 'whatsapp', direction: incoming ? 'in' : 'out',
    body: msg.text, media_url: msg.media_url, media_type: msg.media_type, file_name: msg.file_name,
    sender_kind: incoming ? 'contact' : 'user', sender_name: incoming ? (b.senderData?.senderName ?? null) : (type === 'outgoingMessageReceived' ? 'מהטלפון' : null),
    chat_id: chatId, phone_e164: e164, external_id: b.idMessage ?? null, delivery_status: incoming ? null : 'sent',
    created_at: b.timestamp ? new Date(b.timestamp * 1000).toISOString() : new Date().toISOString(),
  })
  if (error && error.code !== '23505') return json({ error: error.message }, 500)   // 23505 = כבר נשמרה (נשלחה מהמערכת)
  return json({ ok: true })
}

// ── פעולות מהאפליקציה ──
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405)
  const url = new URL(req.url)
  if (url.searchParams.get('hook')) return webhook(req, url)

  const authz = req.headers.get('Authorization') ?? ''
  const userSb = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authz } } })
  const { data: au } = await userSb.auth.getUser(authz.replace(/^Bearer\s+/i, ''))
  if (!au?.user) return json({ error: 'צריך להתחבר' }, 401)
  const { data: me } = await admin.from('users').select('id, account_id, role, is_active').eq('id', au.user.id).is('deleted_at', null).maybeSingle()
  if (!me?.is_active) return json({ error: 'אין הרשאה' }, 403)
  const isAdmin = me.role === 'admin'
  const body = await req.json().catch(() => ({})) as Record<string, any>
  const { data: conn } = await admin.from('wa_connections').select('*').eq('account_id', me.account_id).maybeSingle() as { data: Conn | null }

  try {
    switch (body.action) {
      case 'connect': {
        if (!isAdmin) return json({ error: 'רק אדמין מחבר את הוואטסאפ' }, 403)
        const id = String(body.id_instance ?? '').trim(), token = String(body.api_token ?? '').trim()
        const apiUrl = String(body.api_url ?? '').trim() || 'https://api.green-api.com'
        if (!/^\d+$/.test(id) || token.length < 10 || !/^https:\/\/[a-z0-9.-]+$/i.test(apiUrl.replace(/\/+$/, ''))) return json({ error: 'חסרים idInstance, apiTokenInstance או apiUrl תקינים' }, 400)
        const { data: saved, error } = await admin.from('wa_connections').upsert({
          account_id: me.account_id, id_instance: id, api_token: token, api_url: apiUrl, connected_by: me.id, updated_at: new Date().toISOString(),
        }, { onConflict: 'account_id' }).select('*').single()
        if (error) throw new Error(error.message)
        const c = saved as Conn
        // הודעות נכנסות, הודעות שנשלחו מהטלפון ומהמערכת, וסטטוסים, ישירות ל-webhook שלנו
        await green(c, 'setSettings', {
          webhookUrl: `${URL_}/functions/v1/whatsapp?hook=1&a=${me.account_id}`, webhookUrlToken: `Bearer ${c.hook_token}`,
          incomingWebhook: 'yes', outgoingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'yes', stateWebhook: 'yes',
          delaySendMessagesMilliseconds: 1000, markIncomingMessagesReaded: 'no',
        })
        const st = await green(c, 'getStateInstance')
        await admin.from('wa_connections').update({ state: st?.stateInstance ?? null }).eq('account_id', me.account_id)
        return json({ configured: true, state: st?.stateInstance ?? null })
      }
      case 'status': {
        if (!conn) return json({ configured: false })
        const st = await green(conn, 'getStateInstance')
        let phone = conn.phone
        if (st?.stateInstance === 'authorized' && !phone) {
          const s = await green(conn, 'getWaSettings').catch(() => null)
          phone = (s?.phone as string) ?? null
        }
        await admin.from('wa_connections').update({ state: st?.stateInstance ?? null, phone, updated_at: new Date().toISOString() }).eq('account_id', me.account_id)
        return json({ configured: true, state: st?.stateInstance ?? null, phone, id_instance: conn.id_instance, new_chat_as_lead: conn.new_chat_as_lead })
      }
      case 'qr': {
        if (!isAdmin) return json({ error: 'רק אדמין מחבר את הוואטסאפ' }, 403)
        if (!conn) return json({ error: 'קודם מזינים את פרטי החיבור' }, 400)
        const q = await green(conn, 'qr')
        return json({ type: q?.type, message: q?.message })   // type: qrCode (message = PNG ב-base64) / alreadyLogged / error
      }
      case 'logout': {
        if (!isAdmin) return json({ error: 'רק אדמין' }, 403)
        if (conn) { await green(conn, 'logout'); await admin.from('wa_connections').update({ state: 'notAuthorized', phone: null }).eq('account_id', me.account_id) }
        return json({ ok: true })
      }
      case 'disconnect': {
        if (!isAdmin) return json({ error: 'רק אדמין' }, 403)
        await admin.from('wa_connections').delete().eq('account_id', me.account_id)
        return json({ ok: true })
      }
      case 'settings': {
        if (!isAdmin || !conn) return json({ error: 'רק אדמין' }, 403)
        await admin.from('wa_connections').update({ new_chat_as_lead: !!body.new_chat_as_lead }).eq('account_id', me.account_id)
        return json({ ok: true })
      }
      case 'send': {
        if (!conn) return json({ error: 'הוואטסאפ לא מחובר. מחברים בהגדרות ← וואטסאפ.' }, 400)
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
        const r = await green(conn, 'sendMessage', { chatId, message: text })
        const idMessage = r?.idMessage as string | undefined
        const { data: row, error } = await admin.from('messages').insert({
          account_id: me.account_id, contact_id: contactId, channel: 'whatsapp', direction: 'out', body: text, sender_kind: 'user', sender_id: me.id,
          chat_id: chatId, phone_e164: phoneOf(chatId!), external_id: idMessage ?? null, delivery_status: 'sent', created_by: me.id,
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
        // טעינת ההיסטוריה מהטלפון לשיחה, בפעם הראשונה שפותחים אותה במערכת
        if (!conn) return json({ imported: 0 })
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
        const list = await green(conn, 'getChatHistory', { chatId, count: Math.min(Number(body.count) || 100, 300) }) as unknown as Record<string, any>[] | null
        const rows = (Array.isArray(list) ? list : []).map((m) => {
          const p = parseHistory(m)
          return {
            account_id: me.account_id, contact_id: contactId, channel: 'whatsapp', direction: m.type === 'incoming' ? 'in' : 'out',
            body: p.text, media_url: p.media_url, media_type: p.media_type, file_name: p.file_name,
            sender_kind: m.type === 'incoming' ? 'contact' : 'user', sender_name: m.type === 'incoming' ? (m.senderName ?? null) : null,
            chat_id: chatId, phone_e164: phoneOf(chatId!), external_id: m.idMessage, delivery_status: m.type === 'incoming' ? null : (m.statusMessage ?? 'sent'),
            read_at: new Date().toISOString(), created_at: new Date((m.timestamp ?? Date.now() / 1000) * 1000).toISOString(),
          }
        }).filter((r) => r.external_id && (r.body || r.media_type))
        if (rows.length) {
          const { error } = await admin.from('messages').upsert(rows, { onConflict: 'account_id,external_id', ignoreDuplicates: true })
          if (error) throw new Error(error.message)
        }
        return json({ imported: rows.length })
      }
      case 'sync_all': {
        // כל השיחות מהטלפון אל ה-CRM, במנות (הלקוח קורא שוב עם next עד done). לידים לא נפתחים מהיסטוריה.
        if (!isAdmin) return json({ error: 'רק אדמין מסנכרן את ההיסטוריה' }, 403)
        if (!conn) return json({ error: 'הוואטסאפ לא מחובר' }, 400)
        const all = ((await green(conn, 'getChats')) as unknown as { id: string }[] | null ?? []).filter((c) => c?.id?.endsWith('@c.us'))
        const offset = Math.max(0, Number(body.offset) || 0), size = 20
        const part = all.slice(offset, offset + size)
        const phones = part.map((c) => phoneOf(c.id))
        const { data: cs } = phones.length ? await admin.from('contacts').select('id, phone_e164').eq('account_id', me.account_id).in('phone_e164', phones).is('deleted_at', null).order('created_at') : { data: [] }
        const byPhone = new Map<string, string>()
        for (const c of cs ?? []) if (!byPhone.has(c.phone_e164)) byPhone.set(c.phone_e164, c.id)
        const now = new Date().toISOString()
        let imported = 0
        for (const c of part) {
          const list = await green(conn, 'getChatHistory', { chatId: c.id, count: 500 }) as unknown as Record<string, any>[] | null
          const contactId = byPhone.get(phoneOf(c.id)) ?? null
          const rows = (Array.isArray(list) ? list : []).map((m) => {
            const p = parseHistory(m)
            return {
              account_id: me.account_id, contact_id: contactId, channel: 'whatsapp', direction: m.type === 'incoming' ? 'in' : 'out',
              body: p.text, media_url: p.media_url, media_type: p.media_type, file_name: p.file_name,
              sender_kind: m.type === 'incoming' ? 'contact' : 'user', sender_name: m.type === 'incoming' ? (m.senderName ?? null) : null,
              chat_id: c.id, phone_e164: phoneOf(c.id), external_id: m.idMessage, delivery_status: m.type === 'incoming' ? null : (m.statusMessage ?? 'sent'),
              read_at: now, created_at: new Date((m.timestamp ?? Date.now() / 1000) * 1000).toISOString(),
            }
          }).filter((r) => r.external_id && (r.body || r.media_type))
          if (rows.length) {
            const { error } = await admin.from('messages').upsert(rows, { onConflict: 'account_id,external_id', ignoreDuplicates: true })
            if (error) throw new Error(error.message)
            imported += rows.length
          }
        }
        const next = offset + part.length
        return json({ imported, next, total: all.length, done: next >= all.length })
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
    return json({ error: e instanceof Error ? e.message : String(e) }, 502)
  }
})

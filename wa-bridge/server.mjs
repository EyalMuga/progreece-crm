// שרת הוואטסאפ של ה-CRM של פרו גריס.
//
// מתחבר לוואטסאפ כמו WhatsApp Web (מכשיר מקושר בסריקת QR), בדיוק כמו הבוט "נועה", ורץ אצלנו:
// על המחשב במשרד, ואחר כך על שרת בענן. אין צד שלישי באמצע.
//
// ה-CRM מדבר איתו באותן כתובות של GREEN-API (getStateInstance, qr, sendMessage...), כך שאפשר להחליף ספק
// בלי לשנות את המערכת. הודעות נכנסות ויוצאות נשלחות ל-CRM ב-webhook.
//
// הרצה: npm install && npm start   (הגדרות בקובץ .env, ראו .env.example)

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import makeWASocket, { Browsers, DisconnectReason, downloadMediaMessage, fetchLatestBaileysVersion, isJidGroup, jidNormalizedUser, useMultiFileAuthState } from '@whiskeysockets/baileys'
import QRCode from 'qrcode'
import pino from 'pino'

// ── הגדרות ──
loadEnv(path.resolve('.env'))
const PORT = Number(process.env.PORT || 3100)
const TOKEN = process.env.BRIDGE_TOKEN || ''
const DATA = path.resolve(process.env.DATA_DIR || './data')
// בלי PUBLIC_URL (למשל tunnel.bat, שהכתובת שלו מתחלפת): לוקחים את הכתובת שדרכה ה-CRM פנה אלינו בפעם האחרונה
const FIXED_URL = /^https:\/\//.test(process.env.PUBLIC_URL || '') && !/example\.com/.test(process.env.PUBLIC_URL) ? process.env.PUBLIC_URL.replace(/\/+$/, '') : ''
let PUBLIC_URL = FIXED_URL || `http://localhost:${PORT}`
const HISTORY_DAYS = Number(process.env.HISTORY_DAYS || 90)
const MAX_PER_CHAT = 500
if (TOKEN.length < 16) { console.error('חסר BRIDGE_TOKEN (לפחות 16 תווים) בקובץ .env'); process.exit(1) }
for (const d of ['auth', 'chats', 'media']) fs.mkdirSync(path.join(DATA, d), { recursive: true })
const log = pino({ level: process.env.LOG_LEVEL || 'info' })
const waLog = pino({ level: 'warn' })

function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

// הגדרות ה-webhook שה-CRM קובע (setSettings) נשמרות בקובץ
const cfgFile = path.join(DATA, 'config.json')
let cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {}
const saveCfg = () => fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2))

// ── מצב ──
let sock = null
let state = 'starting'       // starting / notAuthorized / authorized
let lastQr = null            // הקוד האחרון לסריקה
let me = null                // המספר המחובר
let stopping = false

// ── אחסון שיחות מקומי (להיסטוריה כשפותחים שיחה ב-CRM) ──
const chatFile = (pn) => path.join(DATA, 'chats', pn.replace(/\D/g, '') + '.json')
function storeMessage(pn, row) {
  const f = chatFile(pn)
  const list = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []
  if (list.some((m) => m.idMessage === row.idMessage)) return false
  list.push(row)
  list.sort((a, b) => a.timestamp - b.timestamp)
  fs.writeFileSync(f, JSON.stringify(list.slice(-MAX_PER_CHAT)))
  return true
}
function updateStored(pn, id, patch) {
  const f = chatFile(pn)
  if (!fs.existsSync(f)) return
  const list = JSON.parse(fs.readFileSync(f, 'utf8'))
  const m = list.find((x) => x.idMessage === id)
  if (m) { Object.assign(m, patch); fs.writeFileSync(f, JSON.stringify(list)) }
}

// ── מזהים: וואטסאפ עובר למזהי LID; ה-CRM צריך מספר טלפון ──
const pnByLid = new Map()
async function phoneJid(jid, alt) {
  if (!jid) return null
  if (jid.endsWith('@s.whatsapp.net')) return jidNormalizedUser(jid)
  if (alt && alt.endsWith('@s.whatsapp.net')) return jidNormalizedUser(alt)
  if (jid.endsWith('@lid')) {
    if (pnByLid.has(jid)) return pnByLid.get(jid)
    const pn = await sock?.signalRepository?.lidMapping?.getPNForLID(jid).catch(() => null)
    if (pn) { const n = jidNormalizedUser(pn); pnByLid.set(jid, n); return n }
  }
  return null
}
const toChatId = (pnJid) => pnJid.split('@')[0].split(':')[0] + '@c.us'
const toWaJid = (chatId) => String(chatId).split('@')[0].replace(/\D/g, '') + '@s.whatsapp.net'

// ── המרת הודעה לפורמט של GREEN-API ──
function unwrap(m) {
  let msg = m.message || {}
  for (let i = 0; i < 4; i++) {
    const inner = msg.ephemeralMessage?.message || msg.viewOnceMessage?.message || msg.viewOnceMessageV2?.message || msg.documentWithCaptionMessage?.message || msg.editedMessage?.message
    if (!inner) break
    msg = inner
  }
  return msg
}
const mediaTypes = { imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio', documentMessage: 'document', stickerMessage: 'sticker' }
async function messageData(m, withMedia) {
  const msg = unwrap(m)
  if (msg.conversation) return { typeMessage: 'textMessage', textMessageData: { textMessage: msg.conversation } }
  if (msg.extendedTextMessage) return { typeMessage: 'extendedTextMessage', extendedTextMessageData: { text: msg.extendedTextMessage.text || '' } }
  if (msg.locationMessage) return { typeMessage: 'locationMessage', locationMessageData: { latitude: msg.locationMessage.degreesLatitude, longitude: msg.locationMessage.degreesLongitude } }
  if (msg.contactMessage) return { typeMessage: 'contactMessage', contactMessageData: { displayName: msg.contactMessage.displayName } }
  for (const [k] of Object.entries(mediaTypes)) {
    const x = msg[k]
    if (!x) continue
    let downloadUrl = null
    if (withMedia) downloadUrl = await saveMedia(m, x).catch((e) => { log.warn({ e: String(e) }, 'media download failed'); return null })
    return { typeMessage: k === 'stickerMessage' ? 'imageMessage' : k, fileMessageData: { downloadUrl, caption: x.caption || '', fileName: x.fileName || null, mimeType: x.mimetype || null } }
  }
  if (msg.reactionMessage || msg.protocolMessage || msg.senderKeyDistributionMessage || msg.pollUpdateMessage) return null   // לא הודעות לשיחה
  return null
}
const sign = (name) => crypto.createHmac('sha256', TOKEN).update(name).digest('hex').slice(0, 32)
async function saveMedia(m, x) {
  const ext = (x.mimetype || '').split('/')[1]?.split(';')[0] || 'bin'
  const name = `${m.key.id}.${ext.replace(/[^a-z0-9]/gi, '')}`
  const f = path.join(DATA, 'media', name)
  if (!fs.existsSync(f)) {
    const buf = await downloadMediaMessage(m, 'buffer', {}, { logger: waLog, reuploadRequest: sock.updateMediaMessage })
    fs.writeFileSync(f, buf)
  }
  return `${PUBLIC_URL}/media/${name}?sig=${sign(name)}`
}

// ── Webhook ל-CRM, עם תור שנשמר בדיסק כדי לא לאבד הודעות אם האינטרנט נופל ──
const outboxFile = path.join(DATA, 'outbox.json')
let outbox = fs.existsSync(outboxFile) ? JSON.parse(fs.readFileSync(outboxFile, 'utf8')) : []
const saveOutbox = () => fs.writeFileSync(outboxFile, JSON.stringify(outbox))
function emit(body) {
  if (!cfg.webhookUrl) return
  outbox.push({ body: { ...body, instanceData: { idInstance: 1, wid: me ? toChatId(me) : null, typeInstance: 'whatsapp' } }, tries: 0 })
  saveOutbox(); void flush()
}
let flushing = false
async function flush() {
  if (flushing || !cfg.webhookUrl) return
  flushing = true
  try {
    while (outbox.length) {
      const item = outbox[0]
      try {
        const r = await fetch(cfg.webhookUrl, { method: 'POST', headers: { 'content-type': 'application/json', ...(cfg.webhookUrlToken ? { authorization: cfg.webhookUrlToken } : {}) }, body: JSON.stringify(item.body), signal: AbortSignal.timeout(15000) })
        if (r.status >= 500 || r.status === 429) throw new Error(`webhook ${r.status}`)
        if (r.status >= 400) log.warn({ status: r.status, type: item.body.typeWebhook }, 'webhook rejected, dropped')
        outbox.shift(); saveOutbox()
      } catch (e) {
        item.tries++
        log.warn({ e: String(e), tries: item.tries }, 'webhook failed, will retry')
        if (item.tries > 50) { outbox.shift(); saveOutbox() }
        break
      }
    }
  } finally { flushing = false }
  if (outbox.length) setTimeout(flush, 10000)
}

// הודעה חיה (נכנסת או יוצאת)
const sentByApi = new Set()
async function onMessage(m, live) {
  const jid = m.key?.remoteJid
  if (!jid || isJidGroup(jid) || jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return
  const pn = await phoneJid(jid, m.key.remoteJidAlt)
  if (!pn) return
  const md = await messageData(m, live)
  if (!md) return
  const ts = Number(m.messageTimestamp?.toNumber?.() ?? m.messageTimestamp ?? Date.now() / 1000)
  const fromMe = !!m.key.fromMe
  const text = md.textMessageData?.textMessage ?? md.extendedTextMessageData?.text ?? md.fileMessageData?.caption ?? null
  const isNew = storeMessage(pn, {
    type: fromMe ? 'outgoing' : 'incoming', idMessage: m.key.id, timestamp: ts, typeMessage: md.typeMessage, chatId: toChatId(pn),
    textMessage: text, downloadUrl: md.fileMessageData?.downloadUrl ?? null, fileName: md.fileMessageData?.fileName ?? null,
    senderName: fromMe ? null : m.pushName ?? null, statusMessage: fromMe ? 'sent' : null,
    location: md.locationMessageData ? { latitude: md.locationMessageData.latitude, longitude: md.locationMessageData.longitude } : undefined,
  })
  if (!live || !isNew) return
  const send = () => emit({
    typeWebhook: fromMe ? (sentByApi.has(m.key.id) ? 'outgoingAPIMessageReceived' : 'outgoingMessageReceived') : 'incomingMessageReceived',
    timestamp: ts, idMessage: m.key.id,
    senderData: { chatId: toChatId(pn), sender: toChatId(fromMe ? me ?? pn : pn), senderName: fromMe ? '' : m.pushName ?? '', chatName: m.pushName ?? '' },
    messageData: md,
  })
  // הודעה שלנו: מחכים רגע כדי לדעת אם נשלחה מה-CRM (ואז היא כבר שמורה שם) או מהטלפון
  if (fromMe) setTimeout(send, 2500); else send()
}

// ── חיבור לוואטסאפ ──
async function connect() {
  const { state: auth, saveCreds } = await useMultiFileAuthState(path.join(DATA, 'auth'))
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))
  sock = makeWASocket({
    version, auth, logger: waLog, browser: Browsers.appropriate('Pro Greece CRM'),
    markOnlineOnConnect: false, syncFullHistory: false,
    shouldSyncHistoryMessage: () => true,
    getMessage: async () => undefined,
  })
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', async (u) => {
    if (u.qr) { lastQr = u.qr; setState('notAuthorized') }
    if (u.connection === 'open') {
      lastQr = null; me = jidNormalizedUser(sock.user?.id); setState('authorized')
      log.info({ me }, 'WhatsApp connected'); void flush()
    }
    if (u.connection === 'close') {
      const code = u.lastDisconnect?.error?.output?.statusCode
      const loggedOut = code === DisconnectReason.loggedOut
      log.warn({ code }, loggedOut ? 'logged out from phone' : 'connection closed, reconnecting')
      me = null
      if (loggedOut) { fs.rmSync(path.join(DATA, 'auth'), { recursive: true, force: true }); fs.mkdirSync(path.join(DATA, 'auth'), { recursive: true }); setState('notAuthorized') }
      else setState('starting')
      if (!stopping) setTimeout(connect, loggedOut ? 1000 : 3000)
    }
  })
  sock.ev.on('messaging-history.set', async ({ messages, lidPnMappings }) => {
    for (const x of lidPnMappings ?? []) if (x?.lid && x?.pn) pnByLid.set(x.lid, jidNormalizedUser(x.pn))
    const since = Date.now() / 1000 - HISTORY_DAYS * 86400
    for (const m of messages) if (Number(m.messageTimestamp ?? 0) >= since) await onMessage(m, false).catch(() => {})
  })
  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    for (const m of messages) await onMessage(m, type === 'notify' || (type === 'append' && m.key.fromMe)).catch((e) => log.warn({ e: String(e) }, 'message failed'))
  })
  sock.ev.on('messages.update', async (updates) => {
    for (const { key, update } of updates) {
      if (!key.fromMe || update.status == null) continue
      const status = update.status >= 4 ? 'read' : update.status === 3 ? 'delivered' : update.status === 2 ? 'sent' : null
      if (!status) continue
      const pn = await phoneJid(key.remoteJid, key.remoteJidAlt)
      if (pn) updateStored(pn, key.id, { statusMessage: status })
      emit({ typeWebhook: 'outgoingMessageStatus', idMessage: key.id, status, timestamp: Math.floor(Date.now() / 1000) })
    }
  })
}
function setState(s) {
  if (s === state) return
  state = s
  emit({ typeWebhook: 'stateInstanceChanged', stateInstance: s, timestamp: Math.floor(Date.now() / 1000) })
}

// ── API בסגנון GREEN-API: /waInstance{id}/{method}/{token} ──
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)) }
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy() }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}) } catch { ok({}) } }) })
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

const methods = {
  async getStateInstance() { return { stateInstance: state } },
  async qr() {
    if (state === 'authorized') return { type: 'alreadyLogged', message: 'instance account already authorized' }
    if (!lastQr) return { type: 'error', message: 'QR עוד לא מוכן, מנסים שוב בעוד רגע' }
    const png = await QRCode.toDataURL(lastQr, { margin: 1, width: 300 })
    return { type: 'qrCode', message: png.replace(/^data:image\/png;base64,/, '') }
  },
  async setSettings(body) {
    if (body.webhookUrl !== undefined) cfg.webhookUrl = body.webhookUrl || null
    if (body.webhookUrlToken !== undefined) cfg.webhookUrlToken = body.webhookUrlToken || null
    saveCfg(); void flush()
    return { saveSettings: true }
  },
  async getSettings() { return { webhookUrl: cfg.webhookUrl ?? '', stateInstance: state } },
  async getWaSettings() { return { phone: me ? me.split('@')[0].split(':')[0] : '', stateInstance: state } },
  async sendMessage(body) {
    if (state !== 'authorized') throw Object.assign(new Error('WhatsApp is not connected'), { code: 409 })
    const text = String(body.message ?? '').trim()
    if (!text || !body.chatId) throw Object.assign(new Error('chatId and message are required'), { code: 400 })
    const jid = toWaJid(body.chatId)
    const [exists] = await sock.onWhatsApp(jid).catch(() => [])
    if (exists && !exists.exists) throw Object.assign(new Error('המספר לא רשום בוואטסאפ'), { code: 400 })
    const r = await sock.sendMessage(jid, { text })
    sentByApi.add(r.key.id)
    return { idMessage: r.key.id }
  },
  // כל השיחות שנשמרו מהטלפון (לסנכרון ההיסטוריה ל-CRM), מהחדשה לישנה
  async getChats() {
    const dir = path.join(DATA, 'chats')
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
      const list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      const last = list[list.length - 1]
      return { id: f.replace(/\.json$/, '') + '@c.us', count: list.length, lastTimestamp: last?.timestamp ?? 0 }
    }).sort((a, b) => b.lastTimestamp - a.lastTimestamp)
  },
  async getChatHistory(body) {
    const f = chatFile(toWaJid(body.chatId))
    const list = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []
    return list.slice(-Math.min(Number(body.count) || 100, MAX_PER_CHAT)).reverse()
  },
  async logout() {
    if (sock) await sock.logout().catch(() => {})
    return { isLogout: true }
  },
  async reboot() { sock?.end(new Error('reboot')); return { isReboot: true } },
}

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x')
    if (u.pathname === '/health') return json(res, 200, { ok: true, state })
    // קבצי מדיה (חתומים, כדי שרק ה-CRM יקבל קישור)
    const mm = u.pathname.match(/^\/media\/([\w.-]+)$/)
    if (mm && req.method === 'GET') {
      const f = path.join(DATA, 'media', mm[1])
      if (!safeEq(sign(mm[1]), String(u.searchParams.get('sig') || '')) || !fs.existsSync(f)) return json(res, 404, { error: 'not found' })
      res.writeHead(200, { 'cache-control': 'private, max-age=86400' }); return fs.createReadStream(f).pipe(res)
    }
    const m = u.pathname.match(/^\/waInstance(\w+)\/(\w+)\/([^/]+)$/)
    if (!m) return json(res, 404, { error: 'not found' })
    if (!safeEq(m[3], TOKEN)) return json(res, 401, { error: 'unauthorized' })
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    if (!FIXED_URL && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) && !/^localhost|^127\./.test(host)) PUBLIC_URL = `https://${host}`
    const fn = methods[m[2]]
    if (!fn) return json(res, 404, { error: `unknown method ${m[2]}` })
    const body = req.method === 'POST' ? await readBody(req) : {}
    return json(res, 200, await fn(body))
  } catch (e) {
    return json(res, e.code && e.code < 600 ? e.code : 500, { error: e.message ?? String(e) })
  }
}).listen(PORT, () => {
  log.info(`WhatsApp bridge on :${PORT}`)
  // רק בחלון המקומי: הסיסמה שמדביקים ב-CRM בהגדרות ← וואטסאפ
  console.log(`\n  סיסמת השרת לחיבור ב-CRM (BRIDGE_TOKEN):  ${TOKEN}\n`)
})

void connect()
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopping = true; sock?.end(undefined); saveOutbox(); process.exit(0) })

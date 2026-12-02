// שרת הוואטסאפ של ה-CRM (אבלון).
//
// מספר אחד או כמה: המספר של החברה (instance 1) ומספר לכל איש מכירות, כל אחד מכשיר מקושר נפרד.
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
import { spawn } from 'node:child_process'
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
fs.mkdirSync(DATA, { recursive: true })
const log = pino({ level: process.env.LOG_LEVEL || 'info' })
const waLog = pino({ level: 'warn' })

function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}

// ── מספרים (instances): כל מספר וואטסאפ הוא מכשיר מקושר נפרד, עם תיקייה משלו ──
// מספר 1 (המספר של החברה) נשאר בתיקיית הנתונים הראשית, כדי שלא יצטרכו לסרוק שוב.
const dirOf = (id) => (String(id) === '1' ? DATA : path.join(DATA, 'instances', String(id)))
const sign = (name) => crypto.createHmac('sha256', TOKEN).update(name).digest('hex').slice(0, 32)

// ── מזהים: וואטסאפ עובר למזהי LID; ה-CRM צריך מספר טלפון ──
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

// ── Webhook ל-CRM, עם תור אחד שנשמר בדיסק כדי לא לאבד הודעות אם האינטרנט נופל ──
const outboxFile = path.join(DATA, 'outbox.json')
let outbox = fs.existsSync(outboxFile) ? JSON.parse(fs.readFileSync(outboxFile, 'utf8')) : []
const saveOutbox = () => fs.writeFileSync(outboxFile, JSON.stringify(outbox))
let flushing = false
async function flush() {
  if (flushing) return
  flushing = true
  try {
    while (outbox.length) {
      const item = outbox[0]
      const inst = instances.get(String(item.inst ?? '1'))
      if (!inst?.cfg.webhookUrl) { outbox.shift(); saveOutbox(); continue }
      try {
        const r = await fetch(inst.cfg.webhookUrl, { method: 'POST', headers: { 'content-type': 'application/json', ...(inst.cfg.webhookUrlToken ? { authorization: inst.cfg.webhookUrlToken } : {}) }, body: JSON.stringify(item.body), signal: AbortSignal.timeout(15000) })
        if (r.status >= 500 || r.status === 429) throw new Error(`webhook ${r.status}`)
        if (r.status >= 400) log.warn({ inst: inst.id, status: r.status, type: item.body.typeWebhook }, 'webhook rejected, dropped')
        outbox.shift(); saveOutbox()
      } catch (e) {
        item.tries = (item.tries ?? 0) + 1
        log.warn({ e: String(e), tries: item.tries }, 'webhook failed, will retry')
        if (item.tries > 50) { outbox.shift(); saveOutbox() }
        break
      }
    }
  } finally { flushing = false }
  if (outbox.length) setTimeout(flush, 10000)
}

class Instance {
  constructor(id) {
    this.id = String(id)
    this.dir = dirOf(id)
    for (const d of ['auth', 'chats', 'media']) fs.mkdirSync(path.join(this.dir, d), { recursive: true })
    this.cfgFile = path.join(this.dir, 'config.json')
    this.cfg = fs.existsSync(this.cfgFile) ? JSON.parse(fs.readFileSync(this.cfgFile, 'utf8')) : {}
    this.sock = null; this.state = 'starting'; this.lastQr = null; this.me = null; this.stopping = false
    this.pnByLid = new Map(); this.sentByApi = new Set()
  }
  saveCfg() { fs.writeFileSync(this.cfgFile, JSON.stringify(this.cfg, null, 2)) }

  // ── אחסון שיחות מקומי (להיסטוריה כשפותחים שיחה ב-CRM) ──
  chatFile(pn) { return path.join(this.dir, 'chats', pn.replace(/\D/g, '') + '.json') }
  storeMessage(pn, row) {
    const f = this.chatFile(pn)
    const list = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []
    if (list.some((m) => m.idMessage === row.idMessage)) return false
    list.push(row)
    list.sort((a, b) => a.timestamp - b.timestamp)
    fs.writeFileSync(f, JSON.stringify(list.slice(-MAX_PER_CHAT)))
    return true
  }
  updateStored(pn, id, patch) {
    const f = this.chatFile(pn)
    if (!fs.existsSync(f)) return
    const list = JSON.parse(fs.readFileSync(f, 'utf8'))
    const m = list.find((x) => x.idMessage === id)
    if (m) { Object.assign(m, patch); fs.writeFileSync(f, JSON.stringify(list)) }
  }
  async phoneJid(jid, alt) {
    if (!jid) return null
    if (jid.endsWith('@s.whatsapp.net')) return jidNormalizedUser(jid)
    if (alt && alt.endsWith('@s.whatsapp.net')) return jidNormalizedUser(alt)
    if (jid.endsWith('@lid')) {
      if (this.pnByLid.has(jid)) return this.pnByLid.get(jid)
      const pn = await this.sock?.signalRepository?.lidMapping?.getPNForLID(jid).catch(() => null)
      if (pn) { const n = jidNormalizedUser(pn); this.pnByLid.set(jid, n); return n }
    }
    return null
  }
  mediaUrl(name) { return `${PUBLIC_URL}/media/${this.id === '1' ? '' : this.id + '/'}${name}?sig=${sign(this.id + '/' + name)}` }
  async saveMedia(m, x) {
    const ext = (x.mimetype || '').split('/')[1]?.split(';')[0] || 'bin'
    const name = `${m.key.id}.${ext.replace(/[^a-z0-9]/gi, '')}`
    const f = path.join(this.dir, 'media', name)
    if (!fs.existsSync(f)) {
      const buf = await downloadMediaMessage(m, 'buffer', {}, { logger: waLog, reuploadRequest: this.sock.updateMediaMessage })
      fs.writeFileSync(f, buf)
    }
    return this.mediaUrl(name)
  }
  async messageData(m, withMedia) {
    const msg = unwrap(m)
    if (msg.conversation) return { typeMessage: 'textMessage', textMessageData: { textMessage: msg.conversation } }
    if (msg.extendedTextMessage) return { typeMessage: 'extendedTextMessage', extendedTextMessageData: { text: msg.extendedTextMessage.text || '' } }
    if (msg.locationMessage) return { typeMessage: 'locationMessage', locationMessageData: { latitude: msg.locationMessage.degreesLatitude, longitude: msg.locationMessage.degreesLongitude } }
    if (msg.contactMessage) return { typeMessage: 'contactMessage', contactMessageData: { displayName: msg.contactMessage.displayName } }
    for (const [k] of Object.entries(mediaTypes)) {
      const x = msg[k]
      if (!x) continue
      let downloadUrl = null
      if (withMedia) downloadUrl = await this.saveMedia(m, x).catch((e) => { log.warn({ e: String(e) }, 'media download failed'); return null })
      return { typeMessage: k === 'stickerMessage' ? 'imageMessage' : k, fileMessageData: { downloadUrl, caption: x.caption || '', fileName: x.fileName || null, mimeType: x.mimetype || null } }
    }
    return null   // תגובות, סקרים והודעות מערכת לא נכנסות לשיחה
  }
  emit(body) {
    if (!this.cfg.webhookUrl) return
    outbox.push({ inst: this.id, body: { ...body, instanceData: { idInstance: Number(this.id) || this.id, wid: this.me ? toChatId(this.me) : null, typeInstance: 'whatsapp' } }, tries: 0 })
    saveOutbox(); void flush()
  }
  setState(s) {
    if (s === this.state) return
    this.state = s
    this.emit({ typeWebhook: 'stateInstanceChanged', stateInstance: s, timestamp: Math.floor(Date.now() / 1000) })
  }

  // הודעה חיה (נכנסת או יוצאת), או מההיסטוריה (live=false: נשמרת רק מקומית)
  async onMessage(m, live) {
    const jid = m.key?.remoteJid
    if (!jid || isJidGroup(jid) || jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return
    const pn = await this.phoneJid(jid, m.key.remoteJidAlt)
    if (!pn) return
    const md = await this.messageData(m, live)
    if (!md) return
    const ts = Number(m.messageTimestamp?.toNumber?.() ?? m.messageTimestamp ?? Date.now() / 1000)
    const fromMe = !!m.key.fromMe
    const text = md.textMessageData?.textMessage ?? md.extendedTextMessageData?.text ?? md.fileMessageData?.caption ?? null
    const isNew = this.storeMessage(pn, {
      type: fromMe ? 'outgoing' : 'incoming', idMessage: m.key.id, timestamp: ts, typeMessage: md.typeMessage, chatId: toChatId(pn),
      textMessage: text, downloadUrl: md.fileMessageData?.downloadUrl ?? null, fileName: md.fileMessageData?.fileName ?? null,
      senderName: fromMe ? null : m.pushName ?? null, statusMessage: fromMe ? 'sent' : null,
      location: md.locationMessageData ? { latitude: md.locationMessageData.latitude, longitude: md.locationMessageData.longitude } : undefined,
    })
    if (!live || !isNew) return
    const send = () => this.emit({
      typeWebhook: fromMe ? (this.sentByApi.has(m.key.id) ? 'outgoingAPIMessageReceived' : 'outgoingMessageReceived') : 'incomingMessageReceived',
      timestamp: ts, idMessage: m.key.id,
      senderData: { chatId: toChatId(pn), sender: toChatId(fromMe ? this.me ?? pn : pn), senderName: fromMe ? '' : m.pushName ?? '', chatName: m.pushName ?? '' },
      messageData: md,
    })
    // הודעה שלנו: מחכים רגע כדי לדעת אם נשלחה מה-CRM (ואז היא כבר שמורה שם) או מהטלפון
    if (fromMe) setTimeout(send, 2500); else send()
  }

  // ── חיבור לוואטסאפ ──
  async connect() {
    const authDir = path.join(this.dir, 'auth')
    const { state: auth, saveCreds } = await useMultiFileAuthState(authDir)
    const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }))
    const sock = makeWASocket({
      version, auth, logger: waLog, browser: Browsers.appropriate('Avelon CRM'),
      markOnlineOnConnect: false, syncFullHistory: false,
      shouldSyncHistoryMessage: () => true,
      getMessage: async () => undefined,
    })
    this.sock = sock
    sock.ev.on('creds.update', saveCreds)
    sock.ev.on('connection.update', async (u) => {
      if (u.qr) { this.lastQr = u.qr; this.setState('notAuthorized') }
      if (u.connection === 'open') {
        this.lastQr = null; this.me = jidNormalizedUser(sock.user?.id); this.setState('authorized')
        log.info({ inst: this.id, me: this.me }, 'WhatsApp connected'); void flush()
      }
      if (u.connection === 'close') {
        const code = u.lastDisconnect?.error?.output?.statusCode
        const loggedOut = code === DisconnectReason.loggedOut
        log.warn({ inst: this.id, code }, loggedOut ? 'logged out from phone' : 'connection closed, reconnecting')
        this.me = null
        if (loggedOut) { fs.rmSync(authDir, { recursive: true, force: true }); fs.mkdirSync(authDir, { recursive: true }); this.setState('notAuthorized') }
        else this.setState('starting')
        if (!this.stopping && !stopping) setTimeout(() => void this.connect(), loggedOut ? 1000 : 3000)
      }
    })
    sock.ev.on('messaging-history.set', async ({ messages, lidPnMappings }) => {
      for (const x of lidPnMappings ?? []) if (x?.lid && x?.pn) this.pnByLid.set(x.lid, jidNormalizedUser(x.pn))
      const since = Date.now() / 1000 - HISTORY_DAYS * 86400
      for (const m of messages) if (Number(m.messageTimestamp ?? 0) >= since) await this.onMessage(m, false).catch(() => {})
    })
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      for (const m of messages) await this.onMessage(m, type === 'notify' || (type === 'append' && m.key.fromMe)).catch((e) => log.warn({ e: String(e) }, 'message failed'))
    })
    sock.ev.on('messages.update', async (updates) => {
      for (const { key, update } of updates) {
        if (!key.fromMe || update.status == null) continue
        const status = update.status >= 4 ? 'read' : update.status === 3 ? 'delivered' : update.status === 2 ? 'sent' : null
        if (!status) continue
        const pn = await this.phoneJid(key.remoteJid, key.remoteJidAlt)
        if (pn) this.updateStored(pn, key.id, { statusMessage: status })
        this.emit({ typeWebhook: 'outgoingMessageStatus', idMessage: key.id, status, timestamp: Math.floor(Date.now() / 1000) })
      }
    })
  }
}

// כל המספרים: מספר 1 תמיד, ועוד כל מספר שכבר יש לו תיקייה
let stopping = false
const instances = new Map()
function instanceOf(id, create = false) {
  const k = String(id)
  if (!/^\w{1,24}$/.test(k)) throw Object.assign(new Error('bad instance id'), { code: 400 })
  if (!instances.has(k)) {
    if (!create && k !== '1' && !fs.existsSync(dirOf(k))) throw Object.assign(new Error('unknown instance'), { code: 404 })
    const inst = new Instance(k)
    instances.set(k, inst)
    void inst.connect()
  }
  return instances.get(k)
}

// ── API בסגנון GREEN-API: /waInstance{id}/{method}/{token} ──
const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)) }
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy() }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}) } catch { ok({}) } }) })
const safeEq = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

const methods = {
  async getStateInstance(i) { return { stateInstance: i.state } },
  async qr(i) {
    if (i.state === 'authorized') return { type: 'alreadyLogged', message: 'instance account already authorized' }
    if (!i.lastQr) return { type: 'error', message: 'QR עוד לא מוכן, מנסים שוב בעוד רגע' }
    const png = await QRCode.toDataURL(i.lastQr, { margin: 1, width: 300 })
    return { type: 'qrCode', message: png.replace(/^data:image\/png;base64,/, '') }
  },
  async setSettings(i, body) {
    if (body.webhookUrl !== undefined) i.cfg.webhookUrl = body.webhookUrl || null
    if (body.webhookUrlToken !== undefined) i.cfg.webhookUrlToken = body.webhookUrlToken || null
    i.saveCfg(); void flush()
    return { saveSettings: true }
  },
  async getSettings(i) { return { webhookUrl: i.cfg.webhookUrl ?? '', stateInstance: i.state } },
  async getWaSettings(i) { return { phone: i.me ? i.me.split('@')[0].split(':')[0] : '', stateInstance: i.state } },
  async sendMessage(i, body) {
    if (i.state !== 'authorized') throw Object.assign(new Error('WhatsApp is not connected'), { code: 409 })
    const text = String(body.message ?? '').trim()
    if (!text || !body.chatId) throw Object.assign(new Error('chatId and message are required'), { code: 400 })
    const jid = toWaJid(body.chatId)
    const [exists] = await i.sock.onWhatsApp(jid).catch(() => [])
    if (exists && !exists.exists) throw Object.assign(new Error('המספר לא רשום בוואטסאפ'), { code: 400 })
    const r = await i.sock.sendMessage(jid, { text })
    i.sentByApi.add(r.key.id)
    return { idMessage: r.key.id }
  },
  // כל השיחות שנשמרו מהטלפון (לסנכרון ההיסטוריה ל-CRM), מהחדשה לישנה
  async getChats(i) {
    const dir = path.join(i.dir, 'chats')
    return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
      const list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
      const last = list[list.length - 1]
      return { id: f.replace(/\.json$/, '') + '@c.us', count: list.length, lastTimestamp: last?.timestamp ?? 0 }
    }).sort((a, b) => b.lastTimestamp - a.lastTimestamp)
  },
  async getChatHistory(i, body) {
    const f = i.chatFile(toWaJid(body.chatId))
    const list = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : []
    return list.slice(-Math.min(Number(body.count) || 100, MAX_PER_CHAT)).reverse()
  },
  async logout(i) {
    if (i.sock) await i.sock.logout().catch(() => {})
    return { isLogout: true }
  },
  async reboot(i) { i.sock?.end(new Error('reboot')); return { isReboot: true } },
}
// מתודות שיוצרות מספר חדש אם עוד אין לו תיקייה (חיבור ראשון של איש מכירות)
const creating = new Set(['setSettings', 'qr', 'getStateInstance'])

http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x')
    if (u.pathname === '/health') return json(res, 200, { ok: true, numbers: [...instances.values()].map((i) => ({ id: i.id, state: i.state })) })
    // קבצי מדיה (חתומים, כדי שרק ה-CRM יקבל קישור)
    const mm = u.pathname.match(/^\/media\/(?:(\w{1,24})\/)?([\w.-]+)$/)
    if (mm && req.method === 'GET') {
      const id = mm[1] ?? '1', f = path.join(dirOf(id), 'media', mm[2])
      const sig = String(u.searchParams.get('sig') || '')
      const ok = safeEq(sign(id + '/' + mm[2]), sig) || (id === '1' && safeEq(sign(mm[2]), sig))   // גם קישורים ישנים
      if (!ok || !fs.existsSync(f)) return json(res, 404, { error: 'not found' })
      res.writeHead(200, { 'cache-control': 'private, max-age=86400' }); return fs.createReadStream(f).pipe(res)
    }
    const m = u.pathname.match(/^\/waInstance(\w+)\/(\w+)\/([^/]+)$/)
    if (!m) return json(res, 404, { error: 'not found' })
    if (!safeEq(m[3], TOKEN)) return json(res, 401, { error: 'unauthorized' })
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    if (!FIXED_URL && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host) && !/^localhost|^127\./.test(host)) PUBLIC_URL = `https://${host}`
    const fn = methods[m[2]]
    if (!fn) return json(res, 404, { error: `unknown method ${m[2]}` })
    const inst = instanceOf(m[1], creating.has(m[2]))
    const body = req.method === 'POST' ? await readBody(req) : {}
    return json(res, 200, await fn(inst, body))
  } catch (e) {
    return json(res, e.code && e.code < 600 ? e.code : 500, { error: e.message ?? String(e) })
  }
}).listen(PORT, () => {
  log.info(`WhatsApp bridge on :${PORT}`)
  // רק בחלון המקומי: הסיסמה שמדביקים ב-CRM בהגדרות ← וואטסאפ
  console.log(`\n  סיסמת השרת לחיבור ב-CRM (BRIDGE_TOKEN):  ${TOKEN}\n`)
})

// ── כתובת חיצונית (tunnel) ──
// בלי PUBLIC_URL קבוע, השרת פותח בעצמו כתובת https זמנית (cloudflared) ומודיע ל-CRM על כל כתובת חדשה.
// אם הכתובת נופלת (שינה של המחשב, ניתוק אינטרנט), השרת פותח חדשה ומעדכן את ה-CRM לבד.
const TUNNEL = !FIXED_URL && process.env.TUNNEL !== 'off'
let tunnelProc = null, tunnelFails = 0
function cloudflaredPath() {
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')].filter(Boolean)
  for (const d of pf) for (const f of [path.join(d, 'cloudflared', 'cloudflared.exe'), path.join(d, 'cloudflared.exe')]) if (fs.existsSync(f)) return f
  return 'cloudflared'
}
function announceUrl() {
  // כל מספר שמחובר ל-CRM מקבל את הכתובת; ה-CRM מעדכן את כל המספרים שעל השרת הזה
  for (const i of instances.values()) if (i.cfg.webhookUrl) { i.emit({ typeWebhook: 'bridgeUrl', url: PUBLIC_URL, timestamp: Math.floor(Date.now() / 1000) }); break }
}
function startTunnel() {
  if (!TUNNEL || stopping) return
  const p = spawn(cloudflaredPath(), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { windowsHide: true })
  tunnelProc = p
  const onData = (d) => {
    const m = String(d).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i)
    if (m && !/^https:\/\/api\./i.test(m[0]) && m[0] !== PUBLIC_URL) { PUBLIC_URL = m[0]; tunnelFails = 0; console.log(`\n  הכתובת החיצונית של השרת: ${PUBLIC_URL} (מתעדכנת ב-CRM לבד)\n`); setTimeout(announceUrl, 4000) }
  }
  p.stdout.on('data', onData); p.stderr.on('data', onData)
  p.on('error', (e) => { log.warn(`cloudflared לא נמצא (${e.message}). אפשר להריץ את tunnel.bat ידנית.`); if (tunnelProc === p) tunnelProc = null })
  p.on('exit', () => { if (tunnelProc === p) { tunnelProc = null; if (!stopping) setTimeout(startTunnel, 5000) } })
}
// בדיקה כל 2 דקות שהכתובת החיצונית עונה; אחרי 2 כישלונות פותחים כתובת חדשה
setInterval(async () => {
  if (!TUNNEL || !tunnelProc || !/^https:/.test(PUBLIC_URL)) return
  const ok = await fetch(`${PUBLIC_URL}/health`, { signal: AbortSignal.timeout(15000) }).then((r) => r.ok).catch(() => false)
  tunnelFails = ok ? 0 : tunnelFails + 1
  if (tunnelFails >= 2) { log.warn('הכתובת החיצונית לא עונה, פותחים חדשה'); tunnelFails = 0; tunnelProc.kill() }
}, 120000).unref()

// בהפעלה: המספר של החברה וכל מספר שכבר חובר בעבר
instanceOf('1')
const instDir = path.join(DATA, 'instances')
if (fs.existsSync(instDir)) for (const d of fs.readdirSync(instDir)) if (/^\w{1,24}$/.test(d)) instanceOf(d)
void flush()
startTunnel()
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopping = true; tunnelProc?.kill(); for (const i of instances.values()) i.sock?.end(undefined); saveOutbox(); process.exit(0) })

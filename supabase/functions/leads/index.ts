// קישור לקליטת לידים: כתובת אחת לכל ממשק, עם מפתח בפרמטר key.
//
//   POST {SUPABASE_URL}/functions/v1/leads?key=lk_...
//     גוף JSON או טופס רגיל: name, phone, email, city, content, media, project, campaign, utm_*, gclid, fbclid ...
//     מתאים לדפי נחיתה, Zapier / Make, 25/7 והבוט.
//
//   Facebook Lead Ads (Webhooks, אובייקט Page, שדה leadgen):
//     Callback URL  = אותה כתובת בדיוק, כולל ?key=
//     Verify token  = המפתח עצמו (lk_...)
//     דורש סוד FB_PAGE_ACCESS_TOKEN (טוקן עמוד עם leads_retrieval) כדי למשוך את פרטי הליד.
//     מומלץ גם FB_APP_SECRET: אז נבדקת חתימת X-Hub-Signature-256 של פייסבוק.
//
// פריסה: supabase functions deploy leads --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

// שמות שדות נפוצים בטפסי פייסבוק ובדפי נחיתה => השדות שלנו
const alias: Record<string, string> = {
  full_name: 'name', fullname: 'name', 'שם': 'name', 'שם_מלא': 'name', first_name: 'first_name', last_name: 'last_name',
  phone_number: 'phone', mobile: 'phone', tel: 'phone', 'טלפון': 'phone', 'נייד': 'phone',
  email: 'email', 'אימייל': 'email', 'מייל': 'email', city: 'city', 'עיר': 'city',
  message: 'content', notes: 'content', 'הודעה': 'content',
}
const passthrough = ['name', 'first_name', 'last_name', 'phone', 'email', 'city', 'content', 'media', 'project', 'campaign', 'ad_group', 'ad',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'fbc', 'campaign_id', 'adgroup_id', 'ad_id',
  'device', 'idempotency_key', 'rep_id']

export function normalize(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}; const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(input)) {
    if (v == null || v === '') continue
    const key = alias[k.toLowerCase().trim().replace(/\s+/g, '_')] ?? k
    if (passthrough.includes(key)) out[key] ??= typeof v === 'string' ? v.trim() : v
    else extra[k] = v
  }
  if (Object.keys(extra).length) out.lead_custom = extra   // שאלות נוספות מהטופס נשמרות על הליד
  return out
}

async function ingest(key: string, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('ingest_lead_by_key', { p_key: key, payload })
  if (error) return json({ error: error.message }, error.code === '28000' ? 401 : 400)
  return json(data)
}

async function verifySignature(req: Request, raw: string): Promise<boolean> {
  const secret = Deno.env.get('FB_APP_SECRET')
  if (!secret) return true
  const header = req.headers.get('x-hub-signature-256') ?? ''
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(raw)))
  const hex = 'sha256=' + [...sig].map((b) => b.toString(16).padStart(2, '0')).join('')
  if (hex.length !== header.length) return false
  let diff = 0
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ header.charCodeAt(i)   // השוואה בזמן קבוע
  return diff === 0
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const key = url.searchParams.get('key') ?? ''
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })

  // אימות ה-webhook מול פייסבוק
  if (req.method === 'GET') {
    if (url.searchParams.get('hub.mode') === 'subscribe' && key && url.searchParams.get('hub.verify_token') === key) {
      return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 })
    }
    return json({ error: 'use POST' }, 405)
  }
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405)
  if (!key) return json({ error: 'missing key' }, 401)

  const raw = await req.text()
  const type = req.headers.get('content-type') ?? ''
  let body: Record<string, unknown>
  try {
    body = type.includes('application/json') ? JSON.parse(raw || '{}') : Object.fromEntries(new URLSearchParams(raw))
  } catch { return json({ error: 'invalid body' }, 400) }

  // אירוע leadgen מפייסבוק: מושכים את פרטי הליד מה-Graph API
  if (body.object === 'page' && Array.isArray(body.entry)) {
    if (!(await verifySignature(req, raw))) return json({ error: 'bad signature' }, 401)
    const token = Deno.env.get('FB_PAGE_ACCESS_TOKEN')
    if (!token) return json({ error: 'FB_PAGE_ACCESS_TOKEN is not set' }, 500)
    const results: unknown[] = []
    for (const entry of body.entry as { changes?: { field: string; value: Record<string, string> }[] }[]) {
      for (const ch of entry.changes ?? []) {
        if (ch.field !== 'leadgen') continue
        const v = ch.value
        const r = await fetch(`https://graph.facebook.com/v21.0/${v.leadgen_id}?fields=field_data,campaign_name,adset_name,ad_name,campaign_id,adset_id,ad_id,platform&access_token=${token}`)
        const lead = await r.json()
        if (!r.ok) { results.push({ leadgen_id: v.leadgen_id, error: lead?.error?.message ?? 'graph error' }); continue }
        const fields = Object.fromEntries(((lead.field_data ?? []) as { name: string; values: string[] }[]).map((f) => [f.name, f.values?.[0]]))
        const payload = {
          ...normalize(fields), media: 'facebook', utm_source: lead.platform === 'ig' ? 'instagram' : 'facebook',
          campaign: lead.campaign_name, ad_group: lead.adset_name, ad: lead.ad_name,
          campaign_id: lead.campaign_id ?? v.campaign_id, adgroup_id: lead.adset_id ?? v.adgroup_id, ad_id: lead.ad_id ?? v.ad_id,
          idempotency_key: `fb_${v.leadgen_id}`,
        }
        const { data, error } = await supabase.rpc('ingest_lead_by_key', { p_key: key, payload })
        results.push(error ? { leadgen_id: v.leadgen_id, error: error.message } : data)
      }
    }
    return json({ results })   // תמיד 200 כדי שפייסבוק לא ישלח שוב לידים שכבר נקלטו
  }

  return ingest(key, normalize(body))
})

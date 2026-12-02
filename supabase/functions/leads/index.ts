// קישור לקליטת לידים: כתובת אחת לכל ממשק, עם מפתח בפרמטר key.
//
//   POST {SUPABASE_URL}/functions/v1/leads?key=lk_...
//     גוף JSON או טופס רגיל: name, phone, email, city, content, media, project, campaign, utm_*, gclid, fbclid ...
//     מתאים לדפי נחיתה, Zapier / Make, 25/7 והבוט.
//
//   Facebook Lead Ads (Webhooks, אובייקט Page, שדה leadgen):
//     Callback URL  = אותה כתובת בדיוק, כולל ?key=
//     Verify token  = המפתח עצמו (lk_...)
//     טוקן העמוד נשמר בחיבור פייסבוק שבהגדרות (טבלת fb_pages, פונקציית facebook). הסוד FB_PAGE_ACCESS_TOKEN הוא גיבוי ישן.
//     מומלץ גם FB_APP_SECRET: אז נבדקת חתימת X-Hub-Signature-256 של פייסבוק.
//     לכל ליד נשמרים נוסח שאלות הסינון והתשובות, והמודעה (כותרת, טקסט, תמונה, קישור תצוגה).
//     למשיכת המודעה צריך הרשאת ads_read: סוד FB_ADS_ACCESS_TOKEN (טוקן System User), אחרת מנסים עם טוקן העמוד.
//
// פריסה: supabase functions deploy leads --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

// שמות שדות נפוצים בטפסי פייסבוק ובדפי נחיתה => השדות שלנו
const alias: Record<string, string> = {
  full_name: 'name', fullname: 'name', 'your-name': 'name', 'שם': 'name', 'שם_מלא': 'name', 'שם_ושם_משפחה': 'name',
  first_name: 'first_name', firstname: 'first_name', fname: 'first_name', 'שם_פרטי': 'first_name',
  last_name: 'last_name', lastname: 'last_name', lname: 'last_name', 'שם_משפחה': 'last_name',
  phone_number: 'phone', mobile: 'phone', mobile_phone: 'phone', cell: 'phone', tel: 'phone', telephone: 'phone', 'your-tel': 'phone', 'your-phone': 'phone',
  'טלפון': 'phone', 'נייד': 'phone', 'טלפון_נייד': 'phone', 'מספר_טלפון': 'phone', 'פלאפון': 'phone',
  email: 'email', 'e-mail': 'email', mail: 'email', 'your-email': 'email', 'אימייל': 'email', 'מייל': 'email', 'דואר_אלקטרוני': 'email', 'כתובת_מייל': 'email',
  city: 'city', 'עיר': 'city', 'עיר_מגורים': 'city',
  message: 'content', notes: 'content', comments: 'content', 'your-message': 'content', 'הודעה': 'content', 'הערות': 'content', 'תוכן': 'content',
  page_url: 'page_url', referrer: 'referrer',
}
const passthrough = ['name', 'first_name', 'last_name', 'phone', 'email', 'city', 'content', 'media', 'project', 'campaign', 'ad_group', 'ad',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'fbc', 'campaign_id', 'adgroup_id', 'ad_id',
  'device', 'idempotency_key', 'rep_id']

// טפסים שולחים בפורמטים שונים: Elementor (fields[x][value] / fields[x][title]), Google Ads (user_column_data), WordPress ועוד
export function flatten(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  // Google Ads lead form
  if (Array.isArray(input.user_column_data)) {
    const g: Record<string, string> = { FULL_NAME: 'name', FIRST_NAME: 'first_name', LAST_NAME: 'last_name', PHONE_NUMBER: 'phone', EMAIL: 'email', CITY: 'city' }
    for (const c of input.user_column_data as { column_id?: string; column_name?: string; string_value?: string }[]) {
      const k = g[c.column_id ?? ''] ?? c.column_name ?? c.column_id
      if (k && c.string_value) out[k] = c.string_value
    }
    Object.assign(out, { media: 'Google', campaign_id: input.campaign_id, adgroup_id: input.adgroup_id, ad_id: input.creative_id, gclid: input.gcl_id, idempotency_key: input.lead_id ? `gads_${input.lead_id}` : undefined })
    return out
  }
  // Zapier / Make ששולחים את כל השדות של ליד מפייסבוק כמו שהם (בלי מיפוי ידני):
  // full_name, phone_number, email, campaign_name, adset_name, ad_name, form_name, platform, id, raw... ושאלות הטופס.
  const lower = new Set(Object.keys(input).map((k) => k.toLowerCase().trim().replace(/\s+/g, '_')))
  if (lower.has('form_id') && (lower.has('page_id') || lower.has('platform') || lower.has('adset_name') || lower.has('campaign_name'))) {
    const meta: Record<string, string> = { campaign_name: 'campaign', adset_name: 'ad_group', ad_name: 'ad', adset_id: 'adgroup_id', campaign_id: 'campaign_id', ad_id: 'ad_id' }
    const drop = new Set(['page_id', 'page_name', 'created_time', 'partner_name', 'retailer_item_id', 'vehicle', 'custom_disclaimer_responses', 'is_organic', 'inbox_url', 'home_listing', 'post', 'form_id'])
    let platform = ''
    for (const [k, v] of Object.entries(input)) {
      const lk = k.toLowerCase().trim().replace(/\s+/g, '_')
      if (v == null || v === '' || typeof v === 'object' || lk === 'raw' || lk.startsWith('raw__') || lk.startsWith('raw[') || lk.startsWith('raw_') || drop.has(lk)) continue
      if (meta[lk]) out[meta[lk]] = v
      else if (lk === 'id' || lk === 'lead_id' || lk === 'leadgen_id') out.idempotency_key ??= `fb_${v}`
      else if (lk === 'platform') { platform = String(v).toLowerCase(); out.platform = v }
      else if (lk === 'form_name') out.form_name = v
      else if (lk === 'media' || lk === 'project' || lk === 'rep_id') out[lk] = v
      // פרטי קשר: כל טופס קורא להם אחרת ("FULL NAME", "שם מלא (Full name)", "Phone Number")
      else if (/full_?name|שם_מלא|^name$|^שם$/.test(lk)) out.name ??= v
      else if (/first_?name|שם_פרטי/.test(lk)) out.first_name ??= v
      else if (/last_?name|שם_משפחה/.test(lk)) out.last_name ??= v
      else if (/phone|טלפון|נייד/.test(lk)) out.phone ??= v
      else if (/e-?mail|מייל/.test(lk)) out.email ??= v
      else if (/^city$|^עיר/.test(lk)) out.city ??= v
      else {
        // שאלות הטופס: נוסח נקי לשאלה ולתשובה (בלי קו תחתון ונקודתיים בקצוות)
        const label = k.replace(/_/g, ' ').replace(/^[\s:?]+|[\s:]+$/g, '').replace(/\s+/g, ' ')
        const s = String(v)
        out[label || k] = /[@/]/.test(s) || /\s/.test(s) ? s : s.replace(/_/g, ' ')
      }
    }
    // המדיה תמיד facebook (כמו בהיסטוריה); אינסטגרם מול פייסבוק נשמר ב-utm_source וב-platform
    out.media ??= 'facebook'
    out.utm_source ??= platform === 'ig' || platform === 'instagram' ? 'instagram' : 'facebook'
    return out
  }
  for (const [k, v] of Object.entries(input)) {
    // Elementor: fields[name][value]=..., fields[name][title]=...
    const m = k.match(/^fields\[([^\]]+)\]\[(value|raw_value|title)\]$/)
    if (m) { if (m[2] !== 'title') out[(input[`fields[${m[1]}][title]`] as string) || m[1]] ??= v; continue }
    if (/^fields\[[^\]]+\]\[/.test(k) || k === 'form_id' || k === 'form_name' || k === 'action' || k === '_wpcf7' || k.startsWith('_wpcf7') || k === 'g-recaptcha-response') continue
    if (k === 'fields' && v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [fk, fv] of Object.entries(v as Record<string, any>)) out[fv?.title || fk] = fv && typeof fv === 'object' ? fv.value ?? fv.raw_value : fv
      continue
    }
    out[k] = v
  }
  return out
}

export function normalize(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}; const extra: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(flatten(input))) {
    if (v == null || v === '') continue
    const norm = k.toLowerCase().trim().replace(/[\s:]+/g, '_').replace(/_+$/, '')
    const key = alias[norm] ?? (passthrough.includes(norm) ? norm : k)
    if (passthrough.includes(key)) out[key] ??= typeof v === 'string' ? v.trim() : v
    else if (key === 'page_url' || key === 'referrer') extra[key] = v
    else extra[k] = v
  }
  if (Object.keys(extra).length) out.lead_custom = extra   // שאלות נוספות מהטופס נשמרות על הליד
  return out
}

// הודעת וואטסאפ אוטומטית לליד חדש (אם הופעלה באוטומציות). רץ ברקע, לא מעכב את התשובה
function autoWhatsApp(data: unknown) {
  const d = data as { lead_id?: string; duplicate?: boolean } | null
  if (!d?.lead_id || d.duplicate) return
  const p = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/whatsapp?auto=1`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-internal': Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')! }, body: JSON.stringify({ lead_id: d.lead_id }),
  }).then((r) => r.text()).catch(() => undefined)
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime
  if (rt?.waitUntil) rt.waitUntil(p)
}

async function ingest(key: string, payload: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('ingest_lead_by_key', { p_key: key, payload })
  if (error) return json({ error: error.message }, error.code === '28000' ? 401 : 400)
  autoWhatsApp(data)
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

// ── פייסבוק: נוסח השאלות בטופס, והמודעה שממנה הגיע הליד ──
const graph = (path: string, token: string) =>
  fetch(`https://graph.facebook.com/v21.0/${path}${path.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`)
    .then(async (r) => (r.ok ? r.json() : null)).catch(() => null)

type Question = { key: string; label?: string; type?: string; options?: { key: string; value: string }[] }
const forms = new Map<string, Promise<{ name?: string; questions?: Question[] } | null>>()
const formOf = (id: string, token: string) => {
  if (!forms.has(id)) forms.set(id, graph(`${id}?fields=name,questions`, token))
  return forms.get(id)!
}

// שדות שהם פרטי קשר ולא שאלות סינון
const contactKeys = new Set(['full_name', 'first_name', 'last_name', 'phone_number', 'email', 'city', 'fullname', 'phone', 'name'])

export function answersFrom(fieldData: { name: string; values: string[] }[], questions: Question[] = []) {
  const byKey = new Map(questions.map((q) => [q.key, q]))
  return fieldData.filter((f) => !contactKeys.has(f.name.toLowerCase()) && byKey.get(f.name)?.type?.toUpperCase() !== 'PHONE' && byKey.get(f.name)?.type?.toUpperCase() !== 'EMAIL')
    .map((f) => {
      const q = byKey.get(f.name)
      const vals = (f.values ?? []).map((v) => q?.options?.find((o) => o.key === v)?.value ?? v)
      return { q: q?.label ?? f.name.replace(/_/g, ' '), a: vals.join(', ').replace(/_/g, ' ') }
    }).filter((x) => x.a)
}

async function adOf(adId: string, token: string) {
  const ad = await graph(`${adId}?fields=name,preview_shareable_link,creative{title,body,image_url,thumbnail_url,video_id,effective_object_story_id,instagram_permalink_url,object_story_spec}`, token)
  if (!ad) return null
  const cr = ad.creative ?? {}
  const spec = cr.object_story_spec ?? {}
  const link = spec.link_data ?? {}, video = spec.video_data ?? {}
  const story = cr.effective_object_story_id as string | undefined
  return {
    name: ad.name ?? null,
    title: cr.title ?? link.name ?? video.title ?? null,
    body: cr.body ?? link.message ?? video.message ?? null,
    image_url: cr.image_url ?? link.picture ?? video.image_url ?? cr.thumbnail_url ?? null,
    preview_url: ad.preview_shareable_link ?? null,
    permalink: cr.instagram_permalink_url ?? (story ? `https://www.facebook.com/${story}` : null),
    is_video: !!(cr.video_id || video.video_id),
  }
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
    body = type.includes('application/json') ? JSON.parse(raw || '{}')
      : type.includes('multipart/form-data') ? Object.fromEntries([...(await new Response(raw, { headers: { 'content-type': type } }).formData()).entries()].filter(([, v]) => typeof v === 'string'))
      : Object.fromEntries(new URLSearchParams(raw))
  } catch { return json({ error: 'invalid body' }, 400) }

  // אירוע leadgen מפייסבוק: מושכים את פרטי הליד מה-Graph API
  if (body.object === 'page' && Array.isArray(body.entry)) {
    if (!(await verifySignature(req, raw))) return json({ error: 'bad signature' }, 401)
    const results: unknown[] = []
    for (const entry of body.entry as { id?: string; changes?: { field: string; value: Record<string, string> }[] }[]) {
      for (const ch of entry.changes ?? []) {
        if (ch.field !== 'leadgen') continue
        const v = ch.value
        // טוקן העמוד: מהחיבור בהגדרות (fb_pages), אחרת מהסוד הישן
        const pageId = String(v.page_id ?? entry.id ?? '')
        const { data: pg } = pageId ? await supabase.from('fb_pages').select('access_token, subscribed').eq('page_id', pageId).maybeSingle() : { data: null }
        const token = pg?.access_token ?? Deno.env.get('FB_PAGE_ACCESS_TOKEN')
        if (!token) { results.push({ leadgen_id: v.leadgen_id, error: 'page is not connected' }); continue }
        const r = await fetch(`https://graph.facebook.com/v21.0/${v.leadgen_id}?fields=field_data,form_id,campaign_name,adset_name,ad_name,campaign_id,adset_id,ad_id,platform,is_organic&access_token=${token}`)
        const lead = await r.json()
        if (!r.ok) { results.push({ leadgen_id: v.leadgen_id, error: lead?.error?.message ?? 'graph error' }); continue }
        const fieldData = (lead.field_data ?? []) as { name: string; values: string[] }[]
        const fields = Object.fromEntries(fieldData.map((f) => [f.name, f.values?.[0]]))
        const adId = lead.ad_id ?? v.ad_id, formId = lead.form_id ?? v.form_id
        // נוסח השאלות והמודעה. טוקן מודעות (ads_read) אם הוגדר, אחרת טוקן העמוד. כישלון לא עוצר את קליטת הליד.
        const adsToken = Deno.env.get('FB_ADS_ACCESS_TOKEN') || token
        const [form, ad] = await Promise.all([formId ? formOf(formId, token) : null, adId ? adOf(adId, adsToken) : null])
        const base = normalize(fields)
        const payload = {
          ...base, media: 'facebook', utm_source: lead.platform === 'ig' ? 'instagram' : 'facebook',
          lead_custom: {
            answers: answersFrom(fieldData, form?.questions), form_id: formId ?? null, form_name: form?.name ?? null,
            platform: lead.platform ?? null, leadgen_id: v.leadgen_id, ...(ad ? { ad } : {}),
          },
          campaign: lead.campaign_name, ad_group: lead.adset_name, ad: lead.ad_name,
          campaign_id: lead.campaign_id ?? v.campaign_id, adgroup_id: lead.adset_id ?? v.adgroup_id, ad_id: lead.ad_id ?? v.ad_id,
          idempotency_key: `fb_${v.leadgen_id}`,
        }
        // עמוד שחובר בהגדרות קובע לאיזו חברה הליד שייך (רק כשחתימת פייסבוק נבדקה); אחרת לפי המפתח שבכתובת
        const byPage = !!pg?.subscribed && !!Deno.env.get('FB_APP_SECRET')
        const { data, error } = byPage
          ? await supabase.rpc('ingest_lead_for_page', { p_page: pageId, payload })
          : await supabase.rpc('ingest_lead_by_key', { p_key: key, payload })
        if (!error) autoWhatsApp(data)
        results.push(error ? { leadgen_id: v.leadgen_id, error: error.message } : data)
      }
    }
    return json({ results })   // תמיד 200 כדי שפייסבוק לא ישלח שוב לידים שכבר נקלטו
  }

  // הפניה חזרה אחרי שליחת טופס HTML רגיל (בלי JavaScript): ?redirect=https://...
  const redirect = url.searchParams.get('redirect')
  const res = await ingest(key, normalize(body))
  if (redirect && /^https:\/\//.test(redirect) && res.status < 400) return new Response(null, { status: 303, headers: { ...cors, location: redirect } })
  return res
})

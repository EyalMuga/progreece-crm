// Webhook של חתימה דיגיטלית (Sign-IL): מעדכן את המסמך בתיק הלקוח כשהוא נשלח, נצפה, נחתם או נדחה.
//   POST {SUPABASE_URL}/functions/v1/sign?key=lk_...     (המפתח של ממשק ממרכז הממשקים)
// גוף JSON או טופס. שמות השדות גמישים, כי פורמט ה-Webhook עוד לא סוכם סופית מול Sign-IL:
//   סטטוס:   status | event | type           (signed / completed / viewed / opened / sent / declined / expired)
//   מסמך:    document_id | id, document_name | name | title, signing_url | url, signed_pdf_url | file_url | pdf_url
//   חותם:    signer_phone | phone, signer_email | email (או אובייקט signer / recipient / מערך signers)
//   אופציונלי: contact_id (המזהה של המתעניין ב-CRM, אם נשלח במטא-דאטה)
// ההודעה המקורית נשמרת על המסמך (custom), כדי שאפשר יהיה לדייק את המיפוי.
// פריסה: supabase functions deploy sign --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
/** הערך הראשון שקיים, גם בתוך data / document / payload / metadata */
function pick(b: Obj, keys: string[]): string {
  const layers: Obj[] = [b, ...['data', 'document', 'payload', 'envelope', 'metadata', 'meta'].map((k) => b[k]).filter(isObj)]
  for (const l of [...layers]) for (const k of ['document', 'metadata', 'meta']) if (isObj(l[k])) layers.push(l[k] as Obj)
  for (const k of keys) for (const l of layers) { const v = l[k]; if (typeof v === 'string' && v.trim()) return v.trim(); if (typeof v === 'number') return String(v) }
  return ''
}
function signerOf(b: Obj): Obj {
  const layers: Obj[] = [b, ...['data', 'document', 'payload'].map((k) => b[k]).filter(isObj)]
  for (const l of layers) {
    for (const k of ['signer', 'recipient', 'customer', 'client']) if (isObj(l[k])) return l[k] as Obj
    for (const k of ['signers', 'recipients']) if (Array.isArray(l[k]) && isObj((l[k] as unknown[])[0])) return (l[k] as Obj[])[0]
  }
  return {}
}
export function statusOf(raw: string): string {
  const s = raw.toLowerCase()
  if (/(declin|reject|refus|סירב|נדח)/.test(s)) return 'declined'
  if (/(expire|פג)/.test(s)) return 'expired'
  if (/(sign|complet|finish|done|נחתם|הושלם)/.test(s)) return 'signed'
  if (/(view|open|seen|read|נצפ|נפתח)/.test(s)) return 'viewed'
  if (/(sent|creat|deliver|נשלח)/.test(s)) return 'sent'
  return 'signed'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405)
  const key = new URL(req.url).searchParams.get('key') ?? ''
  if (!key) return json({ error: 'missing key' }, 401)
  const text = await req.text()
  if (text.length > 200_000) return json({ error: 'payload too large' }, 413)
  let b: Obj
  try { b = (req.headers.get('content-type') ?? '').includes('json') || text.trim().startsWith('{') ? JSON.parse(text || '{}') : Object.fromEntries(new URLSearchParams(text)) } catch { return json({ error: 'invalid body' }, 400) }
  const s = signerOf(b)
  const payload = {
    status: statusOf(pick(b, ['status', 'event', 'event_type', 'type', 'action'])),
    name: pick(b, ['document_name', 'name', 'title', 'file_name', 'filename', 'subject']),
    external_id: pick(b, ['document_id', 'doc_id', 'envelope_id', 'request_id', 'id']),
    sign_url: pick(b, ['signing_url', 'sign_url', 'signing_link', 'link', 'url']),
    signed_url: pick(b, ['signed_pdf_url', 'signed_url', 'signed_file_url', 'file_url', 'pdf_url', 'download_url', 'certificate_url']),
    contact_id: pick(b, ['contact_id', 'crm_contact_id', 'external_reference', 'reference']),
    signer_phone: pick(s, ['phone', 'phone_number', 'mobile']) || pick(b, ['signer_phone', 'phone', 'phone_number', 'mobile']),
    signer_email: pick(s, ['email']) || pick(b, ['signer_email', 'email']),
    raw: b,
  }
  const { data, error } = await supabase.rpc('ingest_signature_by_key', { p_key: key, payload })
  if (error) return json({ error: error.message }, error.code === '28000' ? 401 : 400)
  return json(data)
})

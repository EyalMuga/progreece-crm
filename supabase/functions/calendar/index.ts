// יומן למנוי (ICS): פגישות ומשימות פתוחות של משתמש אחד, לפי הקישור האישי שלו.
//   GET {SUPABASE_URL}/functions/v1/calendar?t=cal_...
// מוסיפים את הכתובת ביומן גוגל ("מכתובת אתר"), ב-Outlook ("הרשמה מהאינטרנט") או באייפון ("לוח שנה רשום").
// פריסה: supabase functions deploy calendar --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const APP = 'https://progreece-crm.vercel.app'

const esc = (s: unknown) => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1')
const stamp = (d: string | Date) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const day = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '')
/** קיפול שורות ל-75 בתים כנדרש ב-RFC 5545 */
function fold(line: string) {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ch } else cur += ch
  }
  out.push(cur)
  return out.join('\r\n ')
}

Deno.serve(async (req) => {
  const t = new URL(req.url).searchParams.get('t') ?? ''
  if (!/^cal_[0-9a-f]{48}$/.test(t)) return new Response('not found', { status: 404 })
  const { data: feed } = await supabase.from('calendar_feeds').select('user_id, account_id, kinds').eq('token', t).maybeSingle()
  if (!feed) return new Response('not found', { status: 404 })
  const { data: user } = await supabase.from('users').select('full_name, is_active, deleted_at').eq('id', feed.user_id).maybeSingle()
  if (!user || !user.is_active || user.deleted_at) return new Response('not found', { status: 404 })

  const kinds = ((feed.kinds as string[] | null) ?? []).filter((k) => k === 'meeting' || k === 'task')
  if (!kinds.length) kinds.push('meeting', 'task')
  const from = new Date(Date.now() - 30 * 864e5).toISOString()
  const to = new Date(Date.now() + 365 * 864e5).toISOString()
  const { data: rows, error } = await supabase.from('activities')
    .select('id, kind, subject, body, start_at, end_at, all_day, location, status, updated_at, reminder_minutes, contact:contacts(id, first_name, last_name, phone)')
    .eq('account_id', feed.account_id).is('deleted_at', null).in('kind', kinds).neq('status', 'cancelled')
    .or(`owner_id.eq.${feed.user_id},participants.cs.{${feed.user_id}}`)
    .gte('start_at', from).lte('start_at', to).order('start_at').limit(2000)
  if (error) return new Response('error', { status: 500 })

  const L: string[] = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Avelon CRM//HE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc('Avelon CRM – ' + user.full_name)}`, 'X-WR-TIMEZONE:Asia/Jerusalem', 'REFRESH-INTERVAL;VALUE=DURATION:PT15M', 'X-PUBLISHED-TTL:PT15M']
  for (const a of rows ?? []) {
    // משימה שבוצעה לא צריכה להישאר ביומן; פגישה שהתקיימה נשארת
    if (a.kind === 'task' && a.status === 'done') continue
    // deno-lint-ignore no-explicit-any
    const c = a.contact as any
    const name = c ? [c.first_name, c.last_name].filter(Boolean).join(' ') : ''
    const title = `${a.kind === 'meeting' ? 'פגישה' : 'משימה'}${name ? ': ' + name : ''}${a.subject ? ' – ' + a.subject : ''}`
    const desc = [a.body, c?.phone ? 'טלפון: ' + c.phone : '', c ? `כרטיס לקוח: ${APP}/#/contact/${c.id}` : ''].filter(Boolean).join('\n')
    const start = new Date(a.start_at)
    const end = a.end_at ? new Date(a.end_at) : new Date(start.getTime() + (a.kind === 'meeting' ? 60 : 30) * 6e4)
    L.push('BEGIN:VEVENT', `UID:${a.id}@progreece-crm`, `DTSTAMP:${stamp(a.updated_at ?? start)}`, `LAST-MODIFIED:${stamp(a.updated_at ?? start)}`)
    if (a.all_day) L.push(`DTSTART;VALUE=DATE:${day(start)}`, `DTEND;VALUE=DATE:${day(new Date(start.getTime() + 864e5))}`)
    else L.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(end > start ? end : new Date(start.getTime() + 30 * 6e4))}`)
    L.push(`SUMMARY:${esc(title)}`)
    if (desc) L.push(`DESCRIPTION:${esc(desc)}`)
    if (a.location) L.push(`LOCATION:${esc(a.location)}`)
    if (c) L.push(`URL:${APP}/#/contact/${c.id}`)
    const rem = a.reminder_minutes ?? (a.kind === 'meeting' ? 30 : null)
    if (rem != null) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:-PT${rem}M`, 'END:VALARM')
    L.push('END:VEVENT')
  }
  L.push('END:VCALENDAR')
  return new Response(L.map(fold).join('\r\n') + '\r\n', { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store', 'content-disposition': 'inline; filename="crm.ics"' } })
})

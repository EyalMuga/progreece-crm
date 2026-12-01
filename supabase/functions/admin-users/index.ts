// ניהול משתמשים בידי אדמין החשבון: הוספת משתמש עם סיסמה (בלי אימות מייל), החלפת סיסמה, חסימה והפעלה.
// כל משתמש יכול להחליף גם את הסיסמה של עצמו.
// פריסה: supabase functions deploy admin-users --no-verify-jwt (המשתמש נבדק בתוך הפונקציה)
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })
const roles = ['admin', 'manager', 'rep', 'callcenter']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ error: 'use POST' }, 405)
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: au } = await admin.auth.getUser(jwt)
  if (!au?.user) return json({ error: 'צריך להתחבר' }, 401)
  const { data: me } = await admin.from('users').select('id, account_id, role, is_active').eq('id', au.user.id).is('deleted_at', null).maybeSingle()
  if (!me?.is_active) return json({ error: 'אין הרשאה' }, 403)
  const isAdmin = me.role === 'admin'
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const password = String(b.password ?? '')
  const pwOk = password.length >= 8

  // משתמש היעד חייב להיות באותו חשבון
  const target = async (id: string) => {
    const { data } = await admin.from('users').select('id, account_id, role').eq('id', id).maybeSingle()
    return data && data.account_id === me.account_id ? data : null
  }

  try {
    switch (b.action) {
      case 'create': {
        if (!isAdmin) return json({ error: 'רק אדמין מוסיף משתמשים' }, 403)
        const email = String(b.email ?? '').trim().toLowerCase(), name = String(b.full_name ?? '').trim(), role = String(b.role ?? 'rep')
        if (!/^\S+@\S+\.\S+$/.test(email) || !name || !roles.includes(role)) return json({ error: 'חסרים שם, מייל או תפקיד תקינים' }, 400)
        if (!pwOk) return json({ error: 'הסיסמה צריכה לפחות 8 תווים' }, 400)
        let uid: string | undefined
        const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } })
        if (created.error) {
          // המייל כבר רשום (למשל נרשם ולא סיים): אם הוא לא שייך לאף חשבון, מצרפים אותו ומעדכנים סיסמה
          const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
          const existing = list?.users.find((u) => u.email?.toLowerCase() === email)
          if (!existing) throw new Error(created.error.message)
          const { data: taken } = await admin.from('users').select('account_id').eq('id', existing.id).maybeSingle()
          if (taken) return json({ error: taken.account_id === me.account_id ? 'המשתמש כבר קיים במערכת' : 'המייל הזה שייך לחשבון אחר' }, 409)
          const upd = await admin.auth.admin.updateUserById(existing.id, { password, email_confirm: true })
          if (upd.error) throw new Error(upd.error.message)
          uid = existing.id
        } else uid = created.data.user?.id
        const { error } = await admin.from('users').insert({ id: uid, account_id: me.account_id, full_name: name, email, role, phone: b.phone || null })
        if (error) throw new Error(error.message)
        return json({ ok: true, id: uid })
      }
      case 'set_password': {
        const id = String(b.user_id ?? me.id)
        if (id !== me.id && !isAdmin) return json({ error: 'רק אדמין מחליף סיסמה למשתמש אחר' }, 403)
        if (!(await target(id))) return json({ error: 'משתמש לא נמצא' }, 404)
        if (!pwOk) return json({ error: 'הסיסמה צריכה לפחות 8 תווים' }, 400)
        const r = await admin.auth.admin.updateUserById(id, { password })
        if (r.error) throw new Error(r.error.message)
        return json({ ok: true })
      }
      case 'set_active': {
        if (!isAdmin) return json({ error: 'רק אדמין' }, 403)
        const id = String(b.user_id ?? '')
        if (id === me.id) return json({ error: 'אי אפשר לחסום את עצמך' }, 400)
        if (!(await target(id))) return json({ error: 'משתמש לא נמצא' }, 404)
        const active = !!b.active
        const r = await admin.auth.admin.updateUserById(id, { ban_duration: active ? 'none' : '876000h' })   // משתמש חסום לא יכול להתחבר
        if (r.error) throw new Error(r.error.message)
        await admin.from('users').update({ is_active: active }).eq('id', id)
        return json({ ok: true })
      }
      default: return json({ error: 'unknown action' }, 400)
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

// חיבור פייסבוק בלחיצה (Facebook Login): האדמין מתחבר, בוחר עמוד, והעמוד נרשם לשליחת לידים (leadgen) לאפליקציה.
//   POST { action: 'status' | 'start' | 'subscribe' | 'disconnect', page_id? }   עם Authorization של משתמש אדמין
//   GET  ?code=&state=    חזרה מפייסבוק אחרי ההתחברות (זו כתובת ה-Redirect URI שמגדירים באפליקציה)
// סודות: FB_APP_SECRET (חובה), FB_APP_ID (לא חובה, יש ברירת מחדל).
// פריסה: supabase functions deploy facebook --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2'

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const APP = 'https://progreece-crm.vercel.app'
const APP_ID = Deno.env.get('FB_APP_ID') || '1620493182690730'
const SECRET = Deno.env.get('FB_APP_SECRET') ?? ''
const REDIRECT = `${URL_}/functions/v1/facebook`
const G = 'https://graph.facebook.com/v21.0'
const SCOPES = 'pages_show_list,pages_read_engagement,pages_manage_metadata,leads_retrieval,pages_manage_ads,ads_read,business_management'
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } })
const back = (q: string) => new Response(null, { status: 302, headers: { location: `${APP}/?fb=${encodeURIComponent(q)}#/settings` } })
// deno-lint-ignore no-explicit-any
const graph = async (path: string, init?: RequestInit): Promise<any> => {
  const r = await fetch(`${G}/${path}`, init)
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d?.error?.message ?? 'שגיאה מפייסבוק')
  return d
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })

  // חזרה מפייסבוק
  if (req.method === 'GET') {
    const u = new URL(req.url)
    const state = u.searchParams.get('state') ?? '', code = u.searchParams.get('code') ?? ''
    if (u.searchParams.get('error')) return back('cancelled')
    if (!state || !code) return back('error')
    const { data: st } = await admin.from('fb_oauth_states').delete().eq('state', state).gt('expires_at', new Date().toISOString()).select('account_id, user_id').maybeSingle()
    if (!st) return back('expired')
    try {
      const short = await graph(`oauth/access_token?client_id=${APP_ID}&client_secret=${encodeURIComponent(SECRET)}&redirect_uri=${encodeURIComponent(REDIRECT)}&code=${encodeURIComponent(code)}`)
      const long = await graph(`oauth/access_token?grant_type=fb_exchange_token&client_id=${APP_ID}&client_secret=${encodeURIComponent(SECRET)}&fb_exchange_token=${encodeURIComponent(short.access_token)}`)
      // טוקן עמוד שנגזר מטוקן משתמש ארוך-טווח אינו פג
      const pages: { id: string; name: string; access_token: string }[] = []
      let next: string | null = `me/accounts?fields=id,name,access_token&limit=100&access_token=${encodeURIComponent(long.access_token)}`
      while (next && pages.length < 500) {
        const d = await graph(next)
        pages.push(...(d.data ?? []))
        next = d.paging?.next ? String(d.paging.next).replace(`${G}/`, '') : null
      }
      if (!pages.length) return back('nopages')
      for (const p of pages) {
        const { data: ex } = await admin.from('fb_pages').select('account_id').eq('page_id', p.id).maybeSingle()
        if (ex && ex.account_id !== st.account_id) continue   // עמוד שכבר מחובר לחשבון אחר
        if (ex) await admin.from('fb_pages').update({ name: p.name, access_token: p.access_token, connected_by: st.user_id, updated_at: new Date().toISOString() }).eq('page_id', p.id)
        else await admin.from('fb_pages').insert({ page_id: p.id, account_id: st.account_id, name: p.name, access_token: p.access_token, connected_by: st.user_id })
      }
      return back('ok')
    } catch (_e) { return back('error') }
  }

  if (req.method !== 'POST') return json({ error: 'use POST' }, 405)
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: au } = await admin.auth.getUser(jwt)
  if (!au?.user) return json({ error: 'צריך להתחבר' }, 401)
  const { data: me } = await admin.from('users').select('id, account_id, role, is_active').eq('id', au.user.id).is('deleted_at', null).maybeSingle()
  if (!me?.is_active || me.role !== 'admin') return json({ error: 'רק אדמין מחבר את פייסבוק' }, 403)
  // deno-lint-ignore no-explicit-any
  const b = await req.json().catch(() => ({})) as Record<string, any>
  const list = async () => {
    const { data } = await admin.from('fb_pages').select('page_id, name, subscribed, connected_at').eq('account_id', me.account_id).order('name')
    return data ?? []
  }
  const pageOf = async (id: string) => {
    const { data } = await admin.from('fb_pages').select('page_id, access_token').eq('account_id', me.account_id).eq('page_id', String(id ?? '')).maybeSingle()
    return data
  }

  try {
    switch (b.action) {
      case 'status':
        return json({ ready: !!SECRET, redirect: REDIRECT, pages: await list() })
      case 'start': {
        if (!SECRET) return json({ error: 'חסר הסוד FB_APP_SECRET ב-Supabase' }, 400)
        const state = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')
        await admin.from('fb_oauth_states').delete().lt('expires_at', new Date().toISOString())
        const { error } = await admin.from('fb_oauth_states').insert({ state, account_id: me.account_id, user_id: me.id })
        if (error) throw new Error(error.message)
        return json({ url: `https://www.facebook.com/v21.0/dialog/oauth?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT)}&state=${state}&response_type=code&scope=${SCOPES}` })
      }
      case 'subscribe': {
        const p = await pageOf(b.page_id)
        if (!p) return json({ error: 'העמוד לא נמצא' }, 404)
        await graph(`${p.page_id}/subscribed_apps?subscribed_fields=leadgen&access_token=${encodeURIComponent(p.access_token)}`, { method: 'POST' })
        await admin.from('fb_pages').update({ subscribed: true, updated_at: new Date().toISOString() }).eq('page_id', p.page_id)
        return json({ ok: true, pages: await list() })
      }
      case 'disconnect': {
        const p = await pageOf(b.page_id)
        if (!p) return json({ error: 'העמוד לא נמצא' }, 404)
        // גם אם פייסבוק מסרב (טוקן שבוטל), מוחקים אצלנו
        await graph(`${p.page_id}/subscribed_apps?access_token=${encodeURIComponent(p.access_token)}`, { method: 'DELETE' }).catch(() => null)
        await admin.from('fb_pages').delete().eq('page_id', p.page_id)
        return json({ ok: true, pages: await list() })
      }
      default:
        return json({ error: 'unknown action' }, 400)
    }
  } catch (e) { return json({ error: (e as Error).message }, 400) }
})

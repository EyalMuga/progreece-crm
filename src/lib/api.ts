import type { Api } from './types'
import { demoApi } from './demoApi'
import { createSupabaseApi } from './supabaseApi'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** עם פרטי Supabase => מערכת אמיתית. בלי => מצב הדגמה. */
// ?demo=1 מציג את מצב ההדגמה גם כשהמערכת מחוברת לבסיס נתונים
const forceDemo = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('demo') === '1'
export const api: Api = url && key && !forceDemo ? createSupabaseApi(url, key) : demoApi

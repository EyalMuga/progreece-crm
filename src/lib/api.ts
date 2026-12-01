import type { Api } from './types'
import { demoApi } from './demoApi'
import { createSupabaseApi } from './supabaseApi'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** עם פרטי Supabase => מערכת אמיתית. בלי => מצב הדגמה. */
export const api: Api = url && key ? createSupabaseApi(url, key) : demoApi

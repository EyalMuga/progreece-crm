import type { ActivityKind, LeadStatus, Role } from './types'

export const kindLabel: Record<ActivityKind, string> = {
  task: 'משימה', meeting: 'פגישה', note: 'הערה', call: 'שיחה', email: 'דוא"ל', service: 'בקשת שירות',
  lead: 'ליד', sms: 'SMS', whatsapp: 'וואטסאפ',
}
export const leadStatusLabel: Record<LeadStatus, string> = { new: 'לא טופל', handled: 'טופל', not_relevant: 'לא רלוונטי' }
export const roleLabel: Record<Role, string> = { admin: 'אדמין', manager: 'מנהל מכירות', rep: 'נציג', callcenter: 'מוקד' }

const dFmt = new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' })
const tFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })
export const fmtDate = (s?: string | null) => (s ? dFmt.format(new Date(s)) : '')
export const fmtTime = (s?: string | null) => (s ? tFmt.format(new Date(s)) : '')
export const fmtDateTime = (s?: string | null) => (s ? `${dFmt.format(new Date(s))} ${tFmt.format(new Date(s))}` : '')
export const fmtDay = (d: Date) => dayFmt.format(d)

export function timeAgo(s?: string | null) {
  if (!s) return ''
  const m = Math.round((Date.now() - new Date(s).getTime()) / 60000)
  if (m < 1) return 'עכשיו'
  if (m < 60) return `לפני ${m} דק׳`
  if (m < 1440) return `לפני ${Math.round(m / 60)} שע׳`
  return `לפני ${Math.round(m / 1440)} ימים`
}
export function fmtDuration(sec?: number | null) {
  if (sec == null) return ''
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} דק׳`
  if (sec < 86400) return `${(sec / 3600).toFixed(1)} שע׳`
  return `${Math.round(sec / 86400)} ימים`
}
export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
export const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x }
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const startOfWeek = (d: Date) => addDays(startOfDay(d), -d.getDay())
export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()
/** ערך ל-<input type="datetime-local"> בזמן מקומי */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const toDateInput = (d: Date) => toLocalInput(d).slice(0, 10)
export const waLink = (e164?: string | null) => (e164 ? `https://wa.me/${e164.replace(/\D/g, '')}` : undefined)

export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** כתובת כרטיס מתעניין שנפתח בכרטיסייה נפרדת */
export const contactHref = (id: string) => `${location.pathname}${location.search}#/contact/${id}`

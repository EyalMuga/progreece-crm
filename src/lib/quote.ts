// חישוב הצעת מחיר ותשואה לדירה, לפי הפרמטרים של החברה (או של הפרויקט, או מה שהותאם ללקוח בפגישה).
// עלויות רכישה: אחוז משווי הנכס נטו, סכום קבוע, או סכום למ"ר ברוטו; לכל אחת אפשר להוסיף מע"מ.
// כשהמחיר במלאי הוא מחיר סופי, שווי הנכס נטו נגזר ממנו: (מחיר − קבועים) / (1 + סכום האחוזים).
// הוצאות השכרה: אחוז מההכנסה ברוטו או סכום קבוע לשנה, בנפרד לטווח קצר ולטווח ארוך.
import { tx } from './i18n'
import type { CalcLine, CalcModel, RentScenario, Unit, UnitRent } from './types'

export const calcDefaults = (): CalcModel => ({
  vat_pct: 24,
  price_includes_costs: true,
  purchase: [
    { id: 'tax', label: tx('מס רכישה'), kind: 'pct', value: 3.09 },
    { id: 'lawyer', label: tx('עורך דין'), kind: 'pct', value: 1, vat: true },
    { id: 'notary', label: tx('נוטריון'), kind: 'pct', value: 2, vat: true },
    { id: 'broker', label: tx('תיווך'), kind: 'pct', value: 2, vat: true },
    { id: 'furnish', label: tx('ריהוט'), kind: 'per_sqm', value: 100 },
  ],
  short: { days: 365, lines: [
    { id: 'mgmt', label: tx('דמי ניהול'), kind: 'pct', value: 25 },
    { id: 'extra', label: tx('הוצאה נוספת: חשבונות חשמל מים ועוד'), kind: 'pct', value: 10 },
  ] },
  long: { lines: [{ id: 'mgmt', label: tx('דמי ניהול'), kind: 'pct', value: 10 }] },
})

/** ממיר גם את הצורה הישנה (tax_pct, mgmt_pct...) לצורה החדשה */
export function normalizeCalc(c: unknown): CalcModel | null {
  if (!c || typeof c !== 'object') return null
  const o = c as Record<string, unknown>
  if (Array.isArray(o.purchase)) {
    const d = calcDefaults()
    const m = o as unknown as Partial<CalcModel>
    return { vat_pct: Number(m.vat_pct ?? d.vat_pct), price_includes_costs: m.price_includes_costs !== false, purchase: m.purchase ?? [], short: { days: Number(m.short?.days ?? 365), lines: m.short?.lines ?? [] }, long: { lines: m.long?.lines ?? [] } }
  }
  if (!('tax_pct' in o) && !('mgmt_pct' in o)) return null
  const d = calcDefaults(), n = (k: string, def: number) => (o[k] == null || o[k] === '' ? def : Number(o[k]))
  const set = (l: CalcLine[], id: string, v: number) => l.map((x) => (x.id === id ? { ...x, value: v } : x))
  let p = d.purchase
  for (const [id, k, def] of [['tax', 'tax_pct', 3.09], ['lawyer', 'lawyer_pct', 1], ['notary', 'notary_pct', 2], ['broker', 'broker_pct', 2], ['furnish', 'furnish_per_sqm', 100]] as const) p = set(p, id, n(k, def))
  return { vat_pct: n('vat_pct', 24), price_includes_costs: o.price_includes_costs !== false, purchase: p,
    short: { days: n('days', 365), lines: set(set(d.short.lines, 'mgmt', n('mgmt_pct', 25)), 'extra', n('extra_pct', 10)) }, long: { lines: set(d.long.lines, 'mgmt', n('mgmt_pct', 25)) } }
}
/** פרמטרים של הפרויקט אם הוגדרו, אחרת של החברה, אחרת ברירת המחדל */
export const resolveCalc = (account?: unknown, project?: unknown): CalcModel => normalizeCalc(project) ?? normalizeCalc(account) ?? calcDefaults()

export const scenarioKeys = ['low', 'mid', 'high'] as const
export type ScenarioKey = (typeof scenarioKeys)[number]

export interface LineResult { id: string; label: string; kind: CalcLine['kind']; value: number; vat: number | null; amount: number }
export interface ScenarioResult {
  key: ScenarioKey; night: number; occ: number; days: number; nights: number
  gross: number; expenses: LineResult[]; net: number; monthly: number; grossYield: number; netYield: number
}
export interface Quote {
  total: number; net: number
  /** עלויות הרכישה (בלי שורות למ"ר, כמו ריהוט) */
  costs: number; costsPct: number
  /** שורות למ"ר (ריהוט) */
  furnish: number
  lines: LineResult[]
  scenarios: ScenarioResult[]
  long: { monthly: number; yearly: number; expenses: LineResult[]; net: number; grossYield: number; netYield: number } | null
}

const r2 = (n: number) => Math.round(n * 100) / 100
const active = (l: CalcLine[]) => l.filter((x) => x.on !== false && Number(x.value))

/** חישוב מלא. override: מחיר ללילה / תפוסה שהמשקיע שינה במקום מה שבדירה */
export function quote(u: Pick<Unit, 'list_price' | 'sqm' | 'rent'>, model?: CalcModel | null, override?: Partial<Record<ScenarioKey, RentScenario>>): Quote {
  const c = model ?? calcDefaults()
  const sqm = u.sqm ?? 0, price = u.list_price ?? 0
  const vf = (l: CalcLine) => (l.vat ? 1 + c.vat_pct / 100 : 1)
  const buy = active(c.purchase)
  const pctSum = buy.filter((l) => l.kind === 'pct').reduce((s, l) => s + (Number(l.value) / 100) * vf(l), 0)
  const fixedSum = buy.filter((l) => l.kind !== 'pct').reduce((s, l) => s + Number(l.value) * (l.kind === 'per_sqm' ? sqm : 1) * vf(l), 0)
  const net = c.price_includes_costs ? Math.max(0, (price - fixedSum) / (1 + pctSum)) : price
  const lines: LineResult[] = [
    { id: 'net', label: tx('שווי הנכס (נטו)'), kind: 'fixed', value: net, vat: null, amount: net },
    ...buy.map((l) => ({ id: l.id, label: l.label, kind: l.kind, value: Number(l.value), vat: l.vat ? c.vat_pct : 0,
      amount: (l.kind === 'pct' ? (net * Number(l.value)) / 100 : Number(l.value) * (l.kind === 'per_sqm' ? sqm : 1)) * vf(l) })),
  ]
  const costs = lines.slice(1).filter((l) => l.kind !== 'per_sqm').reduce((s, l) => s + l.amount, 0)
  const furnish = lines.filter((l) => l.kind === 'per_sqm').reduce((s, l) => s + l.amount, 0)
  const total = c.price_includes_costs ? price : net + costs + furnish
  const exp = (gross: number, ls: CalcLine[]): LineResult[] => active(ls).map((l) => ({ id: l.id, label: l.label, kind: l.kind, value: Number(l.value), vat: l.vat ? c.vat_pct : 0,
    amount: (l.kind === 'pct' ? (gross * Number(l.value)) / 100 : Number(l.value)) * vf(l) }))
  const y = (n: number) => (total ? r2((n / total) * 100) : 0)
  const days = Number(c.short.days) || 365
  const sc = u.rent?.short ?? {}
  const scenarios = scenarioKeys.map((key): ScenarioResult | null => {
    const s = { ...sc[key], ...override?.[key] }
    const night = Number(s.night) || 0, occ = Number(s.occ) || 0
    if (!night || !occ) return null
    // כמו בקובץ: ההכנסה לפי לילות לא מעוגלים; מספר הלילות מוצג מעוגל
    const exact = (days * occ) / 100, gross = exact * night, ex = exp(gross, c.short.lines)
    const n = gross - ex.reduce((a, l) => a + l.amount, 0)
    return { key, night, occ, days, nights: Math.round(exact), gross, expenses: ex, net: n, monthly: n / 12, grossYield: y(gross), netYield: y(n) }
  }).filter((x): x is ScenarioResult => !!x)
  const m = Number(u.rent?.long?.monthly) || 0
  const long = m ? (() => { const yearly = m * 12, ex = exp(yearly, c.long.lines), n = yearly - ex.reduce((a, l) => a + l.amount, 0); return { monthly: m, yearly, expenses: ex, net: n, grossYield: y(yearly), netYield: y(n) } })() : null
  return { total, net, costs, costsPct: net ? r2((costs / net) * 100) : 0, furnish, lines, scenarios, long }
}

/** ניקוי צפי השכירות לפני שמירה: מספרים בלבד, בלי תרחישים ריקים */
export function cleanRent(r?: UnitRent): UnitRent {
  const num = (v: unknown) => (v === '' || v == null || Number.isNaN(Number(v)) ? undefined : Number(v))
  const short = Object.fromEntries(scenarioKeys.map((k) => [k, { night: num(r?.short?.[k]?.night), occ: num(r?.short?.[k]?.occ) }]).filter(([, v]) => (v as { night?: number }).night || (v as { occ?: number }).occ))
  return { mode: r?.mode ?? 'short', short, ...(num(r?.long?.monthly) ? { long: { monthly: num(r?.long?.monthly) } } : {}) }
}

/** תיאור קצר של שורה: "3.09%", "€100 למ"ר", "€500" */
export const lineValue = (l: Pick<CalcLine, 'kind' | 'value'>, rental = false) =>
  l.kind === 'pct' ? `${Number(l.value)}%` : l.kind === 'per_sqm' ? tx('€{0} למ"ר', l.value) : rental ? tx('€{0} לשנה', l.value) : `€${Number(l.value).toLocaleString('en-US')}`

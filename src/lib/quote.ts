// חישוב הצעת מחיר לדירה, כמו קובץ ה-PDF של פרו גריס:
// מחיר המחירון הוא המחיר הסופי (כולל הוצאות רכישה וריהוט), ושווי הנכס נטו נגזר ממנו.
// עו"ד, נוטריון ותיווך הם אחוז משווי הנכס + מע"מ; מס רכישה בלי מע"מ; ריהוט לפי מ"ר ברוטו.
import type { ProjectCalc, RentScenario, Unit, UnitRent } from './types'

export const calcDefaults: Required<ProjectCalc> = {
  tax_pct: 3.09, lawyer_pct: 1, notary_pct: 2, broker_pct: 2, vat_pct: 24,
  furnish_per_sqm: 100, mgmt_pct: 25, extra_pct: 10, days: 365, price_includes_costs: true,
}
export const scenarioKeys = ['low', 'mid', 'high'] as const
export type ScenarioKey = (typeof scenarioKeys)[number]

export interface CostLine { key: 'net' | 'tax' | 'lawyer' | 'notary' | 'broker' | 'furnish'; pct: number | null; vat: number | null; amount: number }
export interface ScenarioResult {
  key: ScenarioKey; night: number; occ: number; days: number; nights: number
  gross: number; mgmt: number; extra: number; net: number; monthly: number; grossYield: number; netYield: number
}
export interface Quote {
  total: number; net: number; costs: number; costsPct: number; furnish: number; lines: CostLine[]
  scenarios: ScenarioResult[]
  long: { monthly: number; yearly: number; mgmt: number; net: number; grossYield: number; netYield: number } | null
}

const r2 = (n: number) => Math.round(n * 100) / 100
export const withDefaults = (c?: ProjectCalc | null): Required<ProjectCalc> => ({ ...calcDefaults, ...Object.fromEntries(Object.entries(c ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== '')) } as Required<ProjectCalc>)

/** חישוב מלא. scenarios מקבל ערכים שהמשקיע שינה (מחיר ללילה / תפוסה) במקום מה שבדירה */
export function quote(u: Pick<Unit, 'list_price' | 'sqm' | 'rent'>, calc?: ProjectCalc | null, override?: Partial<Record<ScenarioKey, RentScenario>>): Quote {
  const c = withDefaults(calc)
  const vat = c.vat_pct / 100
  const pctOnNet = c.tax_pct / 100 + (c.lawyer_pct + c.notary_pct + c.broker_pct) / 100 * (1 + vat)
  const furnish = (u.sqm ?? 0) * c.furnish_per_sqm
  const price = u.list_price ?? 0
  // מחיר כולל => נטו; או מחיר נטו => כולל
  const net = c.price_includes_costs ? Math.max(0, (price - furnish) / (1 + pctOnNet)) : price
  const line = (key: CostLine['key'], pct: number, withVat: boolean): CostLine => ({ key, pct, vat: withVat ? c.vat_pct : 0, amount: net * pct / 100 * (withVat ? 1 + vat : 1) })
  const lines: CostLine[] = [
    { key: 'net', pct: null, vat: null, amount: net },
    line('tax', c.tax_pct, false), line('lawyer', c.lawyer_pct, true), line('notary', c.notary_pct, true), line('broker', c.broker_pct, true),
    { key: 'furnish', pct: null, vat: null, amount: furnish },
  ]
  const costs = lines.slice(1, 5).reduce((s, l) => s + l.amount, 0)
  const total = c.price_includes_costs ? price : net + costs + furnish
  const sc = u.rent?.short ?? {}
  const scenarios = scenarioKeys.map((key): ScenarioResult | null => {
    const s = { ...sc[key], ...override?.[key] }
    const night = Number(s.night) || 0, occ = Number(s.occ) || 0
    if (!night || !occ) return null
    // כמו בקובץ: ההכנסה לפי לילות לא מעוגלים; מספר הלילות מוצג מעוגל
    const exact = c.days * occ / 100, nights = Math.round(exact)
    const gross = exact * night, mgmt = gross * c.mgmt_pct / 100, extra = gross * c.extra_pct / 100, n = gross - mgmt - extra
    return { key, night, occ, days: c.days, nights, gross, mgmt, extra, net: n, monthly: n / 12, grossYield: total ? r2(gross / total * 100) : 0, netYield: total ? r2(n / total * 100) : 0 }
  }).filter((x): x is ScenarioResult => !!x)
  const m = Number(u.rent?.long?.monthly) || 0
  const long = m ? (() => { const yearly = m * 12, mgmt = yearly * c.mgmt_pct / 100, n = yearly - mgmt; return { monthly: m, yearly, mgmt, net: n, grossYield: total ? r2(yearly / total * 100) : 0, netYield: total ? r2(n / total * 100) : 0 } })() : null
  return { total, net, costs, costsPct: net ? r2(costs / net * 100) : 0, furnish, lines, scenarios, long }
}

/** ניקוי צפי השכירות לפני שמירה: מספרים בלבד, בלי תרחישים ריקים */
export function cleanRent(r?: UnitRent): UnitRent {
  const num = (v: unknown) => (v === '' || v == null || Number.isNaN(Number(v)) ? undefined : Number(v))
  const short = Object.fromEntries(scenarioKeys.map((k) => [k, { night: num(r?.short?.[k]?.night), occ: num(r?.short?.[k]?.occ) }]).filter(([, v]) => (v as { night?: number }).night || (v as { occ?: number }).occ))
  return { mode: r?.mode ?? 'short', short, ...(num(r?.long?.monthly) ? { long: { monthly: num(r?.long?.monthly) } } : {}) }
}

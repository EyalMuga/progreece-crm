// פעולות מכירה מתוך המלאי: שריון דירה ללקוח, ביטול שריון, ותיעוד הצעת מחיר בכרטיס הלקוח.
// שריון = הזדמנות מכירה פתוחה עם הדירה; המערכת מסמנת את הדירה כשמורה אוטומטית, ומשחררת אותה כשההזדמנות מבוטלת.
import { api } from './api'
import { tx } from './i18n'
import type { CalcModel, PipelineStage, Project, Unit } from './types'
import { quote } from './quote'

export interface ClientRef { id: string; name: string }
const euro = (n: number) => `€${Math.round(n).toLocaleString('en-US')}`
const stageFor = (stages: PipelineStage[], ...names: string[]) => {
  const open = stages.filter((s) => s.kind === 'open' && s.is_active !== false)
  for (const n of names) { const s = open.find((x) => (x.name_he ?? x.name).includes(n)); if (s) return s.id }
  return open[0]?.id ?? null
}

export async function reserveUnit(o: { client: ClientRef; unit: Unit; price: number | null; project: Project; stages: PipelineStage[]; userId: string }) {
  await api.saveSetting('opportunities', {
    contact_id: o.client.id, project_id: o.project.id, unit_id: o.unit.id, stage_id: stageFor(o.stages, 'שריון', 'הצעת מחיר', 'משא ומתן'),
    owner_id: o.userId, price: o.price, currency: 'EUR', status: 'open', custom: { notes: tx('שוריין בפגישה') },
  })
  await api.createActivity({ kind: 'note', contact_id: o.client.id, owner_id: o.userId, status: 'done', unit_id: o.unit.id,
    subject: tx('שריון דירה'), body: tx('שוריינה דירה {0} בפרויקט {1}{2}', o.unit.unit_number, o.project.name, o.price ? `, ${euro(o.price)}` : '') })
}

export async function releaseUnit(o: { oppId: string; contactId: string; unit: Unit; project: Project; userId: string }) {
  await api.saveSetting('opportunities', { id: o.oppId, status: 'cancelled' })
  await api.createActivity({ kind: 'note', contact_id: o.contactId, owner_id: o.userId, status: 'done', unit_id: o.unit.id,
    subject: tx('ביטול שריון'), body: tx('השריון על דירה {0} בפרויקט {1} בוטל והדירה חזרה למלאי', o.unit.unit_number, o.project.name) })
}

/** הצעת מחיר בכרטיס הלקוח: הזדמנות מכירה בשלב "הצעת מחיר" עם הדירות שבהצעה (בלי לשריין אותן), והערה עם המספרים */
export async function logQuote(o: { client: ClientRef; units: Unit[]; project: Project; calc: CalcModel; stages: PipelineStage[]; userId: string }) {
  const rows = o.units.map((u) => { const q = quote(u, o.calc); const s = q.scenarios.find((x) => x.key === 'mid') ?? q.scenarios[0]; return { u, total: q.total, y: s?.netYield ?? q.long?.netYield ?? null } })
  const sum = rows.reduce((a, r) => a + r.total, 0)
  await api.saveSetting('opportunities', {
    contact_id: o.client.id, project_id: o.project.id, unit_id: null, stage_id: stageFor(o.stages, 'הצעת מחיר'), owner_id: o.userId,
    price: o.units.length === 1 ? rows[0].total : sum, currency: 'EUR', status: 'open',
    custom: { notes: tx('הצעת מחיר מהמלאי'), items: rows.map((r) => ({ product: tx('דירה {0}', r.u.unit_number), unit_type: r.u.unit_type ?? undefined, quantity: 1, price: r.total, total: r.total })) },
  })
  await api.createActivity({ kind: 'note', contact_id: o.client.id, owner_id: o.userId, status: 'done',
    subject: tx('הצעת מחיר: {0}', o.project.name),
    body: rows.map((r) => `${tx('דירה {0}', r.u.unit_number)}: ${euro(r.total)}${r.y != null ? ` · ${tx('תשואה נטו {0}%', r.y)}` : ''}`).join('\n') })
}

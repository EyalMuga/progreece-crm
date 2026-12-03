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

/** הזדמנות פתוחה של הלקוח באותו פרויקט שעוד לא קשורה לדירה (למשל מהצעת מחיר קודמת): נמשיך אותה במקום לפתוח חדשה */
async function openDeal(contactId: string, projectId: string) {
  const list = await api.listOpportunities({ contactId, status: 'open' })
  return list.find((x) => x.project_id === projectId && !x.unit_id) ?? null
}

/** שריון: הזדמנות פתוחה עם הדירה (הדירה מסומנת כשמורה אוטומטית), עד תאריך, ומשימה לנציג לבדוק את השריון באותו יום */
export async function reserveUnit(o: { client: ClientRef; unit: Unit; price: number | null; project: Project; stages: PipelineStage[]; userId: string; until: string }) {
  const prev = await openDeal(o.client.id, o.project.id)
  await api.saveSetting('opportunities', {
    ...(prev ? { id: prev.id, custom: { ...(prev.custom ?? {}), notes: [prev.custom?.notes, tx('שוריין בפגישה')].filter(Boolean).join('\n') } } : { custom: { notes: tx('שוריין בפגישה') } }),
    contact_id: o.client.id, project_id: o.project.id, unit_id: o.unit.id, stage_id: stageFor(o.stages, 'שריון', 'הצעת מחיר', 'משא ומתן'),
    owner_id: prev?.owner_id ?? o.userId, price: o.price, currency: 'EUR', status: 'open', expected_close: o.until,
  })
  await api.createActivity({ kind: 'note', contact_id: o.client.id, owner_id: o.userId, status: 'done', unit_id: o.unit.id,
    subject: tx('שריון דירה'), body: tx('שוריינה דירה {0} בפרויקט {1}{2}, עד {3}', o.unit.unit_number, o.project.name, o.price ? `, ${euro(o.price)}` : '', new Date(o.until).toLocaleDateString('he-IL')) })
  const at = new Date(`${o.until}T10:00:00`)
  await api.createActivity({ kind: 'task', contact_id: o.client.id, owner_id: o.userId, status: 'open', unit_id: o.unit.id, start_at: at.toISOString(), end_at: new Date(at.getTime() + 30 * 6e4).toISOString(),
    subject: tx('השריון על דירה {0} מסתיים היום: להתקדם לחוזה או לשחרר', o.unit.unit_number), body: null })
}

/** סגירת עסקה: השריון הופך לעסקה שנסגרה והדירה מסומנת כנמכרה */
export async function markSold(o: { oppId: string; contactId: string; unit: Unit; project: Project; stages: PipelineStage[]; userId: string }) {
  await api.saveSetting('opportunities', { id: o.oppId, status: 'won', stage_id: o.stages.find((s) => s.kind === 'won')?.id ?? null })
  await api.createActivity({ kind: 'note', contact_id: o.contactId, owner_id: o.userId, status: 'done', unit_id: o.unit.id,
    subject: tx('עסקה נסגרה'), body: tx('דירה {0} בפרויקט {1} סומנה כנמכרה', o.unit.unit_number, o.project.name) })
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
  // הצעה נוספת לאותו לקוח באותו פרויקט מעדכנת את ההזדמנות הקיימת, כדי שהכרטיס לא יתמלא בכפילויות
  const prev = await openDeal(o.client.id, o.project.id)
  await api.saveSetting('opportunities', {
    ...(prev ? { id: prev.id } : {}),
    contact_id: o.client.id, project_id: o.project.id, unit_id: null, stage_id: stageFor(o.stages, 'הצעת מחיר'), owner_id: prev?.owner_id ?? o.userId,
    price: o.units.length === 1 ? rows[0].total : sum, currency: 'EUR', status: 'open',
    custom: { ...(prev?.custom ?? {}), notes: prev?.custom?.notes ?? tx('הצעת מחיר מהמלאי'), items: rows.map((r) => ({ product: tx('דירה {0}', r.u.unit_number), unit_type: r.u.unit_type ?? undefined, quantity: 1, price: r.total, total: r.total })) },
  })
  await api.createActivity({ kind: 'note', contact_id: o.client.id, owner_id: o.userId, status: 'done',
    subject: tx('הצעת מחיר: {0}', o.project.name),
    body: rows.map((r) => `${tx('דירה {0}', r.u.unit_number)}: ${euro(r.total)}${r.y != null ? ` · ${tx('תשואה נטו {0}%', r.y)}` : ''}`).join('\n') })
}

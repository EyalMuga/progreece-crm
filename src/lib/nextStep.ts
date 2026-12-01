import { api } from './api'

/** "כל ליד מסתיים בצעד הבא": אחרי פעולה על מתעניין בודקים שנשארה לו משימה או פגישה פתוחה. אם לא, נפתח חלון "מה הצעד הבא". */
const EVENT = 'crm:next-step'
let enabled = false
export const setNextStepRule = (on: boolean) => { enabled = on }
export const nextStepRuleOn = () => enabled

export function requestNextStep(contactId: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { contactId } }))
}
export function onNextStep(cb: (contactId: string) => void) {
  const h = (e: Event) => cb((e as CustomEvent<{ contactId: string }>).detail.contactId)
  window.addEventListener(EVENT, h)
  return () => window.removeEventListener(EVENT, h)
}

/** לקרוא אחרי סימון משימה כבוצעה, הוספת הערה או שיחה. שקט כשהכלל כבוי, כשהמתעניין לא רלוונטי או כשיש לו צעד פתוח. */
export async function checkNextStep(contactId?: string | null) {
  if (!enabled || !contactId) return
  try {
    const [c, open] = await Promise.all([api.getContact(contactId), api.listActivities({ contactId, status: 'open', kinds: ['task', 'meeting'] })])
    if (!c.not_relevant && open.length === 0) requestNextStep(contactId)
  } catch { /* בדיקה בלבד: לא עוצרים את הפעולה שכבר נשמרה */ }
}

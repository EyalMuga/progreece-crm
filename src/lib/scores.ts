import { isEn, txData } from './i18n'
import { useQuery } from '@tanstack/react-query'
import { api } from './api'
import type { ContactScore } from './types'

/** אוסף בקשות ציון מכל השורות שעל המסך לקריאה אחת לשרת */
let queue: { id: string; ok: (s: ContactScore | null) => void; fail: (e: unknown) => void }[] = []
let timer: ReturnType<typeof setTimeout> | null = null
function flush() {
  const batch = queue; queue = []; timer = null
  const ids = [...new Set(batch.map((b) => b.id))]
  api.contactScores(ids).then((rows) => {
    const by = new Map(rows.map((r) => [r.contact_id, localize(r)]))
    for (const b of batch) b.ok(by.get(b.id) ?? null)
  }).catch((e) => { for (const b of batch) b.fail(e) })
}
// הטקסטים של הציון מגיעים מהשרת בעברית; באנגלית מתרגמים אותם לפי המילון
const WAITING = 'ממתין למשימה שנקבעה'
function localize(r: ContactScore): ContactScore {
  if (!isEn) return r
  const a = r.action_text ?? ''
  return {
    ...r,
    action_text: a.startsWith(WAITING) ? txData(WAITING) + a.slice(WAITING.length) : txData(a) || r.action_text,
    suggest_subject: r.suggest_subject ? txData(r.suggest_subject) : r.suggest_subject,
    reasons: r.reasons.map((x) => ({ ...x, t: txData(x.t) })),
  }
}
const load = (id: string) => new Promise<ContactScore | null>((ok, fail) => { queue.push({ id, ok, fail }); timer ??= setTimeout(flush, 25) })

export function useScore(contactId?: string | null) {
  return useQuery({ queryKey: ['contacts', 'score', contactId], queryFn: () => load(contactId!), enabled: !!contactId, staleTime: 60_000 })
}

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
    const by = new Map(rows.map((r) => [r.contact_id, r]))
    for (const b of batch) b.ok(by.get(b.id) ?? null)
  }).catch((e) => { for (const b of batch) b.fail(e) })
}
const load = (id: string) => new Promise<ContactScore | null>((ok, fail) => { queue.push({ id, ok, fail }); timer ??= setTimeout(flush, 25) })

export function useScore(contactId?: string | null) {
  return useQuery({ queryKey: ['contacts', 'score', contactId], queryFn: () => load(contactId!), enabled: !!contactId, staleTime: 60_000 })
}

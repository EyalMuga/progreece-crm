import { createContext, useContext, useEffect, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from './api'
import type { Account, Activity, Lookups, Opportunity, Session, User } from './types'

/* ── סשן ── */
export function useSession() {
  const qc = useQueryClient()
  const q = useQuery<Session>({ queryKey: ['session'], queryFn: () => api.getSession(), staleTime: Infinity })
  // כניסה או יציאה: מוחקים את הנתונים של המשתמש הקודם, וטוענים מחדש את מצב הכניסה.
  // (לא qc.clear(): הוא מוחק גם את שאילתת הכניסה עצמה, ואז המסך לא מתעדכן עד רענון ידני)
  useEffect(() => api.onAuthChange(() => {
    qc.removeQueries({ predicate: (x) => x.queryKey[0] !== 'session' })
    void qc.invalidateQueries({ queryKey: ['session'] })
  }), [qc])
  return q
}

/* ── הקשר האפליקציה אחרי התחברות ── */
interface Ctx {
  user: User; account: Account; lookups: Lookups
  userName: (id?: string | null) => string
  isManager: boolean
  openContact: (id: string | null) => void
  openActivity: (init: ActivityInit | null) => void
  openNewContact: (v: boolean | 'caller') => void
  openOpportunity: (init: OppInit | null) => void
  /** הפרויקט שנבחר בסרגל העליון ('' = כל הפרויקטים). לידים, הזדמנויות וסדר היום מסוננים לפיו. */
  project: string
  setProject: (id: string) => void
}
export interface OppInit { opp?: Opportunity; contactId?: string; contactName?: string }
export interface ActivityInit { activity?: Activity; kind?: 'task' | 'meeting' | 'note'; meetingType?: 'signing'; contactId?: string | null; contactName?: string | null; start?: Date; ownerId?: string; subject?: string }
const AppCtx = createContext<Ctx | null>(null)
export const AppProvider = ({ value, children }: { value: Ctx; children: ReactNode }) => <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
export function useApp() {
  const c = useContext(AppCtx)
  if (!c) throw new Error('AppProvider missing')
  return c
}
export function useLookups() {
  return useQuery<Lookups>({ queryKey: ['lookups'], queryFn: () => api.lookups(), staleTime: 5 * 60_000 })
}

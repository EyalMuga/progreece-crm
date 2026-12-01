import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { ContactQuery } from '../lib/types'
import { fmtDate, timeAgo } from '../lib/util'
import { Badge, Btn, Empty, ErrorNote, Pager, Spinner } from '../components/ui'

type View = 'all' | 'new' | 'care'
const views: [View, string][] = [['all', 'כל המתעניינים'], ['new', 'חדשים (7 ימים)'], ['care', 'דורשים טיפול']]

export default function Contacts() {
  const { lookups, userName, openContact, openNewContact } = useApp()
  const [view, setView] = useState<View>('all')
  const [statusId, setStatusId] = useState(''); const [ownerId, setOwnerId] = useState('')
  const [search, setSearch] = useState(''); const [deb, setDeb] = useState(''); const [page, setPage] = useState(0)
  useEffect(() => { const t = setTimeout(() => setDeb(search), 200); return () => clearTimeout(t) }, [search])
  useEffect(() => setPage(0), [view, statusId, ownerId, deb])
  const q: ContactQuery = { page, pageSize: 50, statusId: statusId || undefined, ownerId: ownerId || undefined, search: deb, onlyNew: view === 'new', needsCare: view === 'care' }
  const list = useQuery({ queryKey: ['contacts', 'list', q], queryFn: () => api.listContacts(q), placeholderData: keepPreviousData })
  const rows = list.data?.rows ?? []

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-ink">מתעניינים</h1>
        <Btn variant="primary" onClick={() => openNewContact(true)}>הוספת מתעניין</Btn>
      </div>
      <div className="card">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="flex overflow-hidden rounded-lg border border-line">
            {views.map(([k, l]) => <button key={k} onClick={() => setView(k)} className={`px-3 py-1.5 text-xs ${view === k ? 'bg-ink text-white' : 'bg-white text-slate-600'}`}>{l}</button>)}
          </div>
          <select aria-label="סטטוס" className="field !w-auto !py-1.5 text-xs" value={statusId} onChange={(e) => setStatusId(e.target.value)}>
            <option value="">כל הסטטוסים</option>{lookups.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select aria-label="בטיפול של" className="field !w-auto !py-1.5 text-xs" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">כל הנציגים</option>{lookups.users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
          <input className="field !w-52 !py-1.5 text-xs" placeholder="שם, טלפון או מייל" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {view === 'care' && <p className="border-b border-line bg-amber-50 px-4 py-2 text-xs text-amber-900">מתעניינים רלוונטיים בלי שום פעילות ב-14 הימים האחרונים.</p>}
        {list.error ? <div className="p-4"><ErrorNote error={list.error} /></div> : list.isLoading ? <Spinner /> : rows.length === 0 ? (
          <Empty title="לא נמצאו מתעניינים" action={<Btn size="sm" onClick={() => openNewContact(true)}>הוספת מתעניין</Btn>} />
        ) : (
          <div className={`overflow-x-auto ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="w-full min-w-max text-right text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr>
                {['שם', 'טלפון', 'מייל', 'סטטוס', 'בטיפול של', 'ישוב', 'תאריך רישום', 'פעילות אחרונה'].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((c) => {
                  const st = lookups.statuses.find((s) => s.id === c.status_id)
                  return (
                    <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => openContact(c.id)}>
                      <td className="px-3 py-2 font-medium text-ink">{c.full_name || 'ללא שם'}</td>
                      <td className="num whitespace-nowrap px-3 py-2 text-right text-slate-700">{c.phone}</td>
                      <td className="px-3 py-2 text-slate-700">{c.email}</td>
                      <td className="px-3 py-2">{st && <Badge color={st.color}>{st.name}</Badge>}</td>
                      <td className="px-3 py-2 text-slate-700">{userName(c.owner_id) || <span className="text-slate-400">לא משויך</span>}</td>
                      <td className="px-3 py-2 text-slate-700">{c.city}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-700">{fmtDate(c.registered_at)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500">{c.last_activity_at ? timeAgo(c.last_activity_at) : 'אין'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {list.data && <Pager page={page} pageSize={50} total={list.data.total} onPage={setPage} />}
      </div>
    </div>
  )
}

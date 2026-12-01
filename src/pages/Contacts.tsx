import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { ContactQuery } from '../lib/types'
import { addDays, downloadCsv, fmtDateTime, timeAgo } from '../lib/util'
import { Badge, Btn, ContactLink, Empty, ErrorNote, Pager, Spinner } from '../components/ui'
import { LeadFlag } from '../components/LeadOrigin'
import { LeadTypeIcon, leadType } from '../components/icons'

type View = 'all' | 'new' | 'care'
const views: [View, string][] = [['all', tx('כל המתעניינים')], ['new', tx('מתעניינים חדשים')], ['care', tx('דורשים טיפול')]]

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
  const ids = rows.map((c) => c.id)
  const lastLead = (id: string) => last.data?.[id]
  const last = useQuery({ queryKey: ['leads', 'latest', ids], queryFn: () => api.latestLeads(ids), enabled: view !== 'new' && ids.length > 0, placeholderData: keepPreviousData })
  const lq = { page, pageSize: 50, from: addDays(new Date(), -30).toISOString(), repIds: ownerId ? [ownerId] : undefined, search: deb }
  const fresh = useQuery({ queryKey: ['leads', 'newContacts', lq], queryFn: () => api.listLeads(lq), enabled: view === 'new', placeholderData: keepPreviousData })
  
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">{tx('מתעניינים')}</h1>
        <Btn variant="primary" onClick={() => openNewContact(true)}>{tx('הוספת מתעניין')}</Btn>
      </div>
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <div className="seg">{views.map(([k, l]) => <button key={k} data-on={view === k} onClick={() => setView(k)}>{l}</button>)}</div>
          <select aria-label={tx('סטטוס')} className="field !w-auto !py-1.5 text-xs" value={statusId} onChange={(e) => setStatusId(e.target.value)}>
            <option value="">{tx('כל הסטטוסים')}</option>{lookups.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select aria-label={tx('בטיפול של')} className="field !w-auto !py-1.5 text-xs" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            <option value="">{tx('כל הנציגים')}</option>{lookups.users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}
          </select>
          <input className="field !w-52 !py-1.5 text-xs" placeholder={tx('שם, טלפון או מייל')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {view === 'care' && <p className="border-b border-line bg-amber-50 px-4 py-2 text-xs text-amber-900">{tx('מתעניינים רלוונטיים בלי שום פעילות ב-14 הימים האחרונים.')}</p>}
        {view === 'new' ? (fresh.isLoading ? <Spinner /> : (
          <>
            <div className="flex items-center justify-between border-b border-line px-4 py-2 text-xs text-slate-500">
              <span>{fresh.data?.total.toLocaleString()} {tx('רשומות נמצאו ב-30 הימים האחרונים, עמוד')} {page + 1} {tx('מתוך')} {Math.max(1, Math.ceil((fresh.data?.total ?? 0) / 50))}</span>
              <button className="text-brand hover:underline" onClick={() => downloadCsv('new-contacts.csv', [[tx('איש מכירות'), tx('שם המתעניין'), tx('מקור הגעה'), tx('מוצר'), tx('סטטוס'), tx('טלפון'), tx('סלולרי'), tx('תאריך ליד'), tx('טופל'), tx('רלוונטי')],
                ...(fresh.data?.rows ?? []).map((l) => [userName(l.contact_owner_id ?? l.rep_id), l.contact_name, lookups.media.find((m) => m.id === l.media_id)?.name, lookups.projects.find((x) => x.id === l.project_id)?.name, lookups.statuses.find((x) => x.id === l.contact_status_id)?.name, l.contact_phone_work, l.contact_phone, fmtDateTime(l.created_at), l.status !== 'new' ? tx('כן') : tx('לא'), l.status !== 'not_relevant' ? tx('כן') : tx('לא')])])}>{tx('ייצוא ל-Excel')}</button>
            </div>
            <div className={`overflow-x-auto ${fresh.isPlaceholderData ? 'opacity-60' : ''}`}>
              <table className="tbl tbl-center">
                <thead><tr>{['#', '', tx('איש מכירות'), tx('שם המתעניין'), tx('מקור הגעה'), tx('מוצר'), tx('סטטוס'), tx('טלפון'), tx('סלולרי'), tx('תאריך ליד'), tx('טופל'), tx('רלוונטי')].map((h, k) => <th key={k}>{h}</th>)}</tr></thead>
                <tbody>
                  {(fresh.data?.rows ?? []).map((l, i) => {
                    const st = lookups.statuses.find((x) => x.id === l.contact_status_id)
                    return (
                      <tr key={l.id} className="cursor-pointer" onClick={() => openContact(l.contact_id)}>
                        <td className="!text-slate-400">{page * 50 + i + 1}</td>
                        <td><LeadTypeIcon type={leadType(l, lookups.media.find((m) => m.id === l.media_id)?.name)} /></td>
                        <td>{userName(l.contact_owner_id ?? l.rep_id)}</td>
                        <td><ContactLink id={l.contact_id} onOpen={openContact} className="font-semibold text-ink">{l.contact_name}</ContactLink></td>
                        <td>{lookups.media.find((m) => m.id === l.media_id)?.name}</td>
                        <td>{lookups.projects.find((x) => x.id === l.project_id)?.name}</td>
                        <td>{st && <Badge color={st.color}>{st.name}</Badge>}</td>
                        <td><span className="num">{l.contact_phone_work}</span></td>
                        <td><span className="num">{l.contact_phone}</span></td>
                        <td>{fmtDateTime(l.created_at)}</td>
                        <td><LeadFlag lead={l} kind="handled" /></td><td><LeadFlag lead={l} kind="relevant" /></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {fresh.data && <Pager page={page} pageSize={50} total={fresh.data.total} onPage={setPage} />}
          </>
        )) : list.error ? <div className="p-4"><ErrorNote error={list.error} /></div> : list.isLoading ? <Spinner /> : rows.length === 0 ? (
          <Empty title={tx('לא נמצאו מתעניינים')} action={<Btn size="sm" onClick={() => openNewContact(true)}>{tx('הוספת מתעניין')}</Btn>} />
        ) : (
          <div className={`overflow-x-auto ${list.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="tbl tbl-center">
              <thead><tr>{['#', '', tx('איש מכירות'), tx('שם המתעניין'), tx('מקור הגעה'), tx('מוצר'), tx('סטטוס'), tx('טלפון'), tx('סלולרי'), tx('תאריך ליד'), tx('טופל'), tx('רלוונטי'), tx('פעילות אחרונה'), tx('הערות')].map((h, k) => <th key={k}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((c, i) => {
                  const st = lookups.statuses.find((s) => s.id === c.status_id)
                  const ll = lastLead(c.id)
                  const mediaName = ll ? lookups.media.find((m) => m.id === ll.media_id)?.name : undefined
                  const source = mediaName ?? (c.custom?.bmby_media as string | undefined)?.split(',')[0]?.trim()
                  return (
                    <tr key={c.id} className="cursor-pointer" onClick={() => openContact(c.id)}>
                      <td className="!text-slate-400">{page * 50 + i + 1}</td>
                      <td><LeadTypeIcon type={leadType(ll, source)} /></td>
                      <td>{userName(c.owner_id) || <span className="text-slate-400">{tx('לא משויך')}</span>}</td>
                      <td><ContactLink id={c.id} onOpen={openContact} className="font-semibold text-ink">{c.full_name || tx('ללא שם')}</ContactLink></td>
                      <td>{source}</td>
                      <td>{ll ? lookups.projects.find((x) => x.id === ll.project_id)?.name : ''}</td>
                      <td>{st && <Badge color={st.color}>{st.name}</Badge>}</td>
                      <td><span className="num">{c.phone_work}</span></td>
                      <td><span className="num">{c.phone}</span></td>
                      <td className="num">{fmtDateTime(ll?.created_at ?? c.registered_at)}</td>
                      <td>{ll ? <LeadFlag lead={ll} kind="handled" /> : <span className="text-slate-300">—</span>}</td>
                      <td>{ll ? <LeadFlag lead={ll} kind="relevant" showReason /> : <span title={c.objections ?? ''} className={`text-base ${c.not_relevant ? 'no' : 'yes'}`}>{c.not_relevant ? '✖' : '✔'}</span>}</td>
                      <td className="!text-slate-500">{c.last_activity_at ? timeAgo(c.last_activity_at) : tx('אין')}</td>
                      <td><span className="block max-w-48 truncate" title={c.notes ?? ''}>{c.notes}</span></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {view !== 'new' && list.data && <Pager page={page} pageSize={50} total={list.data.total} onPage={setPage} />}
      </div>
    </div>
  )
}

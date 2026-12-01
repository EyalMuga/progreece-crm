import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Opportunity } from '../lib/types'
import { fmtDate, timeAgo } from '../lib/util'
import { Badge, Btn, Empty, ErrorNote, Spinner } from '../components/ui'
import { Avatar, eur, hue } from '../components/charts'

const net = (o: Opportunity) => (o.price ?? 0) - (o.discount ?? 0)
const statusLabel: Record<Opportunity['status'], [string, string]> = { open: [tx('פתוחה'), '#29abe2'], won: [tx('מכירה'), '#8cc63f'], lost: [tx('הפסד'), '#94a3b8'], cancelled: [tx('בוטלה'), '#94a3b8'] }

export default function Pipeline() {
  const { lookups, userName, openOpportunity, openContact, isManager, user } = useApp()
  const qc = useQueryClient()
  const [view, setView] = useState<'board' | 'table'>(() => (window.innerWidth < 768 ? 'table' : 'board'))
  const [owner, setOwner] = useState('')
  const [drag, setDrag] = useState<string | null>(null); const [over, setOver] = useState<string | null>(null)
  const q0 = useQuery({ queryKey: ['opportunities', owner], queryFn: () => api.listOpportunities({ ownerIds: owner ? [owner] : undefined }) })
  const q = q0
  const move = useMutation({
    mutationFn: ({ id, stageId }: { id: string; stageId: string }) => {
      const st = lookups.stages.find((s) => s.id === stageId)!
      return api.saveSetting('opportunities', { id, stage_id: stageId, status: st.kind === 'won' ? 'won' : st.kind === 'lost' ? 'lost' : 'open' })
    },
    onSuccess: () => { for (const k of ['opportunities', 'units', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  const rows = q.data ?? []
  const stages = lookups.stages.filter((s) => s.is_active)
  const open = rows.filter((o) => o.status === 'open')
  const stale = (o: Opportunity) => o.status === 'open' && Date.now() - new Date(o.updated_at).getTime() > 14 * 864e5

  return (
    <div className="flex h-full flex-col p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="page-title me-2">{tx('הזדמנויות מכירה')}</h1>
        <span className="text-sm text-slate-600">{open.length} {tx('פתוחות ·')} {eur(open.reduce((s, o) => s + net(o), 0)) || '€0'}</span>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {isManager && <select aria-label={tx('איש מכירות')} className="field !w-auto !py-1.5 text-xs" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">{tx('כל הנציגים')}</option>{lookups.users.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>}
          <div className="seg"><button data-on={view === 'board'} onClick={() => setView('board')}>{tx('לוח')}</button><button data-on={view === 'table'} onClick={() => setView('table')}>{tx('דוח')}</button></div>
          <Btn variant="primary" onClick={() => openOpportunity({})}>{tx('הזדמנות חדשה')}</Btn>
        </div>
      </div>
      {(q.error ?? move.error) != null && <ErrorNote error={q.error ?? move.error} />}
      {q.isLoading ? <Spinner /> : rows.length === 0 ? <div className="card"><Empty title={tx('אין הזדמנויות מכירה עדיין')} hint={tx('הזדמנות נפתחת מכרטיס מתעניין או מכאן.')} action={<Btn size="sm" onClick={() => openOpportunity({})}>{tx('הזדמנות חדשה')}</Btn>} /></div>
        : view === 'board' ? (
          <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2">
            {stages.map((s) => {
              const list = rows.filter((o) => o.stage_id === s.id)
              return (
                <section key={s.id} onDragOver={(e) => { e.preventDefault(); setOver(s.id) }} onDragLeave={() => setOver((x) => (x === s.id ? null : x))}
                  onDrop={() => { if (drag) move.mutate({ id: drag, stageId: s.id }); setDrag(null); setOver(null) }}
                  className={`flex w-64 shrink-0 flex-col rounded-2xl border bg-[#eceef3] transition-colors ${over === s.id ? 'border-brand bg-brand-soft' : 'border-transparent'}`}>
                  <header className="flex items-center gap-2 px-3 pb-2 pt-3">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />
                    <h2 className="text-sm font-semibold text-ink">{s.name}</h2>
                    <span className="ms-auto text-xs text-slate-500">{list.length} · {eur(list.reduce((t, o) => t + net(o), 0)) || '€0'}</span>
                  </header>
                  <div className="min-h-16 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
                    {list.map((o) => (
                      <article key={o.id} draggable onDragStart={() => setDrag(o.id)} onDragEnd={() => { setDrag(null); setOver(null) }} onClick={() => openOpportunity({ opp: o })}
                        className={`cursor-grab rounded-xl border border-line bg-white p-3 shadow-card active:cursor-grabbing ${drag === o.id ? 'opacity-40' : ''}`}>
                        <div className="flex items-center gap-2">
                          <Avatar name={o.contact_name ?? ''} color={hue(o.contact_name ?? '')} size={26} />
                          <button className="min-w-0 truncate text-sm font-medium text-ink hover:text-brand" onClick={(e) => { e.stopPropagation(); openContact(o.contact_id) }}>{o.contact_name}</button>
                        </div>
                        <div className="mt-2 truncate text-xs text-slate-500">{[o.project_name, o.unit_number && tx('דירה {0}', o.unit_number)].filter(Boolean).join(' · ') || tx('ללא יחידה')}</div>
                        <div className="mt-2 flex items-center justify-between"><span className="text-sm font-bold text-ink">{eur(net(o))}</span><span className="text-[11px] text-slate-400">{userName(o.owner_id)}</span></div>
                        {stale(o) && <div className="mt-2 rounded bg-[#fde6f0] px-1.5 py-0.5 text-[11px] text-alert">{tx('מוזנחת · עודכנה')} {timeAgo(o.updated_at)}</div>}
                      </article>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="tbl"><thead><tr>{[tx('מתעניין'), tx('פרויקט'), tx('יחידה'), tx('תחנה'), tx('סטטוס'), tx('מחיר'), tx('הנחה'), tx('מחיר סופי'), tx('צפי סגירה'), tx('תאריך סגירה'), tx('איש מכירות'), tx('סיבת הפסד')].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{rows.map((o) => {
                const st = lookups.stages.find((s) => s.id === o.stage_id)
                return (
                  <tr key={o.id} className="cursor-pointer" onClick={() => openOpportunity({ opp: o })}>
                    <td className="font-medium !text-ink">{o.contact_name}</td><td>{o.project_name}</td><td>{o.unit_number}</td>
                    <td>{st && <Badge color={st.color}>{st.name}</Badge>}</td><td><Badge color={statusLabel[o.status][1]}>{statusLabel[o.status][0]}</Badge></td>
                    <td>{eur(o.price)}</td><td>{o.discount ? eur(o.discount) : ''}</td><td className="font-semibold !text-ink">{eur(net(o))}</td>
                    <td>{fmtDate(o.expected_close)}</td><td>{fmtDate(o.closed_at)}</td><td>{userName(o.owner_id)}</td><td>{o.lost_reason}</td>
                  </tr>
                )
              })}</tbody></table>
          </div>
        )}
      {!isManager && <p className="mt-3 text-xs text-slate-500">{tx('מוצגות ההזדמנויות של המתעניינים שבטיפולך (')}{user.full_name}).</p>}
    </div>
  )
}

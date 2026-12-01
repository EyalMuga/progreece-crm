import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Unit } from '../lib/types'
import { Btn, Empty, ErrorNote, Field, Modal, Spinner } from '../components/ui'
import { eur } from '../components/charts'

const st: Record<Unit['status'], [string, string, string]> = { available: [tx('פנויה'), '#8cc63f', '#eff8e2'], reserved: [tx('שמורה'), '#f5a623', '#fdf2d8'], sold: [tx('נמכרה'), '#94a3b8', '#eef1f5'] }
const blank = (project_id: string): Partial<Unit> => ({ project_id, building: '', floor: 1, unit_number: '', unit_type: '', sqm: null, balcony_sqm: null, rooms: null, list_price: null, status: 'available', sku: '' })

/** מלאי דירות: פרויקט ← בניין ← קומה ← דירה, עם מפת זמינות */
export default function Inventory() {
  const { lookups, isManager } = useApp()
  const qc = useQueryClient()
  const [pid, setPid] = useState(lookups.projects[0]?.id ?? '')
  const [view, setView] = useState<'map' | 'table'>('map')
  const [edit, setEdit] = useState<Partial<Unit> | null>(null)
  const q = useQuery({ queryKey: ['units', pid], queryFn: () => api.listRows<Unit>('units', { project_id: pid }), enabled: !!pid })
  const save = useMutation({
    mutationFn: () => {
      const n = (v: unknown) => (v === '' || v == null ? null : Number(v))
      return api.saveSetting('units', { ...edit, floor: n(edit!.floor), sqm: n(edit!.sqm), balcony_sqm: n(edit!.balcony_sqm), rooms: n(edit!.rooms), list_price: n(edit!.list_price), building: edit!.building || null, unit_type: edit!.unit_type || null, sku: edit!.sku || null })
    },
    onSuccess: () => { setEdit(null); void qc.invalidateQueries({ queryKey: ['units'] }) },
  })
  const units = q.data ?? []
  const buildings = [...new Set(units.map((u) => u.building ?? ''))].sort()
  const count = (s: Unit['status']) => units.filter((u) => u.status === s).length
  const project = lookups.projects.find((p) => p.id === pid)

  if (!lookups.projects.length) return <div className="p-6"><div className="card"><Empty title={tx('אין פרויקטים עדיין')} hint={tx('מוסיפים פרויקט בהגדרות ← פרויקטים, ואז מזינים כאן את הדירות.')} /></div></div>

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title me-2">{tx('פרויקטים ומלאי')}</h1>
        <div className="ms-auto flex gap-2">
          <div className="seg"><button data-on={view === 'map'} onClick={() => setView('map')}>{tx('מפת זמינות')}</button><button data-on={view === 'table'} onClick={() => setView('table')}>{tx('רשימת יחידות')}</button></div>
          {isManager && <Btn variant="primary" onClick={() => setEdit(blank(pid))}>{tx('הוספת יחידה')}</Btn>}
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {lookups.projects.map((p) => <button key={p.id} onClick={() => setPid(p.id)} className={`whitespace-nowrap rounded-xl border px-4 py-2 text-sm ${pid === p.id ? 'border-ink bg-ink font-medium text-white' : 'border-line bg-white text-slate-700'}`}>{p.name}{p.city && <span className={`ms-2 text-xs ${pid === p.id ? 'text-white/60' : 'text-slate-400'}`}>{p.city}</span>}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        {(Object.keys(st) as Unit['status'][]).map((k) => <span key={k} className="flex items-center gap-1.5 text-slate-700"><span className="h-3 w-3 rounded" style={{ background: st[k][1] }} />{st[k][0]} <b className="text-ink">{count(k)}</b></span>)}
        <span className="text-slate-500">{tx('סה"כ')} {units.length} {tx('יחידות · שווי מלאי פנוי')} {eur(units.filter((u) => u.status === 'available').reduce((s, u) => s + (u.list_price ?? 0), 0)) || '€0'}</span>
      </div>
      {q.error != null && <ErrorNote error={q.error} />}
      {q.isLoading ? <Spinner /> : units.length === 0 ? <div className="card"><Empty title={tx('אין יחידות ב-{0}', project?.name ?? tx('פרויקט'))} action={isManager ? <Btn size="sm" onClick={() => setEdit(blank(pid))}>{tx('הוספת יחידה')}</Btn> : undefined} /></div>
        : view === 'map' ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {buildings.map((b) => {
              const inB = units.filter((u) => (u.building ?? '') === b)
              const floors = [...new Set(inB.map((u) => u.floor ?? 0))].sort((x, y) => y - x)
              return (
                <section key={b} className="card p-4">
                  <h2 className="mb-3 text-[1.05rem] font-normal text-[#2f3a43]">{b ? tx('בניין {0}', b) : tx('ללא בניין')}</h2>
                  <div className="space-y-1.5">
                    {floors.map((fl) => (
                      <div key={fl} className="flex items-stretch gap-1.5">
                        <div className="flex w-14 shrink-0 items-center text-xs text-slate-500">{tx('קומה')} {fl}</div>
                        {inB.filter((u) => (u.floor ?? 0) === fl).sort((x, y) => x.unit_number.localeCompare(y.unit_number)).map((u) => (
                          <button key={u.id} onClick={() => setEdit({ ...u })} title={`${st[u.status][0]} · ${eur(u.list_price)}`}
                            className="min-w-0 flex-1 rounded-lg border px-2 py-2 text-start transition-transform hover:-translate-y-0.5" style={{ background: st[u.status][2], borderColor: st[u.status][1] + '55' }}>
                            <div className="flex items-center justify-between gap-1"><span className="text-[1.05rem] font-normal text-[#2f3a43]">{u.unit_number}</span><span className="h-2 w-2 rounded-full" style={{ background: st[u.status][1] }} /></div>
                            <div className="truncate text-[11px] text-slate-600">{u.unit_type}{u.sqm ? tx(' · {0} מ"ר', u.sqm) : ''}</div>
                            <div className="text-[11px] font-medium text-slate-700">{eur(u.list_price)}</div>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="tbl"><thead><tr>{[tx('מספר דירה'), tx('מק"ט'), tx('בניין'), tx('קומה'), tx('סוג'), tx('חדרים'), tx('מ"ר'), tx('מרפסת'), tx('מחיר מחירון'), tx('סטטוס')].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{units.map((u) => (
                <tr key={u.id} className="cursor-pointer" onClick={() => setEdit({ ...u })}>
                  <td className="font-medium !text-ink">{u.unit_number}</td><td dir="ltr" className="pg-start">{u.sku}</td><td>{u.building}</td><td>{u.floor}</td><td>{u.unit_type}</td><td>{u.rooms}</td><td>{u.sqm}</td><td>{u.balcony_sqm}</td><td>{eur(u.list_price)}</td>
                  <td><span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: st[u.status][2], color: st[u.status][1] }}>{st[u.status][0]}</span></td>
                </tr>
              ))}</tbody></table>
          </div>
        )}
      {edit && (
        <Modal title={edit.id ? tx('יחידה {0}', edit.unit_number) : tx('יחידה חדשה')} onClose={() => setEdit(null)}
          footer={<><Btn onClick={() => setEdit(null)}>{tx('סגירה')}</Btn>{isManager && <Btn variant="primary" disabled={!String(edit.unit_number ?? '').trim() || save.isPending} onClick={() => save.mutate()}>{tx('שמירה')}</Btn>}</>}>
          <fieldset disabled={!isManager} className="grid grid-cols-2 gap-3">
            {([['unit_number', tx('מספר דירה'), 'text'], ['sku', tx('מק"ט'), 'text'], ['building', tx('בניין'), 'text'], ['floor', tx('קומה'), 'number'], ['unit_type', tx('סוג'), 'text'], ['rooms', tx('חדרים'), 'number'],
              ['sqm', tx('שטח (מ"ר)'), 'number'], ['balcony_sqm', tx('מרפסת (מ"ר)'), 'number'], ['list_price', tx('מחיר מחירון (€)'), 'number']] as [keyof Unit, string, string][]).map(([k, l, t]) => (
              <Field key={k} label={l}><input className="field" type={t} value={String(edit[k] ?? '')} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>
            ))}
            <Field label={tx('סטטוס')}><select className="field" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Unit['status'] })}>{(Object.keys(st) as Unit['status'][]).map((k) => <option key={k} value={k}>{st[k][0]}</option>)}</select></Field>
            <Field label={tx('קישור לתוכנית (PDF)')} className="col-span-2"><input className="field" dir="ltr" value={edit.plan_url ?? ''} onChange={(e) => setEdit({ ...edit, plan_url: e.target.value })} /></Field>
            {save.error != null && <div className="col-span-2"><ErrorNote error={save.error} /></div>}
          </fieldset>
        </Modal>
      )}
    </div>
  )
}

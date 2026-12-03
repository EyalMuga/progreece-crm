import { tx } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Pencil, Plus, Trash2, Undo2, Upload, X } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { FloorArea, FloorPlan, Project, Unit } from '../lib/types'
import { quote } from '../lib/quote'
import { eur } from './charts'
import { isPdfFile, pdfToImage } from '../lib/pdfImage'
import { Btn, Empty, ErrorNote, Field, Modal, Spinner } from './ui'

const statusColor: Record<Unit['status'], [string, string]> = { available: ['#8cc63f', tx('פנויה')], reserved: ['#f5a623', tx('שמורה')], sold: ['#94a3b8', tx('נמכרה')] }
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))
const centroid = (pts: [number, number][]) => pts.reduce(([x, y], [a, b]) => [x + a / pts.length, y + b / pts.length], [0, 0])
/** "1-4, 6" => [1,2,3,4,6] */
const parseFloors = (s: string) => [...new Set(s.split(/[,\s]+/).flatMap((p) => { const m = p.match(/^(-?\d+)\s*-\s*(-?\d+)$/); if (m) { const a = +m[1], b = +m[2]; return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => Math.min(a, b) + i) } return /^-?\d+$/.test(p) ? [+p] : [] }))].sort((a, b) => a - b)

/** בחירת דירה מתוך שרטוט הקומה: הדירות צבועות לפי סטטוס, מעבר עכבר מראה פרטים, לחיצה פותחת או בוחרת להצעת מחיר.
 *  מנהל מעלה תוכנית קומה ומסמן עליה את הדירות פעם אחת; קומה טיפוסית משמשת כמה קומות. */
export default function FloorPlanView({ project, units, picked, onUnit }: { project: Project; units: Unit[]; picked: string[]; onUnit: (u: Unit) => void }) {
  const { isManager } = useApp()
  const qc = useQueryClient()
  const plans = useQuery({ queryKey: ['floor_plans', project.id], queryFn: () => api.listRows<FloorPlan>('floor_plans', { project_id: project.id }) })
  const [planId, setPlanId] = useState<string | null>(null)
  const [floor, setFloor] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const list = plans.data ?? []
  const plan = list.find((p) => p.id === planId) ?? list[0]
  useEffect(() => { if (plan && (floor == null || !plan.floors.includes(floor))) setFloor(plan.floors[0] ?? null) }, [plan, floor])
  const byId = useMemo(() => new Map(units.map((u) => [u.id, u])), [units])
  const save = useMutation({ mutationFn: (p: Partial<FloorPlan> & { id?: string }) => api.saveSetting('floor_plans', p as Record<string, unknown>), onSuccess: () => qc.invalidateQueries({ queryKey: ['floor_plans', project.id] }) })

  if (plans.isLoading) return <Spinner />
  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {list.map((p) => <button key={p.id} onClick={() => { setPlanId(p.id); setEditing(false) }} className={`rounded-full border px-3 py-1 text-sm ${plan?.id === p.id ? 'border-ink bg-rail text-white' : 'border-line bg-white text-ink'}`}>{p.name}{p.building ? ` · ${tx('בניין {0}', p.building)}` : ''}</button>)}
        {plan && plan.floors.length > 1 && (
          <div className="seg ms-2">{plan.floors.map((f) => <button key={f} data-on={floor === f} onClick={() => setFloor(f)}>{tx('קומה {0}', f)}</button>)}</div>
        )}
        <div className="ms-auto flex gap-2">
          {isManager && plan && <Btn size="sm" variant={editing ? 'primary' : undefined} onClick={() => setEditing(!editing)}>{editing ? <><Check size={14} />{tx('סיום סימון')}</> : <><Pencil size={14} />{tx('סימון דירות')}</>}</Btn>}
          {isManager && <Btn size="sm" onClick={() => setAdding(true)}><Plus size={14} />{tx('תוכנית קומה')}</Btn>}
        </div>
      </div>
      {!plan ? (
        <Empty title={tx('אין עדיין תוכנית קומה לפרויקט')} hint={tx('מעלים שרטוט של הקומה, מסמנים עליו את הדירות פעם אחת, ומאז בוחרים דירות ישר מהשרטוט.')} action={isManager ? <Btn size="sm" variant="primary" onClick={() => setAdding(true)}>{tx('העלאת תוכנית קומה')}</Btn> : undefined} />
      ) : editing ? (
        <PlanEditor plan={plan} units={units} onSave={(areas) => save.mutate({ id: plan.id, areas })} onDelete={() => { if (window.confirm(tx('למחוק את תוכנית הקומה "{0}"?', plan.name))) { void api.deleteSetting('floor_plans', plan.id).then(() => { setEditing(false); setPlanId(null); void qc.invalidateQueries({ queryKey: ['floor_plans', project.id] }) }) } }} saving={save.isPending} />
      ) : (
        <LivePlan plan={plan} floor={floor} byId={byId} picked={picked} onUnit={onUnit} calc={project.calc} />
      )}
      {save.error != null && <div className="mt-2"><ErrorNote error={save.error} /></div>}
      {adding && <AddPlan projectId={project.id} onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); setPlanId(id ?? null); setEditing(true); void qc.invalidateQueries({ queryKey: ['floor_plans', project.id] }) }} />}
    </div>
  )
}

/** השרטוט עם הדירות הצבועות. הכיתובים ב-HTML כדי שלא יימתחו עם התמונה */
function LivePlan({ plan, floor, byId, picked, onUnit, calc }: { plan: FloorPlan; floor: number | null; byId: Map<string, Unit>; picked: string[]; onUnit: (u: Unit) => void; calc?: Project['calc'] }) {
  const [hover, setHover] = useState<{ u: Unit; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const areas = plan.areas.map((a) => ({ a, u: byId.get(a.units[String(floor)] ?? '') })).filter((x) => x.u) as { a: FloorArea; u: Unit }[]
  const info = (u: Unit) => { const q = quote(u, calc); const s = q.scenarios.find((x) => x.key === 'mid') ?? q.scenarios[0]; return s?.netYield ?? q.long?.netYield ?? null }
  return (
    <div>
      <div ref={box} className="relative mx-auto w-fit max-w-full select-none" onMouseLeave={() => setHover(null)}>
        <img src={plan.image_url} alt={plan.name} className="block max-h-[72vh] max-w-full rounded-lg border border-line" draggable={false} />
        <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          {areas.map(({ a, u }) => {
            const on = picked.includes(u.id), c = statusColor[u.status][0]
            return (
              <polygon key={a.id} points={a.points.map((p) => p.join(',')).join(' ')} fill={c} fillOpacity={on ? 0.55 : hover?.u.id === u.id ? 0.42 : 0.25}
                stroke={on ? '#29abe2' : c} strokeWidth={on ? 3 : 2} vectorEffect="non-scaling-stroke" className="cursor-pointer transition-[fill-opacity]"
                onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover({ u, x: e.clientX - r.left, y: e.clientY - r.top }) }}
                onClick={() => onUnit(u)} />
            )
          })}
        </svg>
        {areas.map(({ a, u }) => { const [cx, cy] = centroid(a.points); return (
          <div key={a.id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-md bg-white/90 px-2 py-0.5 text-center shadow-sm" style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>
            <div className="text-[13px] font-bold text-ink">{u.unit_number}</div>
            <div className="text-[10.5px] text-slate-600">{u.sqm ? tx('{0} מ"ר', u.sqm) : ''}{u.list_price ? ` · ${eur(u.list_price)}` : ''}</div>
          </div>) })}
        {hover && (() => { const u = hover.u, y = info(u); const right = hover.x > (box.current?.clientWidth ?? 0) * 0.65; return (
          <div className="pointer-events-none absolute z-10 w-56 rounded-lg bg-white p-3 text-xs shadow-[0_8px_28px_-8px_rgb(15_23_42/0.4)] ring-1 ring-black/5" style={{ left: hover.x + (right ? -236 : 16), top: hover.y + 12 }}>
            <div className="mb-1 flex items-center justify-between"><b className="text-[14px] text-ink">{tx('דירה {0}', u.unit_number)}</b><span className="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" style={{ background: statusColor[u.status][0] }}>{statusColor[u.status][1]}</span></div>
            <div className="space-y-0.5 text-slate-600">
              {u.unit_type && <div>{u.unit_type}{u.rooms ? ` · ${tx('{0} חדרים', u.rooms)}` : ''}</div>}
              <div>{tx('ברוטו {0} מ"ר', u.sqm ?? '—')}{u.net_sqm ? ` · ${tx('נטו {0} מ"ר', u.net_sqm)}` : ''}{u.balcony_sqm ? ` · ${tx('מרפסת {0}', u.balcony_sqm)}` : ''}</div>
              {u.list_price ? <div className="text-[13px] font-semibold text-ink">{eur(u.list_price)}</div> : null}
              {y != null && <div className="font-medium text-[#4f8212]">{tx('תשואה נטו {0}% (ריאלי)', y)}</div>}
            </div>
          </div>) })()}
      </div>
      <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs text-slate-600">
        {(Object.keys(statusColor) as Unit['status'][]).map((k) => <span key={k} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: statusColor[k][0], opacity: 0.6 }} />{statusColor[k][1]}</span>)}
        {plan.areas.length === 0 && <span className="text-slate-400">{tx('עוד לא סומנו דירות על התוכנית. לוחצים "סימון דירות".')}</span>}
      </div>
    </div>
  )
}

/** סימון הדירות: לוחצים על הפינות של דירה, "סיום אזור", ובוחרים איזו דירה זו בכל קומה */
function PlanEditor({ plan, units, onSave, onDelete, saving }: { plan: FloorPlan; units: Unit[]; onSave: (areas: FloorArea[]) => void; onDelete: () => void; saving: boolean }) {
  const [areas, setAreas] = useState<FloorArea[]>(plan.areas)
  const [draft, setDraft] = useState<[number, number][]>([])
  const [sel, setSel] = useState<string | null>(null)
  const img = useRef<HTMLDivElement>(null)
  const dirty = JSON.stringify(areas) !== JSON.stringify(plan.areas)
  const pool = units.filter((u) => !plan.building || (u.building ?? '') === plan.building)
  const onFloor = (f: number) => pool.filter((u) => (u.floor ?? 0) === f).sort((a, b) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true }))
  const click = (e: React.MouseEvent) => {
    if (sel && !draft.length && (e.target as Element).tagName === 'polygon') return
    const r = img.current!.getBoundingClientRect()
    const p: [number, number] = [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]
    // לחיצה ליד הנקודה הראשונה סוגרת את האזור
    if (draft.length >= 3 && Math.hypot((p[0] - draft[0][0]) * r.width, (p[1] - draft[0][1]) * r.height) < 12) return close()
    setSel(null); setDraft([...draft, p])
  }
  const close = () => {
    if (draft.length < 3) return
    const a: FloorArea = { id: uid(), points: draft.map(([x, y]) => [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000]), units: {} }
    setAreas([...areas, a]); setDraft([]); setSel(a.id)
  }
  // בחירת דירה בקומה אחת ממלאת אוטומטית את שאר הקומות לפי אותו מיקום ברשימה (אפשר לשנות)
  const assign = (a: FloorArea, f: number, unitId: string) => {
    const next = { ...a.units, [String(f)]: unitId }
    const idx = onFloor(f).findIndex((u) => u.id === unitId)
    if (idx >= 0) for (const g of plan.floors) if (g !== f && !next[String(g)]) { const c = onFloor(g)[idx]; if (c) next[String(g)] = c.id }
    setAreas(areas.map((x) => (x.id === a.id ? { ...x, units: next } : x)))
  }
  const cur = areas.find((a) => a.id === sel)
  const used = (f: number, except: string) => new Set(areas.filter((a) => a.id !== except).map((a) => a.units[String(f)]).filter(Boolean))
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div>
        <p className="mb-2 text-xs text-slate-500">{tx('לוחצים על הפינות של דירה על השרטוט, ובסוף לוחצים על הנקודה הראשונה או על "סיום אזור". לחיצה על אזור קיים בוחרת אותו.')}</p>
        <div ref={img} className="relative mx-auto w-fit max-w-full cursor-crosshair select-none" onClick={click}>
          <img src={plan.image_url} alt={plan.name} className="block max-h-[72vh] max-w-full rounded-lg border border-line" draggable={false} />
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
            {areas.map((a) => <polygon key={a.id} points={a.points.map((p) => p.join(',')).join(' ')} fill={a.id === sel ? '#29abe2' : '#5d5ff1'} fillOpacity={a.id === sel ? 0.35 : 0.18} stroke={a.id === sel ? '#29abe2' : '#5d5ff1'} strokeWidth={2} vectorEffect="non-scaling-stroke" className="cursor-pointer" onClick={(e) => { if (!draft.length) { e.stopPropagation(); setSel(a.id) } }} />)}
            {draft.length > 0 && <polyline points={draft.map((p) => p.join(',')).join(' ')} fill="#29abe2" fillOpacity={0.15} stroke="#29abe2" strokeWidth={2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />}
          </svg>
          {draft.map(([x, y], i) => <span key={i} className={`pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ${i === 0 ? 'bg-[#e5245e]' : 'bg-brand'}`} style={{ left: `${x * 100}%`, top: `${y * 100}%` }} />)}
          {areas.map((a) => { const [cx, cy] = centroid(a.points); const n = Object.values(a.units).filter(Boolean).length; return <span key={a.id} className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded bg-white/90 px-1.5 text-[11px] font-semibold text-ink" style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>{n ? tx('{0} דירות', n) : tx('לא שויך')}</span> })}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Btn size="sm" variant="primary" disabled={draft.length < 3} onClick={close}><Check size={14} />{tx('סיום אזור')}</Btn>
          <Btn size="sm" disabled={!draft.length} onClick={() => setDraft(draft.slice(0, -1))}><Undo2 size={14} />{tx('ביטול נקודה')}</Btn>
          {draft.length > 0 && <Btn size="sm" onClick={() => setDraft([])}><X size={14} />{tx('ביטול האזור')}</Btn>}
        </div>
      </div>
      <aside className="space-y-3 rounded-lg border border-line bg-[#fafbfd] p-3 text-sm">
        {cur ? (
          <>
            <div className="flex items-center justify-between"><b className="text-ink">{tx('איזו דירה זו בכל קומה?')}</b><button className="text-[#e5245e] hover:underline" onClick={() => { setAreas(areas.filter((a) => a.id !== cur.id)); setSel(null) }}><Trash2 size={15} /></button></div>
            {plan.floors.map((f) => (
              <Field key={f} label={tx('קומה {0}', f)}>
                <select className="field" value={cur.units[String(f)] ?? ''} onChange={(e) => assign(cur, f, e.target.value)}>
                  <option value="">{tx('בחירת דירה…')}</option>
                  {onFloor(f).map((u) => <option key={u.id} value={u.id} disabled={used(f, cur.id).has(u.id)}>{u.unit_number}{u.unit_type ? ` · ${u.unit_type}` : ''}{u.sqm ? ` · ${u.sqm} מ"ר` : ''}</option>)}
                </select>
              </Field>
            ))}
            {plan.floors.some((f) => !onFloor(f).length) && <p className="text-xs text-slate-400">{tx('בקומות שאין בהן דירות במלאי, מוסיפים קודם את הדירות.')}</p>}
          </>
        ) : <p className="text-slate-500">{tx('מסמנים דירה על השרטוט, או לוחצים על אזור קיים כדי לשייך אותו לדירות.')}</p>}
        <div className="border-t border-line pt-3">
          <Btn variant="primary" className="w-full" disabled={!dirty || saving} onClick={() => onSave(areas)}>{saving ? tx('שומר…') : tx('שמירת הסימונים')}</Btn>
          <button className="mt-3 w-full text-center text-xs text-[#e5245e] hover:underline" onClick={onDelete}>{tx('מחיקת תוכנית הקומה')}</button>
        </div>
      </aside>
    </div>
  )
}

/** העלאת תוכנית קומה: שם, בניין, קומות ושרטוט */
function AddPlan({ projectId, onClose, onDone }: { projectId: string; onClose: () => void; onDone: (id?: string) => void }) {
  const { account } = useApp()
  const [name, setName] = useState(tx('קומה טיפוסית'))
  const [building, setBuilding] = useState('')
  const [floors, setFloors] = useState('1')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const fl = parseFloors(floors)
  const upload = async (f?: File) => { if (!f) return; setBusy(true); setErr(null); try { setUrl(await api.uploadUnitPlan(account.id, isPdfFile(f) ? await pdfToImage(f) : f)) } catch (e) { setErr(e) } finally { setBusy(false) } }
  const create = async () => {
    setBusy(true); setErr(null)
    try {
      await api.saveSetting('floor_plans', { project_id: projectId, name: name.trim(), building: building.trim() || null, floors: fl, image_url: url, areas: [] })
      const all = await api.listRows<FloorPlan>('floor_plans', { project_id: projectId })
      onDone(all.filter((p) => p.image_url === url).pop()?.id)
    } catch (e) { setErr(e); setBusy(false) }
  }
  return (
    <Modal title={tx('תוכנית קומה חדשה')} onClose={onClose}
      footer={<><Btn onClick={onClose}>{tx('ביטול')}</Btn><Btn variant="primary" disabled={!name.trim() || !url || !fl.length || busy} onClick={() => void create()}>{tx('המשך לסימון הדירות')}</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tx('שם')}><input className="field" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={tx('בניין (לא חובה)')}><input className="field" value={building} onChange={(e) => setBuilding(e.target.value)} /></Field>
        <Field label={tx('קומות שבנויות לפי התוכנית')} className="col-span-2"><input className="field" dir="ltr" placeholder="1-4" value={floors} onChange={(e) => setFloors(e.target.value)} /><span className="mt-1 block text-xs text-slate-400">{fl.length ? tx('קומות: {0}', fl.join(', ')) : tx('למשל 1-4, או 1,2,5')}</span></Field>
        <div className="col-span-2">
          {url ? <img src={url} alt="" className="max-h-64 w-full rounded-lg border border-line object-contain" /> : null}
          <label className={`mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-line bg-white px-3 py-1.5 text-sm hover:border-brand ${busy ? 'opacity-50' : ''}`}>
            <Upload size={15} />{busy ? tx('מעלה…') : url ? tx('החלפת השרטוט') : tx('העלאת שרטוט הקומה (תמונה או PDF)')}
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
          </label>
          <p className="mt-1 text-xs text-slate-400">{tx('תמונה (PNG או JPG) או PDF. מ-PDF נלקח העמוד הראשון ומוצג כתמונה.')}</p>
        </div>
        {err != null && <div className="col-span-2"><ErrorNote error={err} /></div>}
      </div>
    </Modal>
  )
}

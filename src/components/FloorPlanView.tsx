import { tx } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Pencil, Plus, Trash2, Upload } from 'lucide-react'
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

/** השרטוט עם נקודה צבעונית על כל דירה (לפי סטטוס). מעבר עכבר מראה פרטים, לחיצה פותחת או בוחרת */
function LivePlan({ plan, floor, byId, picked, onUnit, calc }: { plan: FloorPlan; floor: number | null; byId: Map<string, Unit>; picked: string[]; onUnit: (u: Unit) => void; calc?: Project['calc'] }) {
  const [hover, setHover] = useState<{ u: Unit; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const areas = plan.areas.map((a) => ({ a, u: byId.get(a.units[String(floor)] ?? '') })).filter((x) => x.u) as { a: FloorArea; u: Unit }[]
  const info = (u: Unit) => { const q = quote(u, calc); const s = q.scenarios.find((x) => x.key === 'mid') ?? q.scenarios[0]; return s?.netYield ?? q.long?.netYield ?? null }
  return (
    <div>
      <div ref={box} className="relative mx-auto w-fit max-w-full select-none" onMouseLeave={() => setHover(null)}>
        <img src={plan.image_url} alt={plan.name} className="block max-h-[72vh] max-w-full rounded-lg border border-line" draggable={false} />
        {areas.map(({ a, u }) => {
          const [cx, cy] = centroid(a.points), on = picked.includes(u.id), c = statusColor[u.status][0]
          return (
            <button key={a.id} type="button" onClick={() => onUnit(u)} aria-label={tx('דירה {0}', u.unit_number)}
              onMouseMove={(e) => { const r = box.current!.getBoundingClientRect(); setHover({ u, x: e.clientX - r.left, y: e.clientY - r.top }) }}
              className="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>
              <span className={`flex h-9 min-w-9 items-center justify-center rounded-full border-[3px] border-white px-1.5 text-[12px] font-bold text-white shadow-[0_2px_8px_rgb(15_23_42/0.35)] transition-transform group-hover:scale-110 ${on ? 'ring-4 ring-brand' : ''}`} style={{ background: c }}>{u.unit_number}</span>
            </button>
          )
        })}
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
        {(Object.keys(statusColor) as Unit['status'][]).map((k) => <span key={k} className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full" style={{ background: statusColor[k][0] }} />{statusColor[k][1]}</span>)}
        {plan.areas.length === 0 && <span className="text-slate-400">{tx('עוד לא סומנו דירות על התוכנית. לוחצים "סימון דירות".')}</span>}
      </div>
    </div>
  )
}

/** סימון הדירות: לחיצה במרכז של דירה מוסיפה נקודה, ובוחרים איזו דירה זו בכל קומה. גוררים נקודה כדי להזיז אותה */
function PlanEditor({ plan, units, onSave, onDelete, saving }: { plan: FloorPlan; units: Unit[]; onSave: (areas: FloorArea[]) => void; onDelete: () => void; saving: boolean }) {
  const [areas, setAreas] = useState<FloorArea[]>(plan.areas)
  const [sel, setSel] = useState<string | null>(null)
  const drag = useRef<{ id: string; moved: boolean } | null>(null)
  const img = useRef<HTMLDivElement>(null)
  const dirty = JSON.stringify(areas) !== JSON.stringify(plan.areas)
  const pool = units.filter((u) => !plan.building || (u.building ?? '') === plan.building)
  const onFloor = (f: number) => pool.filter((u) => (u.floor ?? 0) === f).sort((a, b) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true }))
  const at = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = img.current!.getBoundingClientRect()
    const q = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000
    return [q((e.clientX - r.left) / r.width), q((e.clientY - r.top) / r.height)]
  }
  const add = (e: React.MouseEvent) => {
    if (drag.current) return
    const a: FloorArea = { id: uid(), points: [at(e)], units: {} }
    setAreas([...areas, a]); setSel(a.id)
  }
  const move = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    d.moved = true
    const p = at(e)
    setAreas((all) => all.map((x) => (x.id === d.id ? { ...x, points: [p] } : x)))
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
  const firstUnit = (a: FloorArea) => units.find((u) => u.id === a.units[String(plan.floors[0])])?.unit_number
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div>
        <p className="mb-2 text-xs text-slate-500">{tx('לוחצים באמצע כל דירה על השרטוט כדי לשים עליה נקודה, ובוחרים מימין איזו דירה זו. גוררים נקודה כדי להזיז אותה.')}</p>
        <div ref={img} className="relative mx-auto w-fit max-w-full cursor-crosshair select-none touch-none" onClick={add} onPointerMove={move} onPointerUp={() => { setTimeout(() => { drag.current = null }, 0) }}>
          <img src={plan.image_url} alt={plan.name} className="block max-h-[72vh] max-w-full rounded-lg border border-line" draggable={false} />
          {areas.map((a) => { const [cx, cy] = centroid(a.points); const label = firstUnit(a); return (
            <span key={a.id} role="button" tabIndex={0} aria-label={label ? tx('דירה {0}', label) : tx('לא שויך')}
              onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); drag.current = { id: a.id, moved: false }; setSel(a.id) }}
              onClick={(e) => e.stopPropagation()}
              className={`absolute flex h-9 min-w-9 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-[3px] px-1.5 text-[12px] font-bold shadow-[0_2px_8px_rgb(15_23_42/0.35)] active:cursor-grabbing ${a.id === sel ? 'border-white bg-brand text-white ring-4 ring-brand/30' : label ? 'border-white bg-[#5d5ff1] text-white' : 'border-[#5d5ff1] bg-white text-[#5d5ff1]'}`}
              style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>{label ?? '?'}</span>) })}
        </div>
      </div>
      <aside className="space-y-3 rounded-lg border border-line bg-[#fafbfd] p-3 text-sm">
        {cur ? (
          <>
            <div className="flex items-center justify-between"><b className="text-ink">{tx('איזו דירה זו בכל קומה?')}</b><button className="text-[#e5245e] hover:underline" aria-label={tx('מחיקת הנקודה')} onClick={() => { setAreas(areas.filter((a) => a.id !== cur.id)); setSel(null) }}><Trash2 size={15} /></button></div>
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
        ) : <p className="text-slate-500">{tx('לוחצים באמצע דירה על השרטוט, או על נקודה קיימת כדי לשייך אותה.')}</p>}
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

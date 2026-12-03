import { tx } from '../lib/i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown, ChevronUp, Pencil, Plus, Presentation, Trash2, Upload } from 'lucide-react'
import { createPortal } from 'react-dom'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { CalcModel, FloorArea, FloorPlan, Project, Unit } from '../lib/types'
import { quote } from '../lib/quote'
import { eur } from './charts'
import { isPdfFile, pdfToImage } from '../lib/pdfImage'
import { Btn, Empty, ErrorNote, Field, Modal, Spinner } from './ui'
import { centroid, statusColor } from './planShared'
import MeetingMode, { type MeetingOverrides } from './MeetingMode'
import { useCalc } from './CalcModelEditor'
import type { ClientRef } from '../lib/dealActions'

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))
/** "1-4, 6" => [1,2,3,4,6] */
const parseFloors = (s: string) => [...new Set(s.split(/[,\s]+/).flatMap((p) => { const m = p.match(/^(-?\d+)\s*-\s*(-?\d+)$/); if (m) { const a = +m[1], b = +m[2]; return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => Math.min(a, b) + i) } return /^-?\d+$/.test(p) ? [+p] : [] }))].sort((a, b) => a - b)

/** בחירת דירה מתוך שרטוט הקומה. ניווט כמו בבניין: רשימת הקומות מהגבוהה לנמוכה בצד, חיצים וקיצורי מקלדת (↑ ↓).
 *  כל קומה מקבלת שרטוט משלה, או שקומה טיפוסית אחת משמשת כמה קומות. מנהל מסמן נקודה על כל דירה פעם אחת. */
export default function FloorPlanView({ project, units, picked, onUnit, onToggle, onQuote }: { project: Project; units: Unit[]; picked: string[]; onUnit: (u: Unit) => void; onToggle: (id: string) => void; onQuote: (ov: MeetingOverrides, calc: CalcModel | null, client: ClientRef | null) => void }) {
  const { isManager } = useApp()
  const calc = useCalc(project)
  const [meeting, setMeeting] = useState(false)
  const qc = useQueryClient()
  const plans = useQuery({ queryKey: ['floor_plans', project.id], queryFn: () => api.listRows<FloorPlan>('floor_plans', { project_id: project.id }) })
  const [building, setBuilding] = useState<string | null>(null)
  const [floor, setFloor] = useState<number | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const list = plans.data ?? []
  const buildings = [...new Set(list.map((p) => p.building ?? ''))].sort()
  const b = building ?? buildings[0] ?? ''
  // קומה => התוכנית שלה (בבניין הנבחר)
  const byFloor = new Map<number, FloorPlan>()
  for (const p of list.filter((x) => (x.building ?? '') === b)) for (const f of p.floors) if (!byFloor.has(f)) byFloor.set(f, p)
  const floors = [...byFloor.keys()].sort((x, y) => y - x)
  const cur = floor != null && byFloor.has(floor) ? floor : floors[floors.length - 1] ?? null
  const plan = cur != null ? byFloor.get(cur) : undefined
  const idx = cur == null ? -1 : floors.indexOf(cur)
  const up = idx > 0 ? floors[idx - 1] : null, down = idx >= 0 && idx < floors.length - 1 ? floors[idx + 1] : null
  const byId = useMemo(() => new Map(units.map((u) => [u.id, u])), [units])
  const free = (f: number) => units.filter((u) => (u.floor ?? 0) === f && (!b || (u.building ?? '') === b) && u.status === 'available').length
  const save = useMutation({ mutationFn: (p: Partial<FloorPlan> & { id?: string }) => api.saveSetting('floor_plans', p as Record<string, unknown>), onSuccess: () => qc.invalidateQueries({ queryKey: ['floor_plans', project.id] }) })
  // מעבר קומה במקלדת
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (editing || /input|select|textarea/i.test((e.target as HTMLElement)?.tagName ?? '')) return
      if (e.key === 'ArrowUp' && up != null) { e.preventDefault(); setFloor(up) }
      if (e.key === 'ArrowDown' && down != null) { e.preventDefault(); setFloor(down) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [up, down, editing])

  if (plans.isLoading) return <Spinner />
  const floorName = (f: number) => (f === 0 ? tx('קומת קרקע') : f < 0 ? tx('קומה {0}', f) : tx('קומה {0}', f))
  return (
    <div className="card p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {buildings.length > 1 && buildings.map((x) => <button key={x} onClick={() => { setBuilding(x); setFloor(null); setEditing(false) }} className={`rounded-full border px-3 py-1 text-sm ${b === x ? 'border-ink bg-rail text-white' : 'border-line bg-white text-ink'}`}>{x ? tx('בניין {0}', x) : tx('ללא בניין')}</button>)}
        {plan && <span className="text-sm text-slate-500">{plan.name}{plan.floors.length > 1 ? ` · ${tx('משמשת קומות {0}', plan.floors.join(', '))}` : ''}</span>}
        <div className="ms-auto flex gap-2">
          {plan && !editing && <Btn size="sm" variant="primary" onClick={() => setMeeting(true)}><Presentation size={14} />{tx('מצב פגישה')}</Btn>}
          {isManager && plan && <Btn size="sm" variant={editing ? 'primary' : undefined} onClick={() => setEditing(!editing)}>{editing ? <><Check size={14} />{tx('סיום סימון')}</> : <><Pencil size={14} />{tx('סימון דירות')}</>}</Btn>}
          {isManager && <Btn size="sm" onClick={() => setAdding(true)}><Plus size={14} />{tx('העלאת שרטוטים')}</Btn>}
        </div>
      </div>
      {!plan ? (
        <Empty title={tx('אין עדיין תוכנית קומה לפרויקט')} hint={tx('מעלים שרטוט לכל קומה (או קומה טיפוסית אחת), מסמנים נקודה על כל דירה פעם אחת, ומאז בוחרים דירות ישר מהשרטוט.')} action={isManager ? <Btn size="sm" variant="primary" onClick={() => setAdding(true)}>{tx('העלאת שרטוטים')}</Btn> : undefined} />
      ) : (
        <div className="flex flex-col gap-4 md:flex-row">
          {/* הבניין: הקומות מהגבוהה לנמוכה, כמו במעלית */}
          <nav aria-label={tx('קומות')} className="flex shrink-0 gap-1.5 overflow-x-auto md:w-36 md:flex-col md:overflow-visible">
            <button type="button" disabled={up == null} onClick={() => up != null && setFloor(up)} className="hidden items-center justify-center rounded-lg border border-line bg-white py-1 text-slate-500 hover:border-brand hover:text-brand disabled:opacity-30 md:flex" aria-label={tx('קומה למעלה')}><ChevronUp size={18} /></button>
            {floors.map((f) => { const n = free(f); return (
              <button key={f} type="button" onClick={() => { setFloor(f); setEditing(false) }} aria-current={f === cur}
                className={`flex shrink-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-start text-sm transition ${f === cur ? 'border-rail bg-rail text-white shadow' : 'border-line bg-white text-ink hover:border-brand'}`}>
                <span className="font-semibold">{floorName(f)}</span>
                <span className={`rounded-full px-1.5 text-[11px] ${f === cur ? 'bg-white/15 text-white' : n ? 'bg-[#eff8e2] text-[#4f8212]' : 'bg-slate-100 text-slate-400'}`} title={tx('דירות פנויות')}>{n}</span>
              </button>) })}
            <button type="button" disabled={down == null} onClick={() => down != null && setFloor(down)} className="hidden items-center justify-center rounded-lg border border-line bg-white py-1 text-slate-500 hover:border-brand hover:text-brand disabled:opacity-30 md:flex" aria-label={tx('קומה למטה')}><ChevronDown size={18} /></button>
            <p className="hidden text-center text-[11px] text-slate-400 md:block">{tx('אפשר גם בחיצים ↑ ↓ במקלדת')}</p>
          </nav>
          <div className="min-w-0 flex-1">
            {editing
              ? <PlanEditor key={plan.id} plan={plan} units={units} onSave={(areas) => save.mutate({ id: plan.id, areas })} onDelete={() => { if (window.confirm(tx('למחוק את השרטוט "{0}"?', plan.name))) { void api.deleteSetting('floor_plans', plan.id).then(() => { setEditing(false); setFloor(null); void qc.invalidateQueries({ queryKey: ['floor_plans', project.id] }) }) } }} saving={save.isPending} />
              : <LivePlan key={`${plan.id}-${cur}`} plan={plan} floor={cur} byId={byId} picked={picked} onUnit={onUnit} calc={calc} />}
          </div>
        </div>
      )}
      {save.error != null && <div className="mt-2"><ErrorNote error={save.error} /></div>}
      {meeting && plan && createPortal(
        <MeetingMode project={project} buildings={buildings} building={b} setBuilding={(x) => { setBuilding(x); setFloor(null) }} floors={floors} floor={cur} setFloor={setFloor} plan={plan}
          floorName={floorName} units={units} picked={picked} onToggle={onToggle} onQuote={(ov, c, cl) => { setMeeting(false); onQuote(ov, c, cl) }} onClose={() => setMeeting(false)} />, document.body)}
      {adding && <AddPlans projectId={project.id} building={b} taken={floors} onClose={() => setAdding(false)} onDone={(firstFloor) => { setAdding(false); if (firstFloor != null) setFloor(firstFloor); setEditing(true); void qc.invalidateQueries({ queryKey: ['floor_plans', project.id] }) }} />}
    </div>
  )
}

/** השרטוט עם נקודה צבעונית על כל דירה (לפי סטטוס). מעבר עכבר מראה פרטים, לחיצה פותחת או בוחרת */
function LivePlan({ plan, floor, byId, picked, onUnit, calc, big, dimTaken, active }: { plan: FloorPlan; floor: number | null; byId: Map<string, Unit>; picked: string[]; onUnit: (u: Unit) => void; calc?: CalcModel; big?: boolean; dimTaken?: boolean; active?: string | null }) {
  const [hover, setHover] = useState<{ u: Unit; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const areas = plan.areas.map((a) => ({ a, u: byId.get(a.units[String(floor)] ?? '') })).filter((x) => x.u) as { a: FloorArea; u: Unit }[]
  const info = (u: Unit) => { const q = quote(u, calc); const s = q.scenarios.find((x) => x.key === 'mid') ?? q.scenarios[0]; return s?.netYield ?? q.long?.netYield ?? null }
  return (
    <div>
      <div ref={box} className="relative mx-auto w-fit max-w-full select-none" onMouseLeave={() => setHover(null)}>
        <img src={plan.image_url} alt={plan.name} className={`block max-w-full rounded-lg border border-line ${big ? 'max-h-[calc(100vh-150px)]' : 'max-h-[72vh]'}`} draggable={false} />
        {areas.map(({ a, u }) => {
          const [cx, cy] = centroid(a.points), on = picked.includes(u.id), c = statusColor[u.status][0]
          return (
            <button key={a.id} type="button" onClick={() => onUnit(u)} aria-label={tx('דירה {0}', u.unit_number)}
              onMouseMove={big ? undefined : (e) => { const r = box.current!.getBoundingClientRect(); setHover({ u, x: e.clientX - r.left, y: e.clientY - r.top }) }}
              className={`group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center transition-opacity ${dimTaken && u.status !== 'available' ? 'opacity-35' : ''}`} style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>
              <span className={`flex items-center justify-center rounded-full border-[3px] border-white font-bold text-white shadow-[0_2px_8px_rgb(15_23_42/0.35)] transition-transform group-hover:scale-110 ${big ? 'h-12 min-w-12 px-2 text-[15px]' : 'h-9 min-w-9 px-1.5 text-[12px]'} ${on ? 'ring-4 ring-brand' : ''} ${active === u.id ? 'scale-110 ring-4 ring-ink/70' : ''}`} style={{ background: c }}>{u.unit_number}</span>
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

/** העלאת שרטוטים: אפשר כמה קבצים בבת אחת, קובץ לכל קומה. מספר הקומה נלקח משם הקובץ ("floor 2", "קומה 3") או לפי הסדר.
 *  לקומה טיפוסית מעלים קובץ אחד ומסמנים את כל הקומות שהיא משמשת (למשל 1-4). */
function AddPlans({ projectId, building, taken, onClose, onDone }: { projectId: string; building: string; taken: number[]; onClose: () => void; onDone: (firstFloor?: number) => void }) {
  const { account } = useApp()
  const [bld, setBld] = useState(building)
  const [rows, setRows] = useState<{ key: string; file: File; floors: string; preview: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<unknown>(null)
  const next = () => { const used = new Set([...taken, ...rows.flatMap((r) => parseFloors(r.floors))]); let f = 1; while (used.has(f)) f++; return f }
  const pick = (files: FileList | null) => {
    if (!files?.length) return
    const add: typeof rows = []
    const used = new Set([...taken, ...rows.flatMap((r) => parseFloors(r.floors))])
    for (const file of Array.from(files)) {
      const m = file.name.match(/(?:floor|קומה|fl|level)[\s_-]*(-?\d+)/i) ?? file.name.match(/(-?\d+)/)
      let f = m ? Number(m[1]) : NaN
      if (Number.isNaN(f) || used.has(f)) { f = 1; while (used.has(f)) f++ }
      used.add(f)
      add.push({ key: uid(), file, floors: String(f), preview: isPdfFile(file) ? '' : URL.createObjectURL(file) })
    }
    setRows([...rows, ...add])
  }
  const create = async () => {
    setBusy(true); setErr(null)
    try {
      for (const r of rows) {
        const fl = parseFloors(r.floors)
        const url = await api.uploadUnitPlan(account.id, isPdfFile(r.file) ? await pdfToImage(r.file) : r.file)
        await api.saveSetting('floor_plans', { project_id: projectId, name: fl.length > 1 ? tx('קומה טיפוסית') : tx('קומה {0}', fl[0]), building: bld.trim() || null, floors: fl, image_url: url, areas: [] })
      }
      onDone(Math.min(...rows.flatMap((r) => parseFloors(r.floors))))
    } catch (e) { setErr(e); setBusy(false) }
  }
  const ok = rows.length > 0 && rows.every((r) => parseFloors(r.floors).length > 0)
  return (
    <Modal wide title={tx('העלאת שרטוטי קומות')} onClose={onClose}
      footer={<><Btn onClick={onClose}>{tx('ביטול')}</Btn><Btn variant="primary" disabled={!ok || busy} onClick={() => void create()}>{busy ? tx('מעלה…') : tx('העלאה וסימון הדירות')}</Btn></>}>
      <div className="space-y-3">
        <Field label={tx('בניין (לא חובה)')}><input className="field !w-48" value={bld} onChange={(e) => setBld(e.target.value)} /></Field>
        <label className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 border-dashed border-line bg-[#fafbfd] px-4 py-6 text-sm text-slate-600 hover:border-brand ${busy ? 'opacity-50' : ''}`}>
          <Upload size={22} className="text-brand" />
          <b className="text-ink">{tx('בחירת קבצים: שרטוט לכל קומה (תמונה או PDF)')}</b>
          <span className="text-xs text-slate-400">{tx('אפשר לבחור כמה קבצים יחד. מספר הקומה נלקח משם הקובץ, ואפשר לתקן.')}</span>
          <input type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" disabled={busy} onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
        </label>
        {rows.length > 0 && (
          <div className="divide-y divide-line rounded-lg border border-line">
            {rows.map((r) => (
              <div key={r.key} className="flex items-center gap-3 p-2">
                {r.preview ? <img src={r.preview} alt="" className="h-14 w-20 rounded border border-line object-contain" /> : <span className="flex h-14 w-20 items-center justify-center rounded border border-line text-xs text-slate-400">PDF</span>}
                <span className="min-w-0 flex-1 truncate text-sm text-ink" dir="ltr">{r.file.name}</span>
                <label className="flex items-center gap-1.5 text-sm text-slate-600">{tx('קומות')}
                  <input className="field !h-8 !w-24" dir="ltr" value={r.floors} placeholder="1 / 1-4" onChange={(e) => setRows(rows.map((x) => (x.key === r.key ? { ...x, floors: e.target.value } : x)))} />
                </label>
                <button className="text-slate-400 hover:text-[#e5245e]" aria-label={tx('הסרה')} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-400">{tx('קומה טיפוסית: מעלים קובץ אחד וכותבים את כל הקומות שהוא משמש, למשל 1-4. מ-PDF נלקח העמוד הראשון.')}{rows.length === 0 && taken.length ? ` ${tx('הקומה הבאה שעוד אין לה שרטוט: {0}', next())}` : ''}</p>
        {err != null && <ErrorNote error={err} />}
      </div>
    </Modal>
  )
}

import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Check, ExternalLink, FileText, Lock, Pencil, RotateCcw, Share2, SlidersHorizontal, UserRound, X } from 'lucide-react'
import ShareLinks, { sendShareLink, shareUrl } from './ShareLinks'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { CalcModel, FloorArea, FloorPlan, Opportunity, Project, Unit, UnitRent } from '../lib/types'
import ClientPicker from './ClientPicker'
import { markSold, releaseUnit, reserveUnit, type ClientRef } from '../lib/dealActions'
import { contactHref } from '../lib/util'
import CalcModelEditor, { useCalc } from './CalcModelEditor'
import { cleanRent, quote, scenarioKeys, type ScenarioKey } from '../lib/quote'
import { eur } from './charts'
import { Btn, ErrorNote, Modal } from './ui'
import QuoteView from './QuoteView'
import { centroid, statusColor, unitLine } from './planShared'

/** מחיר וצפי שכירות שהותאמו בפגישה. הם משנים את המספרים בפגישה ובהצעת המחיר, לא את המלאי */
export type MeetingOverrides = Record<string, { list_price?: number | null; rent?: UnitRent }>

const scLabel = (k: ScenarioKey) => (k === 'low' ? tx('שמרני') : k === 'mid' ? tx('ריאלי') : tx('אופטימי'))
const scColor: Record<ScenarioKey, string> = { low: '#c2410c', mid: '#1d4ed8', high: '#15803d' }
const compact = (n: number) => (n >= 1e6 ? `€${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : `€${Math.round(n / 1000)}K`)
const byNumber = (a: Unit, b: Unit) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true })

/** מצב פגישה: מסך מלא להצגה ללקוח. בצד חתך של הבניין (כל קומה וכל הדירות בה בצבע הסטטוס),
 *  במרכז שרטוט הקומה (או כרטיסי הדירות, כשאין שרטוט) עם המחיר מתחת לכל דירה פנויה, ובצד כרטיס הדירה.
 *  אפשר לעבור בין פרויקטים בלי לצאת, והצעת המחיר נפתחת מעל הפגישה וחוזרת אליה. */
export default function MeetingMode({ initialProjectId, initialClient, onClose }: { initialProjectId: string; initialClient?: ClientRef | null; onClose: () => void }) {
  const { lookups } = useApp()
  const projects = lookups.projects.filter((p) => !p.is_workspace)
  const [pid, setPid] = useState(initialProjectId)
  const project = projects.find((p) => p.id === pid) ?? projects[0]
  const unitsQ = useQuery({ queryKey: ['units', project.id], queryFn: () => api.listRows<Unit>('units', { project_id: project.id }) })
  const plansQ = useQuery({ queryKey: ['floor_plans', project.id], queryFn: () => api.listRows<FloorPlan>('floor_plans', { project_id: project.id }) })
  const units = unitsQ.data ?? [], plans = plansQ.data ?? []
  const calc = useCalc(project)
  const [client, setClient] = useState<ClientRef | null>(initialClient ?? null)
  const [building, setBuilding] = useState<string | null>(null)
  const [floor, setFloor] = useState<number | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [quoteOf, setQuoteOf] = useState<{ ov: MeetingOverrides; calc: CalcModel | null } | null>(null)
  const buildings = [...new Set([...plans.map((p) => p.building ?? ''), ...units.map((u) => u.building ?? '')])].sort()
  const b = building ?? buildings[0] ?? ''
  const byFloor = new Map<number, FloorPlan>()
  for (const p of plans.filter((x) => (x.building ?? '') === b)) for (const f of p.floors) if (!byFloor.has(f)) byFloor.set(f, p)
  const floors = [...new Set([...byFloor.keys(), ...units.filter((u) => (u.building ?? '') === b).map((u) => u.floor ?? 0)])].sort((x, y) => y - x)
  const cur = floor != null && floors.includes(floor) ? floor : floors[floors.length - 1] ?? null
  const idx = cur == null ? -1 : floors.indexOf(cur)
  const up = idx > 0 ? floors[idx - 1] : null, down = idx >= 0 && idx < floors.length - 1 ? floors[idx + 1] : null
  // מעבר קומה בחיצים, כמו מעלית
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (quoteOf || /input|select|textarea/i.test((e.target as HTMLElement)?.tagName ?? '') || document.querySelector('[role=dialog][aria-modal=true] [role=dialog]')) return
      if (e.key === 'ArrowUp' && up != null) { e.preventDefault(); setFloor(up) }
      if (e.key === 'ArrowDown' && down != null) { e.preventDefault(); setFloor(down) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [up, down, quoteOf])
  const floorName = (f: number) => (f === 0 ? tx('קומת קרקע') : tx('קומה {0}', f))
  const switchProject = (id: string) => { setPid(id); setBuilding(null); setFloor(null); setPicked([]) }
  return (
    <>
      <MeetingScreen key={project.id} project={project} projects={projects} onProject={switchProject} loading={unitsQ.isLoading || plansQ.isLoading}
        buildings={buildings} building={b} setBuilding={(x) => { setBuilding(x); setFloor(null) }} floors={floors} floor={cur} setFloor={setFloor}
        plan={cur != null ? byFloor.get(cur) : undefined} floorName={floorName} units={units} client={client} setClient={setClient}
        picked={picked} onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
        onQuote={(ov, c) => setQuoteOf({ ov, calc: c })} onClose={onClose} />
      {quoteOf && <QuoteView project={project} units={units.filter((u) => picked.includes(u.id)).map((u) => ({ ...u, ...quoteOf.ov[u.id] }))} overrides={quoteOf.ov} customCalc={quoteOf.calc} calc={quoteOf.calc ?? calc} client={client} onClient={setClient} onClose={() => setQuoteOf(null)} />}
    </>
  )
}

function MeetingScreen({ project, projects, onProject, loading, buildings, building, setBuilding, floors, floor, setFloor, plan, floorName, units, client, setClient, picked, onToggle, onQuote, onClose }: {
  project: Project; projects: Project[]; onProject: (id: string) => void; loading: boolean
  buildings: string[]; building: string; setBuilding: (b: string) => void; floors: number[]; floor: number | null; setFloor: (f: number) => void; plan?: FloorPlan
  floorName: (f: number) => string; units: Unit[]; client: ClientRef | null; setClient: (c: ClientRef | null) => void
  picked: string[]; onToggle: (id: string) => void; onQuote: (ov: MeetingOverrides, calc: CalcModel | null) => void; onClose: () => void
}) {
  const [picker, setPicker] = useState<{ then?: (c: ClientRef) => void } | null>(null)
  const holders = useQuery({ queryKey: ['opportunities', 'units', project.id, units.length], queryFn: () => api.listOpportunities({ unitIds: units.map((u) => u.id) }) })
  const holderOf = (id: string) => (holders.data ?? []).find((o) => o.unit_id === id && (o.status === 'open' || o.status === 'won'))
  const base = useCalc(project)
  // פרמטרים שהותאמו ללקוח הזה (למשל מס רכישה אחר, בלי ניהול). null = של החברה/הפרויקט
  const [mCalc, setMCalc] = useState<CalcModel | null>(null)
  const [calcOpen, setCalcOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [draft, setDraft] = useState<CalcModel>(base)
  const calc = mCalc ?? base
  const [cardId, setCardId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [prices, setPrices] = useState(true)
  const [onlyFree, setOnlyFree] = useState(false)
  const [ov, setOv] = useState<MeetingOverrides>({})
  // דירות שהוצגו בפגישה, לסיכום בסוף
  const [seen, setSeen] = useState<string[]>([])
  const [wrap, setWrap] = useState(false)
  const finish = () => (client && (seen.length || picked.length) ? setWrap(true) : onClose())
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (calcOpen || picker || shareOpen || wrap || document.querySelector('.quote-root')) return
      if (editing) setEditing(false)
      else if (cardId) setCardId(null)
      else finish()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [cardId, editing, calcOpen, picker, shareOpen, wrap, onClose, client, seen, picked]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setCardId(null); setEditing(false) }, [floor, building])

  const eff = (u: Unit): Unit => ({ ...u, ...ov[u.id] })
  const inB = units.filter((u) => !building || (u.building ?? '') === building)
  const onFloor = (f: number | null) => inB.filter((u) => (u.floor ?? 0) === f).sort(byNumber)
  const count = (s: Unit['status']) => inB.filter((u) => u.status === s).length
  const here = onFloor(floor)
  const freeHere = here.filter((u) => u.status === 'available').length
  const byId = new Map(units.map((u) => [u.id, u]))
  const areas = (plan?.areas ?? []).map((a) => ({ a, u: byId.get(a.units[String(floor)] ?? '') })).filter((x) => x.u) as { a: FloorArea; u: Unit }[]
  const card = cardId ? byId.get(cardId) : undefined
  const open = (u: Unit) => { setCardId(u.id); setEditing(false); setSeen((x) => (x.includes(u.id) ? x : [...x, u.id])) }

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-[#eceff1]" role="dialog" aria-modal="true" aria-label={tx('מצב פגישה')}>
      <header className="flex flex-wrap items-center gap-x-7 gap-y-3 border-b border-line bg-white px-5 py-3">
        <div className="min-w-0">
          {projects.length > 1
            ? <select value={project.id} onChange={(e) => onProject(e.target.value)} aria-label={tx('פרויקט')} className="-ms-1 cursor-pointer rounded-md bg-transparent px-1 !text-[1.35rem] !font-bold leading-tight text-ink hover:bg-sand focus:outline-none">{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            : <div className="text-[1.35rem] font-bold leading-tight text-ink">{project.name}</div>}
          <div className="text-sm text-slate-500">{tx('{0} פנויות מתוך {1} דירות', count('available'), inB.length)}</div>
        </div>
        <div className="w-56">
          <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
            {(['available', 'reserved', 'sold'] as const).map((k) => <span key={k} style={{ width: `${inB.length ? (count(k) / inB.length) * 100 : 0}%`, background: statusColor[k][0] }} />)}
          </div>
          <div className="mt-1.5 flex gap-3 text-xs text-slate-600">
            {(['available', 'reserved', 'sold'] as const).map((k) => <span key={k} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: statusColor[k][0] }} />{statusColor[k][1]} <b className="text-ink">{count(k)}</b></span>)}
          </div>
        </div>
        {buildings.length > 1 && (
          <div className="seg">{buildings.map((x) => <button key={x} data-on={building === x} onClick={() => setBuilding(x)}>{x ? tx('בניין {0}', x) : tx('ללא בניין')}</button>)}</div>
        )}
        <div className="ms-auto flex flex-wrap items-center gap-5">
          {client
            ? <span className="flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft py-1 pe-1.5 ps-3 text-sm text-ink">
                <UserRound size={14} className="text-brand" /><b className="font-semibold">{client.name}</b>
                <a href={contactHref(client.id)} target="_blank" rel="noreferrer" className="rounded p-0.5 text-slate-500 hover:text-brand" aria-label={tx('פתיחת כרטיס הלקוח')} title={tx('פתיחת כרטיס הלקוח')}><ExternalLink size={13} /></a>
                <button type="button" onClick={() => setClient(null)} className="rounded p-0.5 text-slate-500 hover:text-ink" aria-label={tx('הסרת הלקוח')}><X size={13} /></button>
              </span>
            : <button type="button" onClick={() => setPicker({})} className="flex items-center gap-1.5 rounded-full border border-dashed border-slate-400 px-3 py-1 text-sm text-slate-700 hover:border-brand hover:text-brand"><UserRound size={14} />{tx('בחירת לקוח לפגישה')}</button>}
          <button type="button" onClick={() => setShareOpen(true)} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-sm text-slate-700 hover:border-slate-400"><Share2 size={14} />{client ? tx('שליחת הדף ל{0}', client.name.split(' ')[0]) : tx('שיתוף זמינות')}</button>
          <button type="button" onClick={() => { setDraft(calc); setCalcOpen(true) }} className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm ${mCalc ? 'border-[#f5d9a8] bg-[#fff7e6] text-[#9a5b00]' : 'border-line text-slate-700 hover:border-slate-400'}`}>
            <SlidersHorizontal size={14} />{mCalc ? tx('חישוב מותאם ללקוח') : tx('פרמטרי חישוב')}
          </button>
          <Switch on={onlyFree} set={setOnlyFree} label={tx('רק פנויות')} />
          <Switch on={prices} set={setPrices} label={tx('מחירים')} />
          {picked.length > 0 && <Btn variant="primary" onClick={() => onQuote(ov, mCalc)}><FileText size={15} />{tx('הצעת מחיר ({0})', picked.length)}</Btn>}
          {client && (seen.length > 0 || picked.length > 0) && <Btn onClick={finish}><Check size={15} />{tx('סיום פגישה')}</Btn>}
          <button onClick={finish} className="rounded-md p-2 text-slate-500 hover:bg-sand" aria-label={tx('סגירה')}><X size={20} /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:p-4 lg:flex-row lg:gap-4 lg:overflow-hidden">
        {/* חתך הבניין: כל שורה היא קומה, כל מלבן הוא דירה בצבע הסטטוס שלה */}
        <nav aria-label={tx('קומות')} className="flex shrink-0 gap-2 overflow-x-auto pb-1 lg:w-56 lg:flex-col lg:gap-1.5 lg:overflow-y-auto lg:pb-0">
          {floors.map((f) => {
            const us = onFloor(f), on = f === floor, n = us.filter((u) => u.status === 'available').length
            return (
              <button key={f} type="button" onClick={() => setFloor(f)} aria-current={on}
                className={`min-w-[150px] shrink-0 rounded-xl border px-3.5 py-2.5 text-start transition ${on ? 'border-rail bg-rail text-white shadow-[0_8px_20px_-10px_rgb(15_23_42/0.7)]' : 'border-transparent bg-white text-ink hover:border-slate-300'}`}>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[15px] font-bold">{floorName(f)}</span>
                  <span className={`text-xs ${on ? 'text-white/75' : n ? 'text-[#4f8212]' : 'text-slate-400'}`}>{n ? tx('{0} פנויות', n) : tx('אין פנויות')}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1" aria-hidden>
                  {us.map((u) => <span key={u.id} className={`h-2.5 w-5 rounded-[3px] ${on ? 'ring-1 ring-white/30' : ''}`} style={{ background: statusColor[u.status][0] }} />)}
                </div>
              </button>
            )
          })}
        </nav>

        <section className="flex min-w-0 shrink-0 flex-col rounded-2xl bg-white ring-1 ring-black/5 lg:min-h-0 lg:flex-1 lg:shrink">
          <div className="flex items-end justify-between gap-3 px-5 pt-4">
            <div>
              {building && <div className="text-xs text-slate-500">{tx('בניין {0}', building)}</div>}
              <div className="text-2xl font-bold leading-tight text-ink">{floor != null ? floorName(floor) : ''}</div>
            </div>
            <div className="text-sm text-slate-500">{tx('{0} מתוך {1} פנויות', freeHere, here.length)}</div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto p-4 sm:p-6" style={{ backgroundImage: 'radial-gradient(#dde3e7 1px, transparent 1px)', backgroundSize: '18px 18px' }}>
            {loading ? <span className="text-slate-400">{tx('טוען…')}</span> : !plan ? (
              // בלי שרטוט: כרטיס גדול לכל דירה בקומה
              <div key={`tiles-${floor}`} className="plan-in grid w-full max-w-3xl grid-cols-2 gap-3 self-start sm:grid-cols-3">
                {here.map((u) => {
                  const e = eff(u), sel = cardId === u.id, free = u.status === 'available', mine = client && holderOf(u.id)?.contact_id === client.id
                  return (
                    <button key={u.id} type="button" onClick={() => open(u)} aria-pressed={sel}
                      className={`relative rounded-2xl border-2 bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 ${sel ? 'border-ink' : 'border-transparent'} ${onlyFree && !free ? 'opacity-35' : ''}`}>
                      <span className="absolute inset-x-0 top-0 h-1.5 rounded-t-2xl" style={{ background: statusColor[u.status][0] }} />
                      {picked.includes(u.id) && <span className="absolute end-2 top-3 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white"><Check size={12} strokeWidth={3} /></span>}
                      <div className="text-xl font-bold text-ink">{u.unit_number}</div>
                      <div className="text-xs text-slate-500">{unitLine(u)}</div>
                      <div className="mt-3 text-sm font-semibold">{free ? (prices && e.list_price ? <span className="num text-ink">{eur(e.list_price)}</span> : <span className="text-[#4f8212]">{statusColor.available[1]}</span>) : mine ? <span className="text-brand">{tx('שמורה ל{0}', client!.name.split(' ')[0])}</span> : <span className="text-slate-400">{statusColor[u.status][1]}</span>}</div>
                    </button>
                  )
                })}
                {!here.length && <p className="col-span-full py-10 text-center text-slate-400">{tx('אין דירות רשומות בקומה הזו')}</p>}
              </div>
            ) : (
            <div key={`${plan.id}-${floor}`} className="plan-in relative w-fit max-w-full select-none">
              <img src={plan.image_url} alt={plan.name} draggable={false} className="block max-h-[calc(100vh-230px)] max-w-full rounded-lg bg-white shadow-[0_10px_30px_-16px_rgb(15_23_42/0.35)] ring-1 ring-black/5" />
              {areas.map(({ a, u }) => {
                const e = eff(u), [cx, cy] = centroid(a.points), sel = cardId === u.id, pk = picked.includes(u.id), free = u.status === 'available'
                return (
                  <button key={a.id} type="button" onClick={() => open(u)} aria-label={tx('דירה {0}', u.unit_number)} aria-pressed={sel}
                    className={`group absolute -translate-x-1/2 -translate-y-1/2 transition-opacity ${onlyFree && !free ? 'opacity-30' : ''}`} style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>
                    <span className={`relative flex h-12 min-w-12 items-center justify-center rounded-full border-[3px] border-white px-2 text-[15px] font-bold text-white shadow-[0_3px_10px_rgb(15_23_42/0.35)] transition-transform group-hover:scale-110 ${sel ? 'scale-110 ring-4 ring-ink/80' : ''}`} style={{ background: statusColor[u.status][0] }}>
                      {u.unit_number}
                      {pk && <span className="absolute -end-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand text-white ring-2 ring-white"><Check size={12} strokeWidth={3} /></span>}
                    </span>
                    {free && prices && e.list_price
                      ? <span className={`num absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-semibold shadow-sm ring-1 ${ov[u.id] ? 'bg-[#fff7e6] text-[#9a5b00] ring-[#f5d9a8]' : 'bg-white text-ink ring-black/5'}`}>{compact(e.list_price)}</span>
                      : !free && client && holderOf(u.id)?.contact_id === client.id ? <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm">{tx('שמורה ל{0}', client.name.split(' ')[0])}</span>
                      : !free ? <span className="absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-500 shadow-sm ring-1 ring-black/5">{statusColor[u.status][1]}</span> : null}
                  </button>
                )
              })}
            </div>
            )}
          </div>
        </section>

        <aside className="w-full shrink-0 rounded-2xl bg-white ring-1 ring-black/5 lg:w-[380px] lg:overflow-y-auto">
          {card
            ? <UnitCard key={card.id} u={card} ov={ov[card.id]} setOv={(v) => setOv((o) => { const n = { ...o }; if (v) n[card.id] = v; else delete n[card.id]; return n })}
                project={project} calc={calc} client={client} holder={holderOf(card.id)} needClient={(then) => setPicker({ then })} floorLabel={floor != null ? floorName(floor) : ''} prices={prices} picked={picked.includes(card.id)} onToggle={() => onToggle(card.id)}
                editing={editing} setEditing={setEditing} onBack={() => { setCardId(null); setEditing(false) }} />
            : (
              <div className="p-4">
                <div className="mb-1 px-1 text-sm font-semibold text-ink">{tx('הדירות ב{0}', floor != null ? floorName(floor) : '')}</div>
                <ul className="divide-y divide-line">
                  {here.map((u) => { const e = eff(u); return (
                    <li key={u.id}>
                      <button type="button" onClick={() => open(u)} className={`flex w-full items-center gap-3 rounded-lg px-1.5 py-3 text-start hover:bg-[#f4f7f9] ${onlyFree && u.status !== 'available' ? 'opacity-40' : ''}`}>
                        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: statusColor[u.status][0] }} />
                        <span className="min-w-0 flex-1">
                          <b className="text-ink">{tx('דירה {0}', u.unit_number)}</b>
                          <span className="block truncate text-xs text-slate-500">{unitLine(u)}</span>
                        </span>
                        {u.status === 'available' ? (prices && e.list_price ? <span className="num font-semibold text-ink">{eur(e.list_price)}</span> : null) : <span className="text-xs text-slate-400">{statusColor[u.status][1]}</span>}
                      </button>
                    </li>) })}
                </ul>
                {!here.length && <p className="px-1 py-6 text-sm text-slate-400">{tx('אין דירות רשומות בקומה הזו')}</p>}
                <p className="mt-2 px-1 text-xs text-slate-400">{tx('לוחצים על דירה בשרטוט או ברשימה כדי לראות מחיר ותשואות')}</p>
              </div>
            )}
        </aside>
      </div>
      {shareOpen && <ShareLinks project={project} preset={client} context={{ unit_ids: picked, overrides: ov, calc: mCalc }} onClose={() => setShareOpen(false)} />}
      {wrap && client && <WrapUp project={project} client={client} units={units} seen={seen} picked={picked} ov={ov} calc={mCalc} onBack={() => setWrap(false)} onDone={onClose} />}
      {picker && (
        <Modal title={tx('בחירת לקוח לפגישה')} onClose={() => setPicker(null)}>
          <p className="mb-3 text-sm text-slate-600">{tx('שריון דירה והצעת מחיר יירשמו בכרטיס של הלקוח שנבחר.')}</p>
          <ClientPicker autoFocus onPick={(c) => { setClient(c); const t = picker.then; setPicker(null); t?.(c) }} />
          <div className="h-56" />
        </Modal>
      )}
      {calcOpen && (
        <Modal wide title={tx('פרמטרי חישוב ללקוח הזה')} onClose={() => setCalcOpen(false)}
          footer={<>{mCalc && <Btn className="me-auto" onClick={() => { setMCalc(null); setCalcOpen(false) }}><RotateCcw size={14} />{tx('חזרה לפרמטרי החברה')}</Btn>}<Btn onClick={() => setCalcOpen(false)}>{tx('ביטול')}</Btn><Btn variant="primary" onClick={() => { setMCalc(draft); setCalcOpen(false) }}>{tx('החלה בפגישה')}</Btn></>}>
          <p className="mb-4 rounded-lg bg-[#f4f7f9] px-3 py-2 text-xs text-slate-600">{tx('השינויים חלים רק על הפגישה הזו ועל הצעת המחיר שתופק ממנה. הפרמטרים של החברה לא משתנים.')}</p>
          <CalcModelEditor value={draft} onChange={setDraft} />
        </Modal>
      )}
    </div>
  )
}

function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => set(!on)} className="flex items-center gap-2 text-sm text-slate-700">
      <span className={`flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${on ? 'justify-end bg-brand' : 'justify-start bg-slate-300'}`}>
        <span className="h-4 w-4 rounded-full bg-white shadow" />
      </span>
      {label}
    </button>
  )
}

/** כרטיס דירה בפגישה. "עדכון מחיר ותשואה" פותח שדות: מחיר, ולכל תרחיש מחיר ללילה ותפוסה (או שכר דירה חודשי),
 *  והתשואות מתעדכנות תוך כדי הקלדה. "החלה בפגישה" משנה רק את הפגישה ואת הצעת המחיר; מנהל יכול גם לשמור במלאי. */
function UnitCard({ u, ov, setOv, project, calc, client, holder, needClient, floorLabel, prices, picked, onToggle, editing, setEditing, onBack }: {
  u: Unit; ov?: MeetingOverrides[string]; setOv: (v: MeetingOverrides[string] | null) => void; project: Project; calc: CalcModel; client: ClientRef | null; holder?: Opportunity; needClient: (then: (c: ClientRef) => void) => void; floorLabel: string; prices: boolean
  picked: boolean; onToggle: () => void; editing: boolean; setEditing: (v: boolean) => void; onBack: () => void
}) {
  const { isManager, lookups, user } = useApp()
  const qc = useQueryClient()
  const e = { ...u, ...ov }
  const [confirm, setConfirm] = useState(false)
  const [until, setUntil] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 7); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })
  const [reveal, setReveal] = useState(false)
  const refresh = () => { for (const k of ['units', 'opportunities', 'activities', 'contacts', 'summary']) void qc.invalidateQueries({ queryKey: [k] }) }
  const reserve = useMutation({ mutationFn: (c: ClientRef) => reserveUnit({ client: c, unit: u, price: e.list_price ?? null, project, stages: lookups.stages, userId: user.id, until }), onSuccess: () => { setConfirm(false); refresh() } })
  const sold = useMutation({ mutationFn: () => markSold({ oppId: holder!.id, contactId: holder!.contact_id, unit: u, project, stages: lookups.stages, userId: user.id }), onSuccess: refresh })
  const release = useMutation({ mutationFn: () => releaseUnit({ oppId: holder!.id, contactId: holder!.contact_id, unit: u, project, userId: user.id }), onSuccess: refresh })
  const [price, setPrice] = useState<string>(String(e.list_price ?? ''))
  const [rent, setRent] = useState<UnitRent>(e.rent ?? { mode: 'short', short: {} })
  useEffect(() => { if (editing) { setPrice(String(e.list_price ?? '')); setRent(e.rent ?? { mode: 'short', short: {} }) } }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = editing ? { ...u, list_price: Number(price) || 0, rent } : e
  const q = quote(shown, calc)
  const mode = shown.rent?.mode ?? (shown.rent?.long?.monthly && !q.scenarios.length ? 'long' : 'short')
  const save = useMutation({
    mutationFn: (p: Record<string, unknown>) => api.saveSetting('units', { id: u.id, ...p }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['units'] }) },
  })
  const setSc = (k: ScenarioKey, f: 'night' | 'occ', v: string) => setRent({ ...rent, short: { ...rent.short, [k]: { ...rent.short?.[k], [f]: v === '' ? null : Number(v) } } })
  const apply = () => { setOv({ list_price: Number(price) || null, rent: cleanRent(rent) }); setEditing(false) }
  const persist = () => save.mutate({ list_price: Number(price) || null, rent: cleanRent(rent) }, { onSuccess: () => { setOv(null); setEditing(false) } })
  const facts: [string, string | null][] = [
    [tx('חדרים'), u.rooms != null ? String(u.rooms) : null], [tx('ברוטו'), u.sqm ? tx('{0} מ"ר', u.sqm) : null],
    [tx('נטו'), u.net_sqm ? tx('{0} מ"ר', u.net_sqm) : null], [tx('מרפסת'), u.balcony_sqm ? tx('{0} מ"ר', u.balcony_sqm) : null],
  ]

  return (
    <div className="anim-pop p-5">
      <button type="button" onClick={onBack} className="mb-3 flex items-center gap-1 text-xs text-slate-500 hover:text-ink"><ArrowRight size={14} className="ltr:rotate-180" />{tx('כל הדירות ב{0}', floorLabel)}</button>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[1.75rem] font-bold leading-none text-ink">{tx('דירה {0}', u.unit_number)}</div>
          <div className="mt-1.5 text-sm text-slate-500">{[floorLabel, u.unit_type].filter(Boolean).join(', ')}</div>
        </div>
        <span className="rounded-full px-3 py-1 text-sm font-semibold text-white" style={{ background: statusColor[u.status][0] }}>{statusColor[u.status][1]}</span>
      </div>

      <dl className="mt-5 grid grid-cols-4 divide-x divide-line rounded-xl border border-line">
        {facts.map(([k, v]) => <div key={k} className="px-2 py-2.5 text-center"><dt className="text-[11px] text-slate-500">{k}</dt><dd className="mt-0.5 text-[15px] font-semibold text-ink">{v ?? '—'}</dd></div>)}
      </dl>

      {editing ? (
        <div className="mt-5 space-y-4">
          <label className="block">
            <span className="label">{calc.price_includes_costs ? tx('מחיר (כולל הוצאות רכישה וריהוט)') : tx('מחיר הנכס (נטו)')}</span>
            <div className="relative"><span className="pointer-events-none absolute inset-y-0 start-2.5 flex items-center text-slate-400">€</span>
              <input className="field num ps-7 text-lg font-semibold" inputMode="numeric" value={price} onChange={(x) => setPrice(x.target.value.replace(/[^\d.]/g, ''))} autoFocus /></div>
          </label>
          <div className="seg"><button data-on={mode === 'short'} onClick={() => setRent({ ...rent, mode: 'short' })}>{tx('השכרה קצרה')}</button><button data-on={mode === 'long'} onClick={() => setRent({ ...rent, mode: 'long' })}>{tx('השכרה ארוכה')}</button></div>
          {mode === 'short' ? (
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] text-slate-500"><th className="pb-1 text-start font-normal">{tx('תרחיש')}</th><th className="pb-1 font-normal">{tx('€ ללילה')}</th><th className="pb-1 font-normal">{tx('תפוסה %')}</th><th className="pb-1 text-end font-normal">{tx('נטו')}</th></tr></thead>
              <tbody>
                {scenarioKeys.map((k) => { const r = q.scenarios.find((s) => s.key === k); return (
                  <tr key={k}>
                    <td className="py-1 pe-2 font-medium" style={{ color: scColor[k] }}>{scLabel(k)}</td>
                    <td className="px-1 py-1"><input className="field num text-center" inputMode="numeric" value={rent.short?.[k]?.night ?? ''} onChange={(x) => setSc(k, 'night', x.target.value.replace(/[^\d.]/g, ''))} /></td>
                    <td className="px-1 py-1"><input className="field num text-center" inputMode="numeric" value={rent.short?.[k]?.occ ?? ''} onChange={(x) => setSc(k, 'occ', x.target.value.replace(/[^\d.]/g, ''))} /></td>
                    <td className="num py-1 ps-2 text-end font-bold" style={{ color: scColor[k] }}>{r ? `${r.netYield}%` : '—'}</td>
                  </tr>) })}
              </tbody>
            </table>
          ) : (
            <label className="block">
              <span className="label">{tx('שכר דירה חודשי')}</span>
              <div className="flex items-center gap-3">
                <input className="field num" inputMode="numeric" value={rent.long?.monthly ?? ''} onChange={(x) => setRent({ ...rent, long: { monthly: x.target.value === '' ? null : Number(x.target.value.replace(/[^\d.]/g, '')) } })} />
                <span className="num shrink-0 font-bold text-[#1d4ed8]">{q.long ? tx('{0}% נטו', q.long.netYield) : '—'}</span>
              </div>
            </label>
          )}
          <div className="flex flex-wrap gap-2">
            <Btn variant="primary" onClick={apply}><Check size={15} />{tx('החלה בפגישה')}</Btn>
            {isManager && <Btn onClick={persist} disabled={save.isPending}>{save.isPending ? tx('שומר...') : tx('שמירה במלאי')}</Btn>}
            <Btn onClick={() => setEditing(false)}>{tx('ביטול')}</Btn>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">{isManager ? tx('"החלה בפגישה" משנה רק את המספרים כאן ובהצעת המחיר. "שמירה במלאי" מעדכנת את הדירה לכולם.') : tx('השינוי חל רק על הפגישה ועל הצעת המחיר, המלאי לא משתנה.')}</p>
        </div>
      ) : (
        <>
          {prices && e.list_price ? (
            <div className="mt-5">
              <div className="flex items-center gap-2 text-xs text-slate-500">{tx('מחיר')}
                {ov && <span className="rounded-full bg-[#fff7e6] px-2 py-0.5 text-[11px] font-medium text-[#9a5b00]">{tx('מותאם לפגישה')}</span>}
              </div>
              <div className="num text-[2rem] font-bold leading-tight text-ink">{eur(e.list_price)}</div>
              {ov && u.list_price !== e.list_price && <div className="text-xs text-slate-400">{tx('במחירון: {0}', eur(u.list_price ?? 0))}</div>}
              <div className="mt-0.5 text-xs text-slate-500">{calc.price_includes_costs ? tx('כולל עלויות רכישה {0}', eur(Math.round(q.costs + q.furnish))) : tx('ועוד עלויות רכישה {0}', eur(Math.round(q.costs + q.furnish)))}</div>
            </div>
          ) : null}

          {q.scenarios.length > 0 && (
            <div className="mt-5">
              <div className="mb-2 text-xs text-slate-500">{tx('תשואה נטו בהשכרה קצרה')}</div>
              <div className="grid grid-cols-3 gap-2">
                {q.scenarios.map((s) => (
                  <div key={s.key} className={`rounded-xl border px-2 py-3 text-center ${s.key === 'mid' ? 'border-[#bfd3fb] bg-[#f3f7ff]' : 'border-line'}`}>
                    <div className="text-[11px] font-medium" style={{ color: scColor[s.key] }}>{scLabel(s.key)}</div>
                    <div className="num mt-0.5 text-[1.35rem] font-bold leading-tight" style={{ color: scColor[s.key] }}>{s.netYield}%</div>
                    <div className="num mt-1 text-[11px] text-slate-500">€{s.night} × {s.occ}%</div>
                    <div className="num text-[11px] text-slate-500">{tx('{0} בשנה', eur(Math.round(s.net)))}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {!q.scenarios.length && q.long && (
            <div className="mt-5 rounded-xl border border-line px-4 py-3">
              <div className="text-xs text-slate-500">{tx('השכרה ארוכה')}</div>
              <div className="num text-[1.35rem] font-bold text-[#1d4ed8]">{tx('{0}% נטו', q.long.netYield)}</div>
              <div className="num text-xs text-slate-500">{tx('{0} לחודש, {1} נטו בשנה', eur(q.long.monthly), eur(Math.round(q.long.net)))}</div>
            </div>
          )}
          {!q.scenarios.length && !q.long && <p className="mt-5 text-sm text-slate-400">{tx('עוד לא הוזן צפי שכירות לדירה הזו')}</p>}

          <div className="mt-5 flex flex-col gap-2">
            {u.status === 'available' ? (
              <>
                <Btn variant={picked ? undefined : 'primary'} className="w-full justify-center" onClick={onToggle}>{picked ? <><Check size={15} />{tx('בהצעת המחיר (הסרה)')}</> : <><FileText size={15} />{tx('הוספה להצעת מחיר')}</>}</Btn>
                {confirm && client ? (
                  <div className="rounded-xl border border-[#f5d9a8] bg-[#fff7e6] p-3 text-sm">
                    <p className="text-ink">{tx('לשריין את דירה {0} ל{1}? הדירה תסומן כשמורה ותיפתח הזדמנות מכירה בכרטיס.', u.unit_number, client.name)}</p>
                    <label className="mt-2 flex items-center gap-2 text-slate-700">{tx('שריון עד')}<input type="date" className="field !w-auto" value={until} onChange={(x) => setUntil(x.target.value)} /></label>
                    <p className="mt-1 text-xs text-slate-500">{tx('ביום הזה תיפתח לך משימה לבדוק את השריון.')}</p>
                    <div className="mt-2 flex gap-2"><Btn variant="primary" disabled={reserve.isPending} onClick={() => reserve.mutate(client)}><Lock size={14} />{reserve.isPending ? tx('משריין…') : tx('שריון')}</Btn><Btn onClick={() => setConfirm(false)}>{tx('ביטול')}</Btn></div>
                  </div>
                ) : (
                  <Btn className="w-full justify-center" onClick={() => (client ? setConfirm(true) : needClient(() => setConfirm(true)))}><Lock size={14} />{client ? tx('שריון ל{0}', client.name) : tx('שריון ללקוח')}</Btn>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-line px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">{u.status === 'sold' ? tx('הדירה נמכרה') : tx('הדירה שמורה')}</span>
                  {holder && !reveal && holder.contact_id !== client?.id && <button type="button" onClick={() => setReveal(true)} className="text-xs text-brand hover:underline">{tx('למי?')}</button>}
                </div>
                {holder && (reveal || holder.contact_id === client?.id) && (
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <a href={contactHref(holder.contact_id)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold text-ink hover:text-brand">{holder.contact_name}<ExternalLink size={12} /></a>
                    {holder.status === 'open' && (isManager || holder.owner_id === user.id) && (
                      <span className="flex gap-3">
                        <button type="button" disabled={sold.isPending} onClick={() => { if (window.confirm(tx('לסמן את דירה {0} כנמכרה ל{1}?', u.unit_number, holder.contact_name ?? ''))) sold.mutate() }} className="text-xs text-[#4f8212] hover:underline">{tx('סימון כנמכרה')}</button>
                        <button type="button" disabled={release.isPending} onClick={() => { if (window.confirm(tx('לבטל את השריון על דירה {0}? הדירה תחזור למלאי.', u.unit_number))) release.mutate() }} className="text-xs text-[#e11d48] hover:underline">{tx('ביטול השריון')}</button>
                      </span>
                    )}
                  </div>
                )}
                {holder?.status === 'open' && holder.expected_close && (holder.expected_close.slice(0, 10) < new Date().toISOString().slice(0, 10)
                  ? <div className="mt-1 text-xs font-semibold text-[#be123c]">{tx('השריון פג ב-{0}: לחדש, לסגור או לשחרר', new Date(holder.expected_close).toLocaleDateString('he-IL'))}</div>
                  : (reveal || holder.contact_id === client?.id) && <div className="mt-1 text-xs text-slate-500">{tx('שמורה עד {0}', new Date(holder.expected_close).toLocaleDateString('he-IL'))}</div>)}
              </div>
            )}
            {(reserve.error ?? release.error ?? sold.error) != null && <ErrorNote error={reserve.error ?? release.error ?? sold.error} />}
            <div className="flex gap-2">
              <Btn className="flex-1 justify-center" onClick={() => setEditing(true)}><Pencil size={14} />{tx('עדכון מחיר ותשואה')}</Btn>
              {ov && <Btn onClick={() => setOv(null)} title={tx('חזרה למחירון')}><RotateCcw size={14} />{tx('למחירון')}</Btn>}
            </div>
          </div>
        </>
      )}
      {save.error != null && <div className="mt-3"><ErrorNote error={save.error} /></div>}

      {u.plan_url && !/\.pdf($|\?)/i.test(u.plan_url) && (
        <a href={u.plan_url} target="_blank" rel="noreferrer" className="mt-5 block">
          <div className="mb-1.5 text-xs text-slate-500">{tx('תוכנית הדירה')}</div>
          <img src={u.plan_url} alt={tx('תוכנית הדירה')} className="max-h-64 w-full rounded-lg border border-line object-contain" />
        </a>
      )}
    </div>
  )
}

/** סיום פגישה בלחיצה אחת: הערת סיכום בכרטיס (מה הוצג, מה נבחר ובאיזה מחיר), הפגישה של היום מסומנת כבוצעה,
 *  משימת המשך לנציג, וקישור אישי ללקוח עם הדירות שבחרו (נשלח בוואטסאפ) */
function WrapUp({ project, client, units, seen, picked, ov, calc, onBack, onDone }: {
  project: Project; client: ClientRef; units: Unit[]; seen: string[]; picked: string[]; ov: MeetingOverrides; calc: CalcModel | null; onBack: () => void; onDone: () => void
}) {
  const { user } = useApp()
  const qc = useQueryClient()
  const name = (id: string) => units.find((u) => u.id === id)?.unit_number ?? ''
  const plus = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); while (d.getDay() === 5 || d.getDay() === 6) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const [text, setText] = useState('')
  const [task, setTask] = useState(true)
  const [due, setDue] = useState(plus(2))
  const [link, setLink] = useState(picked.length > 0)
  const [sent, setSent] = useState<{ url: string; wa: string } | null>(null)
  const lines = [
    seen.length ? tx('הוצגו: {0}', seen.map(name).join(', ')) : '',
    picked.length ? tx('נבחרו: {0}', picked.map((id) => { const u = units.find((x) => x.id === id); const p = ov[id]?.list_price ?? u?.list_price; return `${name(id)}${p ? ` (€${Math.round(p).toLocaleString('en-US')}${ov[id]?.list_price != null ? `, ${tx('מחיר שסוכם')}` : ''})` : ''}` }).join(', ')) : '',
    calc ? tx('פרמטרי החישוב הותאמו ללקוח') : '',
    text.trim(),
  ].filter(Boolean)
  const save = useMutation({
    mutationFn: async () => {
      await api.createActivity({ kind: 'note', contact_id: client.id, owner_id: user.id, status: 'done', subject: tx('סיכום פגישה: {0}', project.name), body: lines.join('\n') })
      // הפגישה של היום עם הלקוח (אם נקבעה ביומן) מסומנת כבוצעה
      const today = new Date().toDateString()
      for (const m of await api.listActivities({ contactId: client.id })) if (m.kind === 'meeting' && m.status === 'open' && m.start_at && new Date(m.start_at).toDateString() === today) await api.updateActivity(m.id, { status: 'done' })
      if (task) { const at = new Date(`${due}T10:00:00`); await api.createActivity({ kind: 'task', contact_id: client.id, owner_id: user.id, status: 'open', subject: tx('פולואפ אחרי פגישה: {0}', project.name), body: null, start_at: at.toISOString(), end_at: new Date(at.getTime() + 30 * 6e4).toISOString() }) }
      if (!link) return null
      const l = await api.createShareLink({ project_id: project.id, contact_id: client.id, show_prices: true, unit_ids: picked, overrides: ov, calc })
      return { url: shareUrl(l.token), wa: await sendShareLink({ ...l, contact_name: client.name }, project.name) }
    },
    onSuccess: (r) => { for (const k of ['activities', 'contacts', 'summary', 'share_links']) void qc.invalidateQueries({ queryKey: [k] }); if (r) setSent(r); else onDone() },
  })
  return (
    <Modal title={tx('סיום הפגישה עם {0}', client.name)} onClose={sent ? onDone : onBack}
      footer={sent ? <Btn variant="primary" onClick={onDone}>{tx('סיום')}</Btn> : <><Btn onClick={onDone}>{tx('לצאת בלי לשמור')}</Btn><Btn onClick={onBack}>{tx('חזרה לפגישה')}</Btn><Btn variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? tx('שומר…') : tx('שמירה וסיום')}</Btn></>}>
      {sent ? (
        <div className="space-y-3 text-sm">
          <p className="text-ink">{tx('נשמר בכרטיס של {0}. נשאר רק לשלוח את הקישור:', client.name)}</p>
          <a href={sent.wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-2 font-semibold text-white hover:bg-[#1ebe5a]">{tx('שליחה בוואטסאפ')}</a>
          <div dir="ltr" className="truncate rounded-lg bg-sand px-3 py-2 text-xs text-slate-600">{sent.url}</div>
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="rounded-xl bg-[#f4f7f9] px-4 py-3">
            <div className="mb-1 text-xs text-slate-500">{tx('ייכתב בכרטיס הלקוח')}</div>
            {lines.filter((l) => l !== text.trim()).map((l) => <div key={l} className="text-ink">{l}</div>)}
          </div>
          <label className="block"><span className="label">{tx('מה עוד חשוב לזכור (לא חובה)')}</span><textarea className="field" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('למשל: צריכה לדבר עם בן הזוג, מעדיפה קומה גבוהה')} /></label>
          <label className="flex flex-wrap items-center gap-2"><input type="checkbox" checked={task} onChange={(e) => setTask(e.target.checked)} />{tx('משימת פולואפ ב-')}<input type="date" className="field !w-auto" disabled={!task} value={due} onChange={(e) => setDue(e.target.value)} /></label>
          <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={link} onChange={(e) => setLink(e.target.checked)} />
            <span>{tx('לשלוח ל{0} קישור אישי', client.name.split(' ')[0])}<br /><span className="text-xs text-slate-500">{picked.length === 1 ? tx('עם הדירה שנבחרה והמחיר שסוכם') : picked.length ? tx('עם {0} הדירות שנבחרו והמחירים שסוכמו', picked.length) : tx('עם דף הזמינות של הפרויקט')}</span></span></label>
          {save.error != null && <ErrorNote error={save.error} />}
        </div>
      )}
    </Modal>
  )
}

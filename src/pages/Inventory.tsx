import { tx } from '../lib/i18n'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, ImagePlus, Presentation, Settings2, Share2, Trash2, Upload, X } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import MeetingMode from '../components/MeetingMode'
import ShareLinks from '../components/ShareLinks'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { CalcModel, Opportunity, Unit, UnitRent } from '../lib/types'
import { contactHref } from '../lib/util'
import { Btn, Empty, ErrorNote, Field, Modal, Spinner } from '../components/ui'
import { eur } from '../components/charts'
import { cleanRent, normalizeCalc, quote, scenarioKeys } from '../lib/quote'
import CalcModelEditor, { useCalc } from '../components/CalcModelEditor'
import QuoteView from '../components/QuoteView'
import type { MeetingOverrides } from '../components/MeetingMode'
import type { ClientRef } from '../lib/dealActions'
import { isPdfFile, pdfToImage } from '../lib/pdfImage'
import FloorPlanView from '../components/FloorPlanView'

const st: Record<Unit['status'], [string, string, string]> = { available: [tx('פנויה'), '#8cc63f', '#eff8e2'], reserved: [tx('שמורה'), '#f5a623', '#fdf2d8'], sold: [tx('נמכרה'), '#94a3b8', '#eef1f5'] }
const blank = (project_id: string): Partial<Unit> => ({ project_id, building: '', floor: 1, unit_number: '', unit_type: '', sqm: null, net_sqm: null, balcony_sqm: null, rooms: null, list_price: null, status: 'available', sku: '', rent: { mode: 'short', short: {} } })
export const scenarioLabel = { low: tx('תרחיש שמרני'), mid: tx('תרחיש ריאלי'), high: tx('תרחיש אופטימי') }
const isPdf = (url?: string | null) => !!url && /\.pdf($|\?)/i.test(url)

/** מלאי דירות: פרויקט ← בניין ← קומה ← דירה, עם מפת זמינות, נתוני חישוב והצעות מחיר למשקיעים */
export default function Inventory() {
  const { lookups, isManager } = useApp()
  const qc = useQueryClient()
  const [pid, setPid] = useState(lookups.projects.find((p) => !p.is_workspace)?.id ?? lookups.projects[0]?.id ?? '')
  const [view, setView] = useState<'map' | 'plan' | 'table'>('map')
  const [edit, setEdit] = useState<Partial<Unit> | null>(null)
  const [calcOpen, setCalcOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  // מצב פגישה: נפתח מכאן או מכרטיס לקוח (עם הלקוח והפרויקט כבר בחורים)
  const loc = useLocation(), nav = useNavigate()
  const [meeting, setMeeting] = useState<{ projectId: string; client?: ClientRef | null } | null>(null)
  useEffect(() => {
    const m = (loc.state as { meeting?: { projectId: string; client?: ClientRef } } | null)?.meeting
    if (m) { setMeeting({ ...m, projectId: m.projectId || pid }); nav(loc.pathname, { replace: true, state: null }) }
  }, [loc.state]) // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState<string[]>([])
  const [picking, setPicking] = useState(false)
  const [quoteIds, setQuoteIds] = useState<string[] | null>(null)
  // מחירים ותשואות שהותאמו במצב פגישה (בלי לשנות את המלאי) עוברים להצעת המחיר
  const [quoteOv, setQuoteOv] = useState<MeetingOverrides>({})
  const [quoteCalc, setQuoteCalc] = useState<CalcModel | null>(null)
  const [quoteClient, setQuoteClient] = useState<ClientRef | null>(null)
  const q = useQuery({ queryKey: ['units', pid], queryFn: () => api.listRows<Unit>('units', { project_id: pid }), enabled: !!pid })
  const save = useMutation({
    mutationFn: () => {
      const n = (v: unknown) => (v === '' || v == null ? null : Number(v))
      const e = edit!
      return api.saveSetting('units', { ...e, floor: n(e.floor), sqm: n(e.sqm), net_sqm: n(e.net_sqm), balcony_sqm: n(e.balcony_sqm), rooms: n(e.rooms), list_price: n(e.list_price), building: e.building || null, unit_type: e.unit_type || null, sku: e.sku || null, plan_url: e.plan_url || null, rent: cleanRent(e.rent) })
    },
    onSuccess: () => { setEdit(null); void qc.invalidateQueries({ queryKey: ['units'] }) },
  })
  const projects = lookups.projects.filter((p) => !p.is_workspace)
  const units = q.data ?? []
  const buildings = [...new Set(units.map((u) => u.building ?? ''))].sort()
  const count = (s: Unit['status']) => units.filter((u) => u.status === s).length
  const project = lookups.projects.find((p) => p.id === pid)
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const open = (u: Unit) => (picking ? toggle(u.id) : setEdit({ ...u, rent: u.rent ?? { mode: 'short', short: {} } }))
  const calc = useCalc(project)
  // מי מחזיק כל דירה (הזדמנות פתוחה = שמורה, נסגרה = נמכרה), כדי לנעול את הסטטוס ולסמן שריון שפג
  const holdersQ = useQuery({ queryKey: ['opportunities', 'units', pid, units.length], queryFn: () => api.listOpportunities({ unitIds: units.map((u) => u.id) }), enabled: units.length > 0 })
  const holderOf = (id?: string) => (holdersQ.data ?? []).find((o) => o.unit_id === id && (o.status === 'open' || o.status === 'won'))
  const today = new Date().toISOString().slice(0, 10)
  const expired = (id: string) => { const h = holderOf(id); return !!h && h.status === 'open' && !!h.expected_close && h.expected_close.slice(0, 10) < today }
  const midYield = (u: Unit) => { const q = quote(u, calc); const r = q.scenarios.find((s) => s.key === 'mid') ?? q.scenarios[0]; return r ? r.netYield : q.long?.netYield ?? null }
  const del = useMutation({ mutationFn: (id: string) => api.deleteSetting('units', id), onSuccess: () => { setEdit(null); void qc.invalidateQueries({ queryKey: ['units'] }) } })

  if (!projects.length) return <div className="p-6"><div className="card"><Empty title={tx('אין פרויקטים עדיין')} hint={tx('מוסיפים פרויקט בהגדרות ← פרויקטים, ואז מזינים כאן את הדירות.')} /></div></div>

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title me-2">{tx('פרויקטים ומלאי')}</h1>
        <div className="ms-auto flex flex-wrap gap-2">
          <div className="seg"><button data-on={view === 'map'} onClick={() => setView('map')}>{tx('מפת זמינות')}</button><button data-on={view === 'plan'} onClick={() => setView('plan')}>{tx('תוכנית קומה')}</button><button data-on={view === 'table'} onClick={() => setView('table')}>{tx('רשימת יחידות')}</button></div>
          {project && <Btn variant="primary" onClick={() => setMeeting({ projectId: project.id })}><Presentation size={15} />{tx('מצב פגישה')}</Btn>}
          {project && <Btn onClick={() => setShareOpen(true)}><Share2 size={15} />{tx('שיתוף זמינות')}</Btn>}
          {isManager && <Btn onClick={() => setCalcOpen(true)}><Settings2 size={15} />{tx('נתוני חישוב')}</Btn>}
          <Btn variant={picking ? 'primary' : undefined} onClick={() => { setPicking(!picking); setPicked([]) }}><FileText size={15} />{picking ? tx('ביטול בחירה') : tx('הצעת מחיר')}</Btn>
          {isManager && !picking && <Btn variant="primary" onClick={() => setEdit(blank(pid))}>{tx('הוספת יחידה')}</Btn>}
        </div>
      </div>
      <div className="flex gap-2 overflow-x-auto">
        {projects.map((p) => <button key={p.id} onClick={() => { setPid(p.id); setPicked([]) }} className={`whitespace-nowrap rounded-xl border px-4 py-2 text-sm ${pid === p.id ? 'border-ink bg-rail font-medium text-white' : 'border-line bg-white text-slate-700'}`}>{p.name}{p.city && <span className={`ms-2 text-xs ${pid === p.id ? 'text-white/60' : 'text-slate-400'}`}>{p.city}</span>}</button>)}
      </div>
      {picking && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-brand/30 bg-brand-soft px-4 py-2.5 text-sm shadow-sm">
          <span className="text-ink">{picked.length ? tx('נבחרו {0} דירות להצעת המחיר', picked.length) : tx('בוחרים את הדירות להצעת המחיר בלחיצה עליהן')}</span>
          <Btn size="sm" variant="primary" className="ms-auto" disabled={!picked.length} onClick={() => setQuoteIds(picked)}>{tx('הפקת הצעת מחיר')}</Btn>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        {(Object.keys(st) as Unit['status'][]).map((k) => <span key={k} className="flex items-center gap-1.5 text-slate-700"><span className="h-3 w-3 rounded" style={{ background: st[k][1] }} />{st[k][0]} <b className="text-ink">{count(k)}</b></span>)}
        <span className="text-slate-500">{tx('סה"כ')} {units.length} {tx('יחידות · שווי מלאי פנוי')} {eur(units.filter((u) => u.status === 'available').reduce((s, u) => s + (u.list_price ?? 0), 0)) || '€0'}</span>
      </div>
      {q.error != null && <ErrorNote error={q.error} />}
      {view === 'plan' && project && !q.isLoading ? <FloorPlanView project={project} units={units} picked={picked} onUnit={open} onMeeting={() => setMeeting({ projectId: project.id })} />
        : q.isLoading ? <Spinner /> : units.length === 0 ? <div className="card"><Empty title={tx('אין יחידות ב-{0}', project?.name ?? tx('פרויקט'))} action={isManager ? <Btn size="sm" onClick={() => setEdit(blank(pid))}>{tx('הוספת יחידה')}</Btn> : undefined} /></div>
        : view === 'map' ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {buildings.map((b) => {
              const inB = units.filter((u) => (u.building ?? '') === b)
              const floors = [...new Set(inB.map((u) => u.floor ?? 0))].sort((x, y) => y - x)
              return (
                <section key={b} className="card p-4">
                  <h2 className="mb-3 text-[1.05rem] font-normal text-ink">{b ? tx('בניין {0}', b) : tx('ללא בניין')}</h2>
                  <div className="space-y-1.5">
                    {floors.map((fl) => (
                      <div key={fl} className="flex items-stretch gap-1.5">
                        <div className="flex w-14 shrink-0 items-center text-xs text-slate-500">{tx('קומה')} {fl}</div>
                        {inB.filter((u) => (u.floor ?? 0) === fl).sort((x, y) => x.unit_number.localeCompare(y.unit_number)).map((u) => {
                          const on = picked.includes(u.id), y = midYield(u)
                          return (
                            <button key={u.id} onClick={() => open(u)} title={`${st[u.status][0]} · ${eur(u.list_price)}`}
                              className={`relative min-w-0 flex-1 rounded-lg border px-2 py-2 text-start transition-transform hover:-translate-y-0.5 ${on ? 'ring-2 ring-brand ring-offset-1' : ''}`} style={{ background: st[u.status][2], borderColor: st[u.status][1] + '55' }}>
                              <div className="flex items-center justify-between gap-1"><span className="text-[1.05rem] font-normal text-ink">{u.unit_number}</span>{picking ? <input type="checkbox" readOnly checked={on} className="pointer-events-none" /> : <span className="h-2 w-2 rounded-full" style={{ background: st[u.status][1] }} />}</div>
                              <div className="truncate text-[11px] text-slate-600">{u.unit_type}{u.sqm ? tx(' · {0} מ"ר', u.sqm) : ''}</div>
                              {expired(u.id) && <div className="mt-0.5 rounded bg-[#fde8ec] px-1 text-[10px] font-semibold text-[#be123c]">{tx('השריון פג')}</div>}
                              <div className="flex items-center justify-between gap-1 text-[11px]"><span className="font-medium text-slate-700">{eur(u.list_price)}</span>{y != null && <span className="text-[#4f8212]">{y}%</span>}</div>
                            </button>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          <div className="card overflow-x-auto">
            <table className="tbl"><thead><tr>{picking && <th />}{[tx('מספר דירה'), tx('בניין'), tx('קומה'), tx('סוג'), tx('ברוטו'), tx('נטו'), tx('מרפסת'), tx('מחיר'), tx('תשואה נטו (ריאלי)'), tx('תוכנית'), tx('סטטוס')].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{units.map((u) => { const y = midYield(u); return (
                <tr key={u.id} className={`cursor-pointer ${picked.includes(u.id) ? 'bg-brand-soft' : ''}`} onClick={() => open(u)}>
                  {picking && <td><input type="checkbox" readOnly checked={picked.includes(u.id)} /></td>}
                  <td className="font-medium !text-ink">{u.unit_number}</td><td>{u.building}</td><td>{u.floor}</td><td>{u.unit_type}</td><td>{u.sqm}</td><td>{u.net_sqm}</td><td>{u.balcony_sqm}</td><td>{eur(u.list_price)}</td>
                  <td className="text-[#4f8212]">{y != null ? `${y}%` : ''}</td><td>{u.plan_url ? <FileText size={15} className="text-brand" /> : ''}</td>
                  <td><span className="rounded-full px-2 py-0.5 text-xs font-medium" style={{ background: st[u.status][2], color: st[u.status][1] }}>{st[u.status][0]}</span></td>
                </tr>) })}</tbody></table>
          </div>
        )}
      {edit && <UnitEditor edit={edit} setEdit={setEdit} holder={holderOf(edit.id)} onSave={() => save.mutate()} saving={save.isPending || del.isPending} error={save.error ?? del.error} calc={calc}
        onDelete={edit.id ? () => { if (window.confirm(tx('למחוק את יחידה {0} מהמלאי?', edit.unit_number ?? ''))) del.mutate(edit.id!) } : undefined} />}
      {meeting && <MeetingMode initialProjectId={meeting.projectId} initialClient={meeting.client ?? null} onClose={() => setMeeting(null)} />}
      {shareOpen && project && <ShareLinks project={project} onClose={() => setShareOpen(false)} />}
      {calcOpen && project && <CalcEditor projectId={project.id} projectName={project.name} calc={project.calc ?? null} onClose={() => setCalcOpen(false)} />}
      {quoteIds && project && <QuoteView project={project} units={units.filter((u) => quoteIds.includes(u.id)).map((u) => ({ ...u, ...quoteOv[u.id] }))} overrides={quoteOv} customCalc={quoteCalc} calc={quoteCalc ?? calc} client={quoteClient} onClose={() => { setQuoteIds(null); setQuoteOv({}); setQuoteCalc(null); setQuoteClient(null) }} />}
    </div>
  )
}

/** רק מה שמולא נשמר בצפי השכירות */

/** עריכת דירה: פרטים, שטחים, מחיר, תוכנית הדירה וצפי שכירות, עם תצוגה מקדימה של התשואה */
function UnitEditor({ edit, setEdit, holder, onSave, onDelete, saving, error, calc }: { edit: Partial<Unit>; holder?: Opportunity; setEdit: (u: Partial<Unit> | null) => void; onSave: () => void; onDelete?: () => void; saving: boolean; error: unknown; calc: CalcModel }) {
  const { isManager, account } = useApp()
  const [uploading, setUploading] = useState(false)
  const [upErr, setUpErr] = useState<unknown>(null)
  const rent = edit.rent ?? { mode: 'short', short: {} }
  const setRent = (r: UnitRent) => setEdit({ ...edit, rent: r })
  const setSc = (k: (typeof scenarioKeys)[number], f: 'night' | 'occ', v: string) => setRent({ ...rent, short: { ...rent.short, [k]: { ...rent.short?.[k], [f]: v === '' ? null : Number(v) } } })
  const preview = quote({ list_price: Number(edit.list_price) || 0, sqm: Number(edit.sqm) || 0, rent: cleanRent(rent) }, calc)
  const upload = async (f?: File) => {
    if (!f) return
    setUploading(true); setUpErr(null)
    try { setEdit({ ...edit, plan_url: await api.uploadUnitPlan(account.id, isPdfFile(f) ? await pdfToImage(f) : f) }) } catch (e) { setUpErr(e) } finally { setUploading(false) }
  }
  const num = (k: keyof Unit, label: string, suffix?: string) => (
    <Field label={label}><div className="relative"><input className="field" type="number" inputMode="decimal" value={String(edit[k] ?? '')} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} />{suffix && <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>}</div></Field>
  )
  const sec = 'col-span-2 mt-1 border-t border-line pt-3 text-[13px] font-bold text-ink sm:col-span-4'
  return (
    <Modal wide title={edit.id ? tx('יחידה {0}', edit.unit_number) : tx('יחידה חדשה')} onClose={() => setEdit(null)}
      footer={<>{isManager && onDelete && <Btn variant="danger" className="me-auto" disabled={saving} onClick={onDelete}><Trash2 size={14} />{tx('מחיקת יחידה')}</Btn>}<Btn onClick={() => setEdit(null)}>{tx('סגירה')}</Btn>{isManager && <Btn variant="primary" disabled={!String(edit.unit_number ?? '').trim() || saving || uploading} onClick={onSave}>{tx('שמירה')}</Btn>}</>}>
      <fieldset disabled={!isManager} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([['unit_number', tx('מספר דירה')], ['building', tx('בניין')], ['unit_type', tx('סוג')], ['sku', tx('מק"ט')]] as [keyof Unit, string][]).map(([k, l]) => (
          <Field key={k} label={l}><input className="field" value={String(edit[k] ?? '')} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>
        ))}
        {num('floor', tx('קומה'))}{num('rooms', tx('חדרים'))}
        <Field label={tx('סטטוס')}>
          {/* כשיש לקוח שמחזיק בדירה, הסטטוס נקבע לפי ההזדמנות שלו ולא נערך כאן */}
          <select className="field" disabled={!!holder} title={holder ? tx('נקבע לפי ההזדמנות של {0}', holder.contact_name ?? '') : undefined} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Unit['status'] })}>{(Object.keys(st) as Unit['status'][]).map((k) => <option key={k} value={k}>{st[k][0]}</option>)}</select>
          {holder && <a href={contactHref(holder.contact_id)} target="_blank" rel="noreferrer" className="mt-1 block truncate text-[11px] text-brand hover:underline">{holder.status === 'won' ? tx('נמכרה ל{0}', holder.contact_name ?? '') : tx('שמורה ל{0}{1}', holder.contact_name ?? '', holder.expected_close ? ` ${tx('עד {0}', new Date(holder.expected_close).toLocaleDateString('he-IL'))}` : '')}</a>}
        </Field>
        {num('list_price', calc.price_includes_costs ? tx('מחיר סופי (כולל הוצאות)') : tx('מחיר הנכס (נטו)'), '€')}

        <div className={sec}>{tx('שטחים')}</div>
        {num('sqm', tx('ברוטו'), 'מ"ר')}{num('net_sqm', tx('נטו'), 'מ"ר')}{num('balcony_sqm', tx('מרפסת'), 'מ"ר')}
        <div />

        <div className={sec}>{tx('תוכנית הדירה')}</div>
        <div className="col-span-2 flex flex-wrap items-start gap-3 sm:col-span-4">
          {edit.plan_url
            ? <div className="relative">
                {isPdf(edit.plan_url)
                  ? <a href={edit.plan_url} target="_blank" rel="noreferrer" className="flex h-32 w-40 flex-col items-center justify-center gap-1 rounded-lg border border-line bg-slate-50 text-xs text-brand"><FileText size={28} />{tx('פתיחת ה-PDF')}</a>
                  : <a href={edit.plan_url} target="_blank" rel="noreferrer"><img src={edit.plan_url} alt={tx('תוכנית הדירה')} className="h-32 w-40 rounded-lg border border-line bg-white object-contain" /></a>}
                {isManager && <button type="button" onClick={() => setEdit({ ...edit, plan_url: null })} className="absolute -end-2 -top-2 rounded-full bg-white p-0.5 shadow ring-1 ring-line" aria-label={tx('הסרת התוכנית')}><X size={14} /></button>}
              </div>
            : <div className="flex h-32 w-40 items-center justify-center rounded-lg border border-dashed border-line text-slate-300"><ImagePlus size={30} /></div>}
          {isManager && (
            <div className="space-y-2 text-sm">
              <label className={`inline-flex cursor-pointer items-center gap-2 rounded-md border border-line bg-white px-3 py-1.5 hover:border-brand ${uploading ? 'opacity-50' : ''}`}>
                <Upload size={15} />{uploading ? tx('מעלה…') : edit.plan_url ? tx('החלפת התוכנית') : tx('העלאת תוכנית (תמונה או PDF)')}
                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" disabled={uploading} onChange={(e) => void upload(e.target.files?.[0])} />
              </label>
              <p className="max-w-xs text-xs text-slate-400">{tx('תמונה או PDF. PDF מומר לתמונה (העמוד הראשון), והתוכנית מופיעה בעמוד האחרון של הצעת המחיר.')}</p>
              {upErr != null && <ErrorNote error={upErr} />}
            </div>
          )}
        </div>

        <div className={sec}>
          <span>{tx('צפי שכירות')}</span>
          <span className="seg ms-3 inline-flex align-middle text-xs font-normal"><button type="button" data-on={rent.mode !== 'long'} onClick={() => setRent({ ...rent, mode: 'short' })}>{tx('טווח קצר')}</button><button type="button" data-on={rent.mode === 'long'} onClick={() => setRent({ ...rent, mode: 'long' })}>{tx('טווח ארוך')}</button></span>
        </div>
        {rent.mode !== 'long' ? (
          <div className="col-span-2 grid gap-2 sm:col-span-4 sm:grid-cols-3">
            {scenarioKeys.map((k) => {
              const r = preview.scenarios.find((s) => s.key === k)
              return (
                <div key={k} className={`rounded-lg border p-3 ${k === 'low' ? 'border-[#e9a37a] bg-[#fff8f2]' : k === 'mid' ? 'border-[#8fb4f0] bg-[#f3f7ff]' : 'border-[#8fcf9d] bg-[#f2fbf4]'}`}>
                  <div className="mb-2 text-[13px] font-semibold text-ink">{scenarioLabel[k]}</div>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={tx('מחיר ללילה')}><input className="field" type="number" inputMode="decimal" value={rent.short?.[k]?.night ?? ''} onChange={(e) => setSc(k, 'night', e.target.value)} /></Field>
                    <Field label={tx('תפוסה %')}><input className="field" type="number" inputMode="decimal" value={rent.short?.[k]?.occ ?? ''} onChange={(e) => setSc(k, 'occ', e.target.value)} /></Field>
                  </div>
                  <div className="mt-2 text-xs text-slate-600">{r ? tx('נטו לשנה {0} · תשואה נטו {1}%', eur(r.net), r.netYield) : tx('ממלאים מחיר ותפוסה')}</div>
                </div>
              )
            })}
          </div>
        ) : (
          <>
            <Field label={tx('שכר דירה חודשי')}><input className="field" type="number" inputMode="decimal" value={rent.long?.monthly ?? ''} onChange={(e) => setRent({ ...rent, long: { monthly: e.target.value === '' ? null : Number(e.target.value) } })} /></Field>
            <div className="col-span-1 self-end pb-2 text-xs text-slate-600 sm:col-span-3">{preview.long ? tx('נטו לשנה {0} · תשואה נטו {1}%', eur(preview.long.net), preview.long.netYield) : ''}</div>
          </>
        )}
        {error != null && <div className="col-span-2 sm:col-span-4"><ErrorNote error={error} /></div>}
      </fieldset>
    </Modal>
  )
}

/** נתוני החישוב של הפרויקט: לפי הפרמטרים של החברה (ברירת המחדל), או פרמטרים מיוחדים לפרויקט הזה */
function CalcEditor({ projectId, projectName, calc, onClose }: { projectId: string; projectName: string; calc: CalcModel | null; onClose: () => void }) {
  const qc = useQueryClient()
  const company = useCalc(null)
  const [own, setOwn] = useState(!!normalizeCalc(calc))
  const [v, setV] = useState<CalcModel>(useCalc({ calc }))
  const save = useMutation({ mutationFn: () => api.saveSetting('projects', { id: projectId, calc: own ? v : {} }), onSuccess: () => { void qc.invalidateQueries(); onClose() } })
  return (
    <Modal wide title={tx('נתוני חישוב · {0}', projectName)} onClose={onClose}
      footer={<><Btn onClick={onClose}>{tx('ביטול')}</Btn><Btn variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>{tx('שמירה')}</Btn></>}>
      <div className="mb-4 space-y-2 text-sm">
        <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={!own} onChange={() => setOwn(false)} />
          <span><b className="font-medium text-ink">{tx('לפי הפרמטרים של החברה')}</b><br /><span className="text-xs text-slate-500">{tx('מה שמוגדר בהגדרות ← חברה ← פרמטרים לחישוב. שינוי שם משנה את כל הפרויקטים שמשתמשים בהם.')}</span></span></label>
        <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={own} onChange={() => { if (!own && !calc) setV(company); setOwn(true) }} />
          <span><b className="font-medium text-ink">{tx('פרמטרים מיוחדים לפרויקט הזה')}</b><br /><span className="text-xs text-slate-500">{tx('למשל מס רכישה אחר או ניהול אחר בפרויקט הזה בלבד.')}</span></span></label>
      </div>
      <CalcModelEditor value={own ? v : company} onChange={setV} disabled={!own} />
      {save.error != null && <div className="mt-3"><ErrorNote error={save.error} /></div>}
    </Modal>
  )
}

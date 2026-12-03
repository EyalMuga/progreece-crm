import { tx } from '../lib/i18n'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, Lock, MessageCircle, Phone, X } from 'lucide-react'
import { api } from '../lib/api'
import type { FloorArea, FloorPlan, Unit } from '../lib/types'
import { quote, resolveCalc } from '../lib/quote'
import { eur } from '../components/charts'
import { centroid, statusColor, unitLine } from '../components/planShared'

const byNumber = (a: Unit, b: Unit) => a.unit_number.localeCompare(b.unit_number, undefined, { numeric: true })
const compact = (n: number) => (n >= 1e6 ? `€${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : `€${Math.round(n / 1000)}K`)
const waNumber = (p?: string | null) => { const d = (p ?? '').replace(/\D/g, ''); return d.startsWith('0') ? `972${d.slice(1)}` : d }
const floorName = (f: number) => (f === 0 ? tx('קומת קרקע') : tx('קומה {0}', f))
const scName = { low: tx('שמרני'), mid: tx('ריאלי'), high: tx('אופטימי') }
const scColor = { low: '#c2410c', mid: '#1d4ed8', high: '#15803d' }

/** דף זמינות למשקיעים, בלי כניסה למערכת: שרטוט הקומות עם הדירות בצבע הסטטוס, ולחיצה על דירה מציגה את הפרטים.
 *  נבנה קודם לטלפון, כי הקישור נשלח בוואטסאפ. כפתור הוואטסאפ פונה לאיש המכירות ששלח את הקישור. */
export default function SharePage({ token }: { token: string }) {
  const q = useQuery({ queryKey: ['share', token], queryFn: () => api.shareView(token), retry: 0, staleTime: Infinity })
  const d = q.data
  const [building, setBuilding] = useState<string | null>(null)
  const [floor, setFloor] = useState<number | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [onlyFree, setOnlyFree] = useState(false)
  useEffect(() => { if (d) document.title = `${d.project.name} · ${tx('זמינות דירות')}` }, [d])
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && setSel(null); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h) }, [])
  const calc = useMemo(() => resolveCalc(d?.calc), [d?.calc])

  if (q.isLoading) return <div className="flex min-h-dvh items-center justify-center text-slate-400">{tx('טוען…')}</div>
  if (!d) return (
    <div dir="rtl" className="flex min-h-dvh items-center justify-center p-6 text-center">
      <div><div className="text-lg font-semibold text-ink">{tx('הקישור לא זמין')}</div><p className="mt-1 text-sm text-slate-500">{tx('ייתכן שהקישור בוטל. אפשר לבקש קישור חדש מאיש המכירות.')}</p></div>
    </div>
  )

  const buildings = [...new Set([...d.plans.map((p) => p.building ?? ''), ...d.units.map((u) => u.building ?? '')])].sort()
  const b = building ?? buildings[0] ?? ''
  const inB = d.units.filter((u) => (u.building ?? '') === b)
  const byFloor = new Map<number, FloorPlan>()
  for (const p of d.plans.filter((x) => (x.building ?? '') === b)) for (const f of p.floors) if (!byFloor.has(f)) byFloor.set(f, p)
  const floors = [...new Set([...byFloor.keys(), ...inB.map((u) => u.floor ?? 0)])].sort((x, y) => y - x)
  const cur = floor != null && floors.includes(floor) ? floor : floors[floors.length - 1] ?? null
  const plan = cur != null ? byFloor.get(cur) : undefined
  const here = inB.filter((u) => (u.floor ?? 0) === cur).sort(byNumber)
  const byId = new Map(d.units.map((u) => [u.id, u]))
  const areas = plan ? (plan.areas.map((a) => ({ a, u: byId.get(a.units[String(cur)] ?? '') })).filter((x) => x.u) as { a: FloorArea; u: Unit }[]) : []
  const unit = sel ? byId.get(sel) : undefined
  const free = d.units.filter((u) => u.status === 'available').length
  const picked = (d.picked ?? []).map((id) => byId.get(id)).filter((u): u is Unit => !!u)
  const mine = new Set(d.mine ?? [])
  const label = (u: Unit) => (mine.has(u.id) ? (u.status === 'sold' ? tx('שלך') : tx('שמורה עבורך')) : statusColor[u.status][1])
  const count = (s: Unit['status']) => d.units.filter((u) => u.status === s).length
  const wa = waNumber(d.agent?.phone)
  const waLink = (text: string) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`

  return (
    <div dir="rtl" className="min-h-dvh bg-[#eceff1] pb-24 lg:pb-8">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="text-xs text-slate-500">{d.company.logo_url ? <img src={d.company.logo_url} alt={d.company.name} className="mb-1 h-7 object-contain" /> : d.company.name}</div>
            <h1 className="text-[1.6rem] font-bold leading-tight text-ink">{d.project.name}</h1>
            {d.project.city && <div className="text-sm text-slate-500">{d.project.city}</div>}
          </div>
          <div className="w-full sm:w-64">
            <div className="text-sm text-ink"><b>{tx('{0} דירות פנויות', free)}</b> <span className="text-slate-500">{tx('מתוך {0}', d.units.length)}</span></div>
            <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-slate-100">
              {(['available', 'reserved', 'sold'] as const).map((k) => <span key={k} style={{ width: `${d.units.length ? (count(k) / d.units.length) * 100 : 0}%`, background: statusColor[k][0] }} />)}
            </div>
            <div className="mt-1.5 flex gap-3 text-xs text-slate-600">{(['available', 'reserved', 'sold'] as const).map((k) => <span key={k} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: statusColor[k][0] }} />{statusColor[k][1]}</span>)}</div>
          </div>
          {wa && <a href={waLink(tx('היי, ראיתי את דף הזמינות של {0} ואשמח לפרטים', d.project.name))} target="_blank" rel="noreferrer" className="hidden items-center gap-2 rounded-full bg-[#25d366] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1ebe5a] lg:flex"><MessageCircle size={16} />{tx('דברו איתנו בוואטסאפ')}</a>}
        </div>
      </header>

      {(d.client?.first_name || picked.length > 0) && (
        <section className="mx-auto max-w-7xl px-3 pt-4 sm:px-5">
          {d.client?.first_name && <div className="text-lg font-semibold text-ink">{picked.length ? tx('{0}, אלה הדירות שבחרנו עבורך', d.client.first_name) : tx('שלום {0}', d.client.first_name)}</div>}
          {picked.length > 0 && (
            <div className="mt-2 flex gap-3 overflow-x-auto pb-1">
              {picked.map((u) => { const r = quote(u, calc), y = (r.scenarios.find((x) => x.key === 'mid') ?? r.scenarios[0])?.netYield ?? r.long?.netYield
                return (
                  <button key={u.id} type="button" onClick={() => { setBuilding(u.building ?? ''); setFloor(u.floor ?? 0); setSel(u.id) }}
                    className={`min-w-[190px] shrink-0 rounded-2xl border-2 bg-white p-4 text-start shadow-sm transition hover:-translate-y-0.5 ${sel === u.id ? 'border-ink' : 'border-transparent'}`}>
                    <div className="flex items-center justify-between gap-2"><b className="text-lg text-ink">{tx('דירה {0}', u.unit_number)}</b><span className="h-2.5 w-2.5 rounded-full" style={{ background: statusColor[u.status][0] }} /></div>
                    <div className="text-xs text-slate-500">{[u.floor != null ? floorName(u.floor) : '', unitLine(u)].filter(Boolean).join(', ')}</div>
                    {u.status === 'available' ? <div className="mt-2 flex items-baseline justify-between gap-2">{u.list_price ? <span className="num font-bold text-ink">{eur(u.list_price)}</span> : <span />}{y != null && <span className="num text-sm font-semibold text-[#1d4ed8]">{tx('{0}% נטו', y)}</span>}</div>
                      : <div className={`mt-2 text-sm ${mine.has(u.id) ? 'font-semibold text-brand' : 'text-slate-400'}`}>{label(u)}</div>}
                  </button>
                ) })}
            </div>
          )}
        </section>
      )}

      <main className="mx-auto flex max-w-7xl flex-col gap-3 p-3 sm:p-5 lg:flex-row lg:items-start lg:gap-4">
        <div className="flex shrink-0 flex-col gap-2 lg:sticky lg:top-4 lg:w-52">
          {buildings.length > 1 && <div className="seg self-start">{buildings.map((x) => <button key={x} data-on={b === x} onClick={() => { setBuilding(x); setFloor(null); setSel(null) }}>{x ? tx('בניין {0}', x) : tx('ללא בניין')}</button>)}</div>}
          <nav aria-label={tx('קומות')} className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:gap-1.5 lg:pb-0">
            {floors.map((f) => {
              const us = inB.filter((u) => (u.floor ?? 0) === f).sort(byNumber), on = f === cur, n = us.filter((u) => u.status === 'available').length
              return (
                <button key={f} type="button" onClick={() => { setFloor(f); setSel(null) }} aria-current={on} ref={on ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) : undefined}
                  className={`min-w-[140px] shrink-0 rounded-xl border px-3.5 py-2.5 text-start transition ${on ? 'border-rail bg-rail text-white' : 'border-transparent bg-white text-ink hover:border-slate-300'}`}>
                  <div className="flex items-baseline justify-between gap-3"><span className="text-[15px] font-bold">{floorName(f)}</span><span className={`text-xs ${on ? 'text-white/75' : n ? 'text-[#4f8212]' : 'text-slate-400'}`}>{n ? tx('{0} פנויות', n) : tx('אין פנויות')}</span></div>
                  <div className="mt-2 flex flex-wrap gap-1" aria-hidden>{us.map((u) => <span key={u.id} className="h-2.5 w-5 rounded-[3px]" style={{ background: statusColor[u.status][0] }} />)}</div>
                </button>
              )
            })}
          </nav>
          <label className="flex items-center gap-2 px-1 text-sm text-slate-600"><input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} />{tx('רק דירות פנויות')}</label>
        </div>

        <section className="min-w-0 flex-1 rounded-2xl bg-white p-3 ring-1 ring-black/5 sm:p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-xl font-bold text-ink">{cur != null ? floorName(cur) : ''}</h2>
            <span className="text-sm text-slate-500">{tx('{0} מתוך {1} פנויות', here.filter((u) => u.status === 'available').length, here.length)}</span>
          </div>
          {plan ? (
            <div className="flex justify-center rounded-xl p-2 sm:p-4" style={{ backgroundImage: 'radial-gradient(#dde3e7 1px, transparent 1px)', backgroundSize: '18px 18px' }}>
              <div key={`${plan.id}-${cur}`} className="plan-in relative w-fit max-w-full select-none">
                <img src={plan.image_url} alt={plan.name} draggable={false} className="block max-h-[70vh] max-w-full rounded-lg bg-white shadow-[0_10px_30px_-16px_rgb(15_23_42/0.35)] ring-1 ring-black/5" />
                {areas.map(({ a, u }) => {
                  const [cx, cy] = centroid(a.points), ok = u.status === 'available', on = sel === u.id
                  return (
                    <button key={a.id} type="button" onClick={() => setSel(u.id)} aria-label={tx('דירה {0}', u.unit_number)} aria-pressed={on}
                      className={`group absolute -translate-x-1/2 -translate-y-1/2 transition-opacity ${onlyFree && !ok ? 'opacity-30' : ''}`} style={{ left: `${cx * 100}%`, top: `${cy * 100}%` }}>
                      <span className={`flex h-11 min-w-11 items-center justify-center rounded-full border-[3px] border-white px-1.5 text-[14px] font-bold text-white shadow-[0_3px_10px_rgb(15_23_42/0.35)] transition-transform group-hover:scale-110 ${on ? 'scale-110 ring-4 ring-ink/80' : ''}`} style={{ background: statusColor[u.status][0] }}>{u.unit_number}</span>
                      {ok && u.list_price ? <span className="num absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-ink shadow-sm ring-1 ring-black/5">{compact(u.list_price)}</span>
                        : !ok ? <span className={`absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] shadow-sm ring-1 ${mine.has(u.id) ? 'bg-brand font-semibold text-white ring-brand' : 'bg-white text-slate-500 ring-black/5'}`}>{label(u)}</span> : null}
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}
          <ul className={`grid gap-2 ${plan ? 'mt-4' : ''} sm:grid-cols-2`}>
            {here.map((u) => (
              <li key={u.id}>
                <button type="button" onClick={() => setSel(u.id)} className={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-start transition hover:border-slate-400 ${sel === u.id ? 'border-ink' : 'border-line'} ${onlyFree && u.status !== 'available' ? 'opacity-40' : ''}`}>
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: statusColor[u.status][0] }} />
                  <span className="min-w-0 flex-1"><b className="text-ink">{tx('דירה {0}', u.unit_number)}</b>
                    <span className="block truncate text-xs text-slate-500">{unitLine(u)}</span></span>
                  {u.status === 'available' ? (u.list_price ? <span className="num font-semibold text-ink">{eur(u.list_price)}</span> : null) : <span className={`text-xs ${mine.has(u.id) ? 'font-semibold text-brand' : 'text-slate-400'}`}>{label(u)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>

        {unit && (
          <>
            <div className="fixed inset-0 z-30 bg-ink/30 lg:hidden" onClick={() => setSel(null)} />
            <aside className="anim-pop fixed inset-x-0 bottom-0 z-40 max-h-[82dvh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-pop lg:sticky lg:top-4 lg:z-auto lg:max-h-[calc(100dvh-2rem)] lg:w-[360px] lg:shrink-0 lg:rounded-2xl lg:shadow-none lg:ring-1 lg:ring-black/5">
              <UnitDetails key={unit.id} u={unit} calc={calc} showPrices={d.show_prices} onClose={() => setSel(null)} token={d.client ? token : null} agent={d.agent?.name ?? null} mine={mine.has(unit.id)}
                cta={wa ? waLink(unit.status === 'available' ? tx('היי, אני מתעניין/ת בדירה {0} ב{1}', unit.unit_number, d.project.name) : tx('היי, ראיתי את {0} ואשמח לשמוע על דירות פנויות דומות לדירה {1}', d.project.name, unit.unit_number)) : null} />
            </aside>
          </>
        )}
      </main>

      {d.agent && wa && (
        <footer className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-line bg-white px-4 py-3 lg:hidden">
          <div className="min-w-0 flex-1 text-sm"><div className="text-xs text-slate-500">{tx('איש הקשר שלך')}</div><b className="text-ink">{d.agent.name}</b></div>
          <a href={`tel:+${wa}`} className="rounded-full border border-line p-2.5 text-slate-600" aria-label={tx('שיחה')}><Phone size={18} /></a>
          <a href={waLink(tx('היי, ראיתי את דף הזמינות של {0} ואשמח לפרטים', d.project.name))} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-full bg-[#25d366] px-4 py-2.5 text-sm font-semibold text-white"><MessageCircle size={16} />{tx('וואטסאפ')}</a>
        </footer>
      )}
    </div>
  )
}

function UnitDetails({ u, calc, showPrices, cta, onClose, token, agent, mine }: { u: Unit; calc: ReturnType<typeof resolveCalc>; showPrices: boolean; cta: string | null; onClose: () => void; token: string | null; agent: string | null; mine: boolean }) {
  // בקישור אישי: "אני רוצה לשריין" פותח משימה דחופה לנציג, בלי לחכות לוואטסאפ
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState(false)
  const req = useMutation({ mutationFn: () => api.shareRequest(token!, u.id, note) })
  const q = quote(u, calc)
  const ok = u.status === 'available'
  const facts: [string, string | null][] = [[tx('חדרים'), u.rooms != null ? String(u.rooms) : null], [tx('ברוטו'), u.sqm ? tx('{0} מ"ר', u.sqm) : null], [tx('נטו'), u.net_sqm ? tx('{0} מ"ר', u.net_sqm) : null], [tx('מרפסת'), u.balcony_sqm ? tx('{0} מ"ר', u.balcony_sqm) : null]]
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[1.6rem] font-bold leading-none text-ink">{tx('דירה {0}', u.unit_number)}</div>
          <div className="mt-1.5 text-sm text-slate-500">{[u.floor != null ? floorName(u.floor) : '', u.unit_type].filter(Boolean).join(', ')}</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full px-3 py-1 text-sm font-semibold text-white" style={{ background: mine ? 'var(--color-brand)' : statusColor[u.status][0] }}>{mine ? (u.status === 'sold' ? tx('שלך') : tx('שמורה עבורך')) : statusColor[u.status][1]}</span>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-slate-500 hover:bg-sand" aria-label={tx('סגירה')}><X size={18} /></button>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-4 divide-x divide-line rounded-xl border border-line">
        {facts.map(([k, v]) => <div key={k} className="px-1 py-2.5 text-center"><dt className="text-[11px] text-slate-500">{k}</dt><dd className="mt-0.5 text-[15px] font-semibold text-ink">{v ?? '—'}</dd></div>)}
      </dl>
      {(ok || mine) && showPrices && u.list_price ? (
        <div className="mt-4">
          <div className="text-xs text-slate-500">{tx('מחיר')}</div>
          <div className="num text-[2rem] font-bold leading-tight text-ink">{eur(u.list_price)}</div>
          {calc.price_includes_costs && <div className="text-xs text-slate-500">{tx('כולל עלויות רכישה וריהוט')}</div>}
        </div>
      ) : null}
      {(ok || mine) && showPrices && q.scenarios.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-xs text-slate-500">{tx('תשואה נטו צפויה בהשכרה קצרה')}</div>
          <div className="grid grid-cols-3 gap-2">
            {q.scenarios.map((s) => (
              <div key={s.key} className={`rounded-xl border px-1 py-2.5 text-center ${s.key === 'mid' ? 'border-[#bfd3fb] bg-[#f3f7ff]' : 'border-line'}`}>
                <div className="text-[11px] font-medium" style={{ color: scColor[s.key] }}>{scName[s.key]}</div>
                <div className="num text-[1.25rem] font-bold" style={{ color: scColor[s.key] }}>{s.netYield}%</div>
                <div className="num text-[11px] text-slate-500">{tx('{0} בשנה', eur(Math.round(s.net)))}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {(ok || mine) && showPrices && !q.scenarios.length && q.long && (
        <div className="mt-4 rounded-xl border border-line px-4 py-3"><div className="text-xs text-slate-500">{tx('השכרה ארוכה')}</div><div className="num text-[1.25rem] font-bold text-[#1d4ed8]">{tx('{0}% נטו', q.long.netYield)}</div></div>
      )}
      {(ok || mine) && showPrices && u.list_price ? (
        <details className="mt-4 rounded-xl border border-line px-4 py-2.5 text-sm">
          <summary className="cursor-pointer font-medium text-ink">{tx('פירוט מלא: עלויות והכנסות')}</summary>
          <table className="mt-3 w-full">
            <tbody>
              {q.lines.map((l) => <tr key={l.id} className="border-b border-line/60 last:border-0"><td className="py-1.5 text-slate-600">{l.label}{l.kind === 'pct' && l.id !== 'net' ? ` (${l.value}%)` : ''}</td><td className="num py-1.5 text-end text-ink">{eur(Math.round(l.amount))}</td></tr>)}
              <tr className="font-bold text-ink"><td className="pt-2">{tx('עלות עסקה כוללת')}</td><td className="num pt-2 text-end">{eur(Math.round(q.total))}</td></tr>
            </tbody>
          </table>
          {q.scenarios.map((s) => (
            <div key={s.key} className="mt-3 border-t border-line pt-2">
              <div className="mb-1 font-medium" style={{ color: scColor[s.key] }}>{tx('תרחיש {0}: €{1} ללילה, {2}% תפוסה', scName[s.key], s.night, s.occ)}</div>
              <div className="flex justify-between text-slate-600"><span>{tx('הכנסה שנתית ברוטו')}</span><span className="num">{eur(Math.round(s.gross))}</span></div>
              {s.expenses.map((x) => <div key={x.id} className="flex justify-between text-slate-600"><span>{x.label}</span><span className="num text-[#e11d48]">-{eur(Math.round(x.amount))}</span></div>)}
              <div className="flex justify-between font-semibold text-ink"><span>{tx('הכנסה שנתית נטו')}</span><span className="num">{eur(Math.round(s.net))}</span></div>
            </div>
          ))}
        </details>
      ) : null}
      {u.plan_url && !/\.pdf($|\?)/i.test(u.plan_url) && <a href={u.plan_url} target="_blank" rel="noreferrer"><img src={u.plan_url} alt={tx('תוכנית הדירה')} className="mt-4 max-h-72 w-full rounded-lg border border-line object-contain" /></a>}
      {ok && token && (req.isSuccess
        ? <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#eff8e2] px-4 py-3 text-sm text-[#3f6b0f]"><Check size={18} className="mt-0.5 shrink-0" /><span><b>{tx('קיבלנו את הבקשה')}</b><br />{agent ? tx('{0} יחזור אליך בהקדם לשריון הדירה.', agent) : tx('נחזור אליך בהקדם לשריון הדירה.')}</span></div>
        : asking
          ? <div className="mt-4 space-y-2 rounded-xl border border-line p-3">
              <textarea className="field" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tx('הערה לאיש המכירות (לא חובה)')} />
              <button type="button" disabled={req.isPending} onClick={() => req.mutate()} className="flex w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-3 font-semibold text-white">{req.isPending ? tx('שולח…') : tx('שליחת בקשת שריון')}</button>
              {req.isError && <p className="text-xs text-[#be123c]">{tx('הבקשה לא נשלחה. אפשר לנסות שוב או לכתוב לנו בוואטסאפ.')}</p>}
            </div>
          : <button type="button" onClick={() => setAsking(true)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-ink px-4 py-3 font-semibold text-white"><Lock size={16} />{tx('אני רוצה לשריין את הדירה')}</button>)}
      {cta && <a href={cta} target="_blank" rel="noreferrer" className={`mt-2 flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 font-semibold ${ok && token ? 'border border-[#25d366] text-[#128c4a]' : 'mt-4 bg-[#25d366] text-white hover:bg-[#1ebe5a]'}`}><MessageCircle size={17} />{ok ? (token ? tx('שאלה בוואטסאפ') : tx('אני רוצה לשמוע על הדירה הזו')) : tx('יש דירות דומות פנויות?')}</a>}
      {(ok || mine) && showPrices && <p className="mt-3 text-[11px] leading-relaxed text-slate-400">{tx('התשואות הן הערכה לפי צפי שכירות ואינן התחייבות.')}</p>}
    </div>
  )
}

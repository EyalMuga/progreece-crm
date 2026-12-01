import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { api } from '../lib/api'
import { useApp, type OppInit } from '../lib/store'
import type { Opportunity, Unit } from '../lib/types'
import { fmtDate } from '../lib/util'
import { Btn, DeleteBtn, ErrorNote, Field, Modal } from './ui'
import { defaultCurrency, eur, money } from './charts'

const statusLabel: Record<Opportunity['status'], string> = { open: 'פתוחה', won: 'נסגרה (מכירה)', lost: 'הפסד', cancelled: 'בוטלה' }

/** הזדמנות מכירה: פרויקט, יחידה, מחיר, הנחה, צפי. כולל הצעת מחיר להדפסה. */
export default function OpportunityForm({ init, onClose }: { init: OppInit; onClose: () => void }) {
  const { lookups, user, account } = useApp()
  const qc = useQueryClient()
  const o = init.opp
  const [contactId, setContactId] = useState(o?.contact_id ?? init.contactId ?? '')
  const [contactName, setContactName] = useState(o?.contact_name ?? init.contactName ?? '')
  const [search, setSearch] = useState('')
  const [f, setF] = useState({
    project_id: o?.project_id ?? '', unit_id: o?.unit_id ?? '', stage_id: o?.stage_id ?? lookups.stages.find((s) => s.kind === 'open')?.id ?? '',
    owner_id: o?.owner_id ?? user.id, price: o?.price != null ? String(o.price) : '', discount: o?.discount != null ? String(o.discount) : '',
    status: o?.status ?? 'open' as Opportunity['status'], currency: o?.currency ?? defaultCurrency(), expected_close: o?.expected_close ?? '', lost_reason: o?.lost_reason ?? '',
  })
  const [quote, setQuote] = useState(false)
  const found = useQuery({ queryKey: ['contacts', 'search', search], queryFn: () => api.searchContacts(search), enabled: !contactId && search.trim().length >= 2 })
  const units = useQuery({ queryKey: ['units', f.project_id], queryFn: () => api.listRows<Unit>('units', { project_id: f.project_id }), enabled: !!f.project_id })
  const unit = units.data?.find((u) => u.id === f.unit_id)
  const net = (Number(f.price) || 0) - (Number(f.discount) || 0)
  const sign = ({ EUR: '€', ILS: '₪', USD: '$' } as Record<string, string>)[f.currency] ?? f.currency

  const del = useMutation({
    mutationFn: () => api.deleteOpportunity(o!.id),
    onSuccess: () => { for (const k of ['opportunities', 'units', 'summary', 'contacts']) void qc.invalidateQueries({ queryKey: [k] }); onClose() },
  })
  const save = useMutation({
    mutationFn: () => {
      const stage = lookups.stages.find((s) => s.id === f.stage_id)
      const status = f.status !== 'open' ? f.status : stage?.kind === 'won' ? 'won' : stage?.kind === 'lost' ? 'lost' : 'open'
      return api.saveSetting('opportunities', {
        id: o?.id, contact_id: contactId, project_id: f.project_id || null, unit_id: f.unit_id || null, stage_id: f.stage_id || null, owner_id: f.owner_id || null,
        price: f.price === '' ? null : Number(f.price), discount: f.discount === '' ? null : Number(f.discount), status, currency: f.currency,
        expected_close: f.expected_close || null, lost_reason: status === 'lost' ? f.lost_reason || null : null,
      })
    },
    onSuccess: () => { for (const k of ['opportunities', 'units', 'summary', 'contacts']) void qc.invalidateQueries({ queryKey: [k] }); onClose() },
  })

  if (quote) return (
    <Modal title="הצעת מחיר" onClose={() => setQuote(false)} wide footer={<><Btn onClick={() => setQuote(false)}>חזרה</Btn><Btn variant="primary" onClick={() => window.print()}><Printer size={15} />הדפסה / שמירה כ-PDF</Btn></>}>
      <div id="print-area" className="space-y-5 text-sm">
        <div className="flex items-start justify-between border-b border-line pb-4">
          <div><div className="text-xl font-bold text-ink">{account.name}</div><div className="text-slate-500">הצעת מחיר</div></div>
          <div className="text-left text-xs text-slate-500">{fmtDate(new Date().toISOString())}<br />{lookups.users.find((u) => u.id === f.owner_id)?.full_name}</div>
        </div>
        <div><span className="text-slate-500">לכבוד: </span><span className="font-semibold text-ink">{contactName}</span></div>
        <table className="w-full text-right">
          <tbody className="[&_td]:border-b [&_td]:border-line [&_td]:py-2">
            <tr><td className="text-slate-500">פרויקט</td><td className="font-medium">{lookups.projects.find((p) => p.id === f.project_id)?.name ?? '—'}</td></tr>
            {unit && <>
              <tr><td className="text-slate-500">דירה</td><td className="font-medium">{unit.unit_number}{unit.building ? ` · בניין ${unit.building}` : ''}{unit.floor != null ? ` · קומה ${unit.floor}` : ''}</td></tr>
              <tr><td className="text-slate-500">סוג ושטח</td><td className="font-medium">{[unit.unit_type, unit.sqm && `${unit.sqm} מ"ר`, unit.balcony_sqm ? `מרפסת ${unit.balcony_sqm} מ"ר` : null].filter(Boolean).join(' · ')}</td></tr>
            </>}
            <tr><td className="text-slate-500">מחיר מחירון</td><td className="font-medium">{money(Number(f.price) || 0, f.currency)}</td></tr>
            {Number(f.discount) > 0 && <tr><td className="text-slate-500">הנחה</td><td className="font-medium">−{money(Number(f.discount), f.currency)}</td></tr>}
            <tr><td className="font-semibold text-ink">מחיר סופי</td><td className="text-lg font-bold text-ink">{money(net, f.currency)}</td></tr>
          </tbody>
        </table>
        <p className="text-xs text-slate-500">ההצעה אינה כוללת מיסים, אגרות והוצאות נלוות, ואינה מהווה התחייבות עד לחתימת הסכם.</p>
      </div>
    </Modal>
  )

  return (
    <Modal title={o ? 'הזדמנות מכירה' : 'הזדמנות מכירה חדשה'} onClose={onClose} wide
      footer={<>{o && <DeleteBtn className="ml-auto" busy={del.isPending} onDelete={() => del.mutate()} />}{contactId && f.price && <Btn className={o ? '' : 'ml-auto'} onClick={() => setQuote(true)}>הצעת מחיר</Btn>}<Btn onClick={onClose}>ביטול</Btn><Btn variant="confirm" disabled={!contactId || save.isPending} onClick={() => save.mutate()}>אישור</Btn></>}>
      <div className="grid grid-cols-2 gap-3">
        {contactId ? (
          <Field label="מתעניין" className="col-span-2"><div className="field flex justify-between !bg-sand"><span className="font-medium text-ink">{contactName}</span>
            {!o && !init.contactId && <button className="text-xs text-slate-500 hover:underline" onClick={() => setContactId('')}>החלפה</button>}</div></Field>
        ) : (
          <Field label="מתעניין" className="relative col-span-2">
            <input className="field" autoFocus placeholder="חיפוש לפי שם או טלפון" value={search} onChange={(e) => setSearch(e.target.value)} />
            {(found.data?.length ?? 0) > 0 && <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-lg border border-line bg-white shadow-pop">
              {found.data!.map((c) => <button key={c.id} onClick={() => { setContactId(c.id); setContactName(c.full_name) }} className="flex w-full justify-between px-3 py-2 text-right text-sm hover:bg-brand-soft"><span>{c.full_name}</span><span className="num text-xs text-slate-500">{c.phone}</span></button>)}
            </div>}
          </Field>
        )}
        <Field label="פרויקט"><select className="field" value={f.project_id} onChange={(e) => setF({ ...f, project_id: e.target.value, unit_id: '' })}><option value="">ללא</option>{lookups.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="יחידה">
          <select className="field" value={f.unit_id} disabled={!f.project_id} onChange={(e) => { const u = units.data?.find((x) => x.id === e.target.value); setF({ ...f, unit_id: e.target.value, price: u?.list_price != null && !f.price ? String(u.list_price) : f.price }) }}>
            <option value="">{f.project_id ? 'בחירת יחידה' : 'קודם בוחרים פרויקט'}</option>
            {(units.data ?? []).filter((u) => u.status === 'available' || u.id === o?.unit_id).map((u) => <option key={u.id} value={u.id}>{u.unit_number} · {u.unit_type ?? ''} · {eur(u.list_price)}</option>)}
          </select>
        </Field>
        <Field label="מטבע"><select className="field" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}>{[['EUR', 'אירו €'], ['ILS', 'שקל ₪'], ['USD', 'דולר $']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={`מחיר (${sign})`}><input className="field" type="number" inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label={`הנחה (${sign})`}><input className="field" type="number" inputMode="numeric" value={f.discount} onChange={(e) => setF({ ...f, discount: e.target.value })} /></Field>
        <Field label="תחנת פייפליין"><select className="field" value={f.stage_id} onChange={(e) => setF({ ...f, stage_id: e.target.value })}>{lookups.stages.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="תאריך צפי לסגירה"><input className="field" type="date" value={f.expected_close} onChange={(e) => setF({ ...f, expected_close: e.target.value })} /></Field>
        <Field label="איש מכירות"><select className="field" value={f.owner_id ?? ''} onChange={(e) => setF({ ...f, owner_id: e.target.value })}>{lookups.users.filter((u) => u.is_active).map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></Field>
        <Field label="סטטוס"><select className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Opportunity['status'] })}>{(Object.keys(statusLabel) as Opportunity['status'][]).map((k) => <option key={k} value={k}>{statusLabel[k]}</option>)}</select></Field>
        {f.status === 'lost' && <Field label="סיבת הפסד" className="col-span-2"><input className="field" value={f.lost_reason} onChange={(e) => setF({ ...f, lost_reason: e.target.value })} /></Field>}
        {o?.custom?.items && o.custom.items.length > 0 && (
          <div className="col-span-2 overflow-x-auto rounded-lg border border-line">
            <table className="tbl w-full text-[13px]">
              <thead><tr><th>מוצר</th><th>כמות</th><th>יחידת מידה</th><th>מחיר ליחידה</th><th>הנחה</th><th>סטאטוס</th><th>תאריך מסירה</th><th>הערות</th><th>סה"כ</th></tr></thead>
              <tbody>{o.custom.items.map((i, k) => (
                <tr key={k}><td>{i.product}</td><td className="num">{i.quantity}</td><td>{i.unit_type}</td><td className="num">{money(i.price, f.currency)}</td>
                  <td className="num">{i.discount ? `${i.discount}%` : ''}</td><td>{i.status}</td><td className="num">{i.delivery_date}</td><td>{i.comment}</td><td className="num font-semibold">{money(i.total, f.currency)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {o?.custom && (o.custom.status_label || o.custom.paid != null || o.custom.contract_end || o.custom.notes) && (
          <div className="col-span-2 grid gap-x-6 gap-y-1 rounded-lg bg-[#f6f7fb] px-4 py-3 text-[13px] sm:grid-cols-2">
            {o.custom.status_label && <div><span className="text-slate-500">סטאטוס ב-Bmby: </span><b>{o.custom.status_label}</b>{o.custom.status_date ? ` (${fmtDate(o.custom.status_date)})` : ''}</div>}
            {o.custom.paid != null && <div><span className="text-slate-500">שולם: </span><b>{money(o.custom.paid, o.custom.paid_currency ?? o.currency)}</b>{(o.custom.paid_currency ?? o.currency) === o.currency && <span className="text-slate-500"> · נותר {money(net - (o.custom.paid ?? 0), o.currency)}</span>}</div>}
            {o.custom.contract_end && <div><span className="text-slate-500">סיום חוזה: </span>{fmtDate(o.custom.contract_end)}</div>}
            {o.custom.relevant === false && <div className="text-slate-500">סומנה כלא רלוונטית</div>}
            {o.custom.notes && <div className="sm:col-span-2"><span className="text-slate-500">הערות להצעה: </span>{o.custom.notes}</div>}
          </div>
        )}
        <div className="col-span-2 flex items-center justify-between rounded-xl bg-sand px-4 py-3"><span className="text-sm text-slate-600">מחיר סופי</span><span className="text-xl font-bold text-ink">{money(net, f.currency) || '0'}</span></div>
        {(save.error ?? del.error) != null && <div className="col-span-2"><ErrorNote error={save.error ?? del.error} /></div>}
      </div>
    </Modal>
  )
}

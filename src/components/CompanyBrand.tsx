import { tx } from '../lib/i18n'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { Btn, ErrorNote, Field } from './ui'

/** מקטין את הלוגו ל-160 פיקסלים ושומר אותו כטקסט, כדי שלא צריך אחסון קבצים */
function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const k = Math.min(1, 160 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/png'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(tx('לא הצלחתי לקרוא את התמונה'))) }
    img.src = url
  })
}

/** שם, לוגו, מטבע וקידומת מדינה של החברה */
export function CompanyBrand() {
  const { account, user } = useApp()
  const qc = useQueryClient()
  const admin = user.role === 'admin'
  const [f, setF] = useState({ name: account.name, currency: account.currency ?? 'ILS', default_country_code: account.default_country_code, logo_url: account.logo_url ?? null })
  const [err, setErr] = useState<unknown>(null)
  const save = useMutation({ mutationFn: () => api.updateAccount({ ...f, name: f.name.trim() }), onSuccess: () => qc.invalidateQueries({ queryKey: ['session'] }) })
  const dirty = f.name.trim() !== account.name || f.currency !== (account.currency ?? 'ILS') || f.default_country_code !== account.default_country_code || (f.logo_url ?? null) !== (account.logo_url ?? null)
  return (
    <div className="space-y-3">
      <Field label={tx('שם החברה')}><input className="field" disabled={!admin} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="flex items-center gap-3">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line bg-white text-lg font-bold text-ink">
          {f.logo_url ? <img src={f.logo_url} alt="" className="max-h-full max-w-full object-contain" /> : f.name.slice(0, 1)}
        </div>
        {admin && <label className="cursor-pointer text-sm font-medium text-[#1787b8] underline"><input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { setErr(null); setF({ ...f, logo_url: await shrink(file) }) } catch (x) { setErr(x) } }} />{f.logo_url ? tx('החלפת לוגו') : tx('העלאת לוגו')}</label>}
        {admin && f.logo_url && <button type="button" className="text-xs text-slate-500 hover:underline" onClick={() => setF({ ...f, logo_url: null })}>{tx('הסרה')}</button>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('מטבע ברירת מחדל')}><select className="field" disabled={!admin} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })}><option value="ILS">{tx('שקל ₪')}</option><option value="EUR">{tx('אירו €')}</option><option value="USD">{tx('דולר $')}</option></select></Field>
        <Field label={tx('קידומת מדינה לטלפונים')}><input className="field" dir="ltr" disabled={!admin} inputMode="numeric" value={f.default_country_code} onChange={(e) => setF({ ...f, default_country_code: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field>
      </div>
      <p className="text-xs text-slate-500">{tx('המטבע חל על מחירים ועסקאות חדשים. עסקאות קיימות נשארות במטבע שבו נרשמו.')}</p>
      {(err ?? save.error) != null && <ErrorNote error={err ?? save.error} />}
      {admin && <Btn variant="primary" disabled={save.isPending || !f.name.trim() || !f.default_country_code || !dirty} onClick={() => save.mutate()}>{save.isSuccess && !dirty ? tx('נשמר') : tx('שמירה')}</Btn>}
    </div>
  )
}

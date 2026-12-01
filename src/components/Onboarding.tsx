import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import type { Role } from '../lib/types'
import { Btn, ErrorNote, Field } from './ui'
import ImportContacts from './ImportContacts'
import { CompanyBrand } from './CompanyBrand'
import { Wordmark } from './Brand'

const steps = ['החברה', 'הצוות', 'מתעניינים', 'קליטת לידים']

/** הקמת חברה חדשה: ארבעה שלבים קצרים, כל אחד אפשר לדלג ולהשלים אחר כך בהגדרות */
export default function Onboarding() {
  const { account, lookups } = useApp()
  const qc = useQueryClient()
  const nav = useNavigate()
  const [step, setStep] = useState(0)
  const finish = useMutation({
    mutationFn: () => api.updateAccount({ settings: { ...account.settings, onboarded: true } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['session'] }),
  })
  const [u, setU] = useState({ full_name: '', email: '', password: '', role: 'rep' as Role })
  const [added, setAdded] = useState<string[]>([])
  const addUser = useMutation({
    mutationFn: () => api.adminUsers('create', u),
    onSuccess: () => { setAdded([...added, u.full_name]); setU({ full_name: '', email: '', password: '', role: 'rep' }); void qc.invalidateQueries({ queryKey: ['lookups'] }) },
  })
  const last = step === steps.length - 1

  return (
    <div className="fixed inset-0 z-[60] overflow-y-auto bg-sand">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
        <Wordmark size={30} className="mb-5" />
        <h1 className="text-2xl font-semibold text-ink">הקמת {account.name}</h1>
        <p className="mt-1 text-sm text-slate-600">ארבעה שלבים קצרים. כל שלב אפשר לדלג ולהשלים אחר כך בהגדרות.</p>
        <ol className="mt-5 flex gap-1.5">
          {steps.map((s, i) => (
            <li key={s} className="flex-1">
              <button type="button" onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined} className={`w-full rounded-lg border px-2 py-2 text-xs font-medium ${i === step ? 'border-brand bg-white text-ink' : i < step ? 'border-transparent bg-[#eff8e2] text-[#5f9a17]' : 'border-transparent bg-white/60 text-slate-500'}`}>{i + 1}. {s}</button>
            </li>
          ))}
        </ol>

        <div className="card mt-4 p-5">
          {step === 0 && <CompanyBrand />}
          {step === 1 && (
            <div className="space-y-3 text-[13px] text-slate-700">
              <p className="text-xs text-slate-500">מוסיפים את אנשי המכירות והמנהלים. כל אחד נכנס עם המייל והסיסמה שתקבע כאן, ויכול להחליף סיסמה אחר כך.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="שם מלא"><input className="field" value={u.full_name} onChange={(e) => setU({ ...u, full_name: e.target.value })} /></Field>
                <Field label="מייל"><input className="field" dir="ltr" type="email" value={u.email} onChange={(e) => setU({ ...u, email: e.target.value })} /></Field>
                <Field label="סיסמה ראשונית (8 תווים לפחות)"><input className="field" dir="ltr" type="text" autoComplete="off" value={u.password} onChange={(e) => setU({ ...u, password: e.target.value })} /></Field>
                <Field label="תפקיד"><select className="field" value={u.role} onChange={(e) => setU({ ...u, role: e.target.value as Role })}><option value="rep">איש מכירות</option><option value="manager">מנהל</option><option value="admin">אדמין</option><option value="callcenter">מוקד</option></select></Field>
              </div>
              <Btn variant="confirm" disabled={addUser.isPending || !u.full_name.trim() || !/^\S+@\S+\.\S+$/.test(u.email) || u.password.length < 8} onClick={() => addUser.mutate()}>הוספת משתמש</Btn>
              {addUser.error != null && <ErrorNote error={addUser.error} />}
              <p className="text-xs text-slate-500">בצוות כרגע: {lookups.users.map((x) => x.full_name).join(', ')}</p>
            </div>
          )}
          {step === 2 && <ImportContacts />}
          {step === 3 && (
            <div className="space-y-3 text-[13px] leading-relaxed text-slate-700">
              <p>לידים נכנסים למערכת משלושה מקומות. את שלושתם מגדירים ב"מרכז ממשקים" שבהגדרות:</p>
              <ul className="list-disc space-y-1 pr-5">
                <li><b className="font-medium text-ink">טפסי פייסבוק ואינסטגרם</b>: כפתור "התחברות עם פייסבוק" ובחירת העמוד.</li>
                <li><b className="font-medium text-ink">האתר ודפי נחיתה</b>: קישור לכל ממשק וקטע קוד מוכן להדבקה.</li>
                <li><b className="font-medium text-ink">Zapier, Make ומערכות אחרות</b>: אותו קישור כ-Webhook.</li>
              </ul>
              <p className="text-xs text-slate-500">סטטוסים, שלבי מכירה ומקורות הגעה כבר הוגדרו לפי תבנית של שיווק נדל"ן, ואפשר לשנות אותם בהגדרות.</p>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center gap-2">
          {step > 0 && <Btn onClick={() => setStep(step - 1)}>הקודם</Btn>}
          <span className="mr-auto" />
          {!last && <Btn variant="primary" onClick={() => setStep(step + 1)}>הבא</Btn>}
          {last && <Btn onClick={() => finish.mutate()} disabled={finish.isPending}>סיום</Btn>}
          {last && <Btn variant="primary" disabled={finish.isPending} onClick={() => finish.mutate(undefined, { onSuccess: () => nav('/settings', { state: { section: 'interfaces' } }) })}>סיום ומעבר למרכז ממשקים</Btn>}
        </div>
        {finish.error != null && <div className="mt-3"><ErrorNote error={finish.error} /></div>}
      </div>
    </div>
  )
}

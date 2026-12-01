import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { Session } from '../lib/types'
import { Btn, ErrorNote, Field } from '../components/ui'

export default function Login({ session }: { session: Exclude<Session, { state: 'ready' }> }) {
  const qc = useQueryClient()
  // הרשמת חברה חדשה פתוחה רק דרך קישור הזמנה: ?signup=1
  const mode: 'in' | 'up' = new URLSearchParams(window.location.search).get('signup') === '1' ? 'up' : 'in'
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('')
  const [company, setCompany] = useState(''); const [fullName, setFullName] = useState('')
  const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(null); const [info, setInfo] = useState('')
  const needsAccount = session.state === 'needs_account'

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null); setInfo('')
    try {
      if (needsAccount) await api.bootstrap(company.trim(), fullName.trim())
      else if (mode === 'in') await api.signIn(email.trim(), password)
      else { await api.signUp(email.trim(), password); setInfo('נרשמת. אם נדרש אימות מייל, אשר אותו ואז התחבר.') }
      await qc.invalidateQueries({ queryKey: ['session'] })
    } catch (err) { setError(err) } finally { setBusy(false) }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-ink text-lg font-bold text-white">C</div>
          <h1 className="text-xl font-semibold text-ink">{needsAccount ? 'הקמת חשבון חברה' : mode === 'in' ? 'כניסה למערכת' : 'פתיחת חשבון לחברה חדשה'}</h1>
          <p className="mt-1 text-sm text-slate-500">{needsAccount ? `מחובר כ-${session.email}. נשאר להגדיר את החברה.` : 'CRM לשיווק נדל"ן'}</p>
        </div>
        {needsAccount ? (
          <>
            <Field label="שם החברה"><input className="field" required value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
            <Field label="השם שלך"><input className="field" required value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          </>
        ) : (
          <>
            <Field label="מייל"><input className="field" type="email" dir="ltr" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="סיסמה"><input className="field" type="password" dir="ltr" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </>
        )}
        {error != null && <ErrorNote error={error} />}
        {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{info}</p>}
        <Btn type="submit" variant="primary" className="w-full" disabled={busy}>{busy ? 'רגע…' : needsAccount ? 'הקמת החשבון' : mode === 'in' ? 'כניסה' : 'הרשמה'}</Btn>
        {needsAccount
          ? <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline" onClick={() => api.signOut()}>יציאה</button>
          : mode === 'up' ? <a href="./" className="block text-center text-xs text-slate-500 hover:underline">כבר יש לי משתמש: כניסה</a>
          : <p className="text-center text-xs text-slate-500">אין לך משתמש? מנהל המערכת מוסיף משתמשים בהגדרות ← משתמשים.</p>}
        <a href="?demo=1" className="block text-center text-xs text-brand hover:underline">לצפייה בהדגמה עם נתוני דוגמה</a>
      </form>
    </div>
  )
}

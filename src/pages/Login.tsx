import { tx, isEn, setLang } from '../lib/i18n'
import { useState, type FormEvent } from 'react'
import { Wordmark } from '../components/Brand'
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
      else { await api.signUp(email.trim(), password); setInfo(tx('נרשמת. אם נדרש אימות מייל, אשר אותו ואז התחבר.')) }
      await qc.invalidateQueries({ queryKey: ['session'] })
    } catch (err) { setError(err) } finally { setBusy(false) }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <Wordmark size={34} className="mb-4" />
          <h1 className="text-xl font-semibold text-ink">{needsAccount ? tx('הקמת חשבון חברה') : mode === 'in' ? tx('כניסה למערכת') : tx('פתיחת חשבון לחברה חדשה')}</h1>
          <p className="mt-1 text-sm text-slate-500">{needsAccount ? tx('מחובר כ-{0}. נשאר להגדיר את החברה.', session.email) : tx('ניהול לידים ומכירות לחברות נדל"ן')}</p>
        </div>
        {needsAccount ? (
          <>
            <Field label={tx('שם החברה')}><input className="field" required value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
            <Field label={tx('השם שלך')}><input className="field" required value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
          </>
        ) : (
          <>
            <Field label={tx('מייל')}><input className="field" type="email" dir="ltr" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label={tx('סיסמה')}><input className="field" type="password" dir="ltr" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
          </>
        )}
        {error != null && <ErrorNote error={error} />}
        {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{info}</p>}
        <Btn type="submit" variant="primary" className="w-full" disabled={busy}>{busy ? tx('רגע…') : needsAccount ? tx('הקמת החשבון') : mode === 'in' ? tx('כניסה') : tx('הרשמה')}</Btn>
        {needsAccount
          ? <button type="button" className="w-full text-center text-xs text-slate-500 hover:underline" onClick={() => api.signOut()}>{tx('יציאה')}</button>
          : mode === 'up' ? <a href="./" className="block text-center text-xs text-slate-500 hover:underline">{tx('כבר יש לי משתמש: כניסה')}</a>
          : <p className="text-center text-xs text-slate-500">{tx('אין לך משתמש? מנהל המערכת מוסיף משתמשים בהגדרות ← משתמשים.')}</p>}
        <a href="?demo=1" className="block text-center text-xs text-brand hover:underline">{tx('לצפייה בהדגמה עם נתוני דוגמה')}</a>
        <button type="button" onClick={() => setLang(isEn ? 'he' : 'en', true)} className="mx-auto block text-xs text-slate-500 hover:underline">{isEn ? 'עברית' : 'English'}</button>
      </form>
    </div>
  )
}

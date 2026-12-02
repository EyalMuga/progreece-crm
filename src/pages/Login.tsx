import { tx, lang, langName, setLang, type Lang } from '../lib/i18n'
import { useState, type FormEvent } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { ErrorNote } from '../components/ui'
import type { Session } from '../lib/types'

/** הודעות השגיאה של שרת ההזדהות מגיעות באנגלית; מתרגמים את הנפוצות */
function authError(err: unknown): unknown {
  const m = err instanceof Error ? err.message : String(err)
  if (/invalid login credentials/i.test(m)) return new Error(tx('המייל או הסיסמה לא נכונים.'))
  if (/email not confirmed/i.test(m)) return new Error(tx('המייל עוד לא אומת. יש לאשר את הקישור שנשלח אליך.'))
  if (/rate limit|too many/i.test(m)) return new Error(tx('יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.'))
  if (/failed to fetch|network/i.test(m)) return new Error(tx('אין חיבור לשרת. בדקו את האינטרנט ונסו שוב.'))
  return err
}

export default function Login({ session }: { session: Exclude<Session, { state: 'ready' }> }) {
  const qc = useQueryClient()
  // הרשמת חברה חדשה פתוחה רק דרך קישור הזמנה: ?signup=1
  const mode: 'in' | 'up' = new URLSearchParams(window.location.search).get('signup') === '1' ? 'up' : 'in'
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [showPw, setShowPw] = useState(false)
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
    } catch (err) { setError(authError(err)) } finally { setBusy(false) }
  }
  const label = 'mb-2 block text-[13px] font-medium text-[#3f4a52]'
  const input = 'h-11 w-full rounded-lg border border-[#dde1e6] bg-white px-3.5 text-[15px] text-[#0b0d10] placeholder:text-[#a3acb5] !outline-none transition hover:border-[#c5ccd3] focus:border-brand focus:ring-4 focus:ring-brand/15'

  return (
    // מסך כניסה בהיר ושקט: רשת נקודות עדינה, הילה חלשה בצבע המותג, כותרת אחת וטופס אחד
    <div className="flex min-h-screen flex-col bg-[#f6f7f9] text-[#0b0d10] lg:flex-row">
      {/* חצי המותג: משטח כהה עם רשת נקודות והילה בצבע המותג, הכותרת במרכז */}
      <aside className="relative flex shrink-0 flex-col overflow-hidden bg-[#0b0d10] px-6 py-5 text-white lg:w-1/2 lg:px-12 lg:py-9">
        <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgb(255_255_255/0.13)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_50%,black,transparent)]" />
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(41_171_226/0.28),rgb(93_95_241/0.10)_60%,transparent)]" />
        <div dir="ltr" className="relative flex items-center gap-2.5 lg:hidden">
          <img src="/avelon-mark-white.png" alt="" style={{ height: 22, width: 'auto' }} />
          <span className="text-[16px] font-bold tracking-[0.01em]" style={{ fontFamily: 'var(--font-brand)' }}>Avelon <span className="font-medium text-white/45">CRM</span></span>
        </div>
        {/* הלוגו של אבלון במרכז החצי הכהה */}
        <div dir="ltr" className="login-rise relative my-auto hidden flex-col items-center gap-6 py-10 lg:flex" style={{ animationDelay: '60ms' }}>
          <img src="/avelon-mark-white.png" alt="" className="h-24 w-auto drop-shadow-[0_0_40px_rgb(41_171_226/0.35)]" />
          <span className="text-[48px] font-bold leading-none tracking-[0.01em]" style={{ fontFamily: 'var(--font-brand)' }}>Avelon <span className="font-medium text-white/45">CRM</span></span>
        </div>
        <p className="relative hidden text-center text-[12px] text-white/30 lg:block">© {new Date().getFullYear()} Avelon CRM</p>
      </aside>

      <main className="relative flex flex-1 flex-col items-center justify-center px-5 py-12">
        <div role="group" aria-label={tx('שפת הממשק')} className="absolute end-5 top-5 flex gap-1 text-[12.5px] lg:end-8 lg:top-7">
          {(['he', 'en'] as Lang[]).map((l) => <button key={l} type="button" onClick={() => setLang(l, true)} className={`rounded-md px-2.5 py-1 transition ${lang === l ? 'bg-white font-semibold text-[#0b0d10] shadow-[0_0_0_1px_#e3e6ea]' : 'text-[#6b7680] hover:text-[#0b0d10]'}`}>{langName[l]}</button>)}
        </div>
        <div className="login-rise mb-7 w-full max-w-[400px]" style={{ animationDelay: '140ms' }}>
          <h1 className="text-[30px] font-semibold leading-tight tracking-[-0.01em]">{needsAccount ? tx('הקמת חשבון חברה') : mode === 'in' ? tx('ברוכים השבים') : tx('פתיחת חשבון לחברה חדשה')}</h1>
          <p className="mt-2 text-[15px] leading-6 text-[#5d6873]">{needsAccount ? tx('מחובר כ-{0}. נשאר להגדיר את החברה.', session.email) : mode === 'in' ? tx('נכנסים עם המייל והסיסמה שקיבלתם ממנהל המערכת.') : tx('ניהול לידים ומכירות לחברות נדל"ן')}</p>
        </div>
        <form onSubmit={submit} className="login-rise relative w-full max-w-[400px] space-y-5 rounded-2xl border border-[#e4e7eb] bg-white/90 p-7 shadow-[0_1px_2px_rgb(11_13_16/0.04),0_24px_60px_-24px_rgb(11_13_16/0.18)] backdrop-blur sm:p-8" style={{ animationDelay: '220ms' }}>
          <span aria-hidden className="absolute inset-x-12 -top-px h-px bg-gradient-to-r from-transparent via-brand/70 to-transparent" />
          {needsAccount ? (
            <>
              <label className="block"><span className={label}>{tx('שם החברה')}</span><input className={input} required value={company} onChange={(e) => setCompany(e.target.value)} /></label>
              <label className="block"><span className={label}>{tx('השם שלך')}</span><input className={input} required value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
            </>
          ) : (
            <>
              <label className="block"><span className={label}>{tx('מייל')}</span><input className={input} type="email" dir="ltr" required autoFocus autoComplete="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
              <label className="block"><span className={label}>{tx('סיסמה')}</span>
                <span className="relative block">
                  <input className={`${input} ${lang === 'he' ? 'pl-11' : 'pr-11'}`} type={showPw ? 'text' : 'password'} dir="ltr" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? tx('הסתרת הסיסמה') : tx('הצגת הסיסמה')} title={showPw ? tx('הסתרת הסיסמה') : tx('הצגת הסיסמה')} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#8a949e] transition hover:bg-[#f1f3f5] hover:text-[#0b0d10]">{showPw ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                </span>
              </label>
            </>
          )}
          {error != null && <ErrorNote error={error} />}
          {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{info}</p>}
          <button type="submit" disabled={busy} className="group flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#0b0d10] text-[15px] font-semibold text-white transition hover:bg-[#1d2227] focus-visible:ring-4 focus-visible:ring-brand/25 disabled:opacity-60">
            {busy ? tx('רגע…') : needsAccount ? tx('הקמת החשבון') : mode === 'in' ? tx('כניסה') : tx('הרשמה')}
            {!busy && <ArrowLeft size={16} className={`transition ${lang === 'he' ? 'group-hover:-translate-x-0.5' : 'rotate-180 group-hover:translate-x-0.5'}`} />}
          </button>
          {needsAccount
            ? <button type="button" className="w-full text-center text-[13px] text-[#6b7680] hover:text-[#0b0d10]" onClick={() => api.signOut()}>{tx('יציאה')}</button>
            : mode === 'up' ? <a href="./" className="block text-center text-[13px] text-[#6b7680] hover:text-[#0b0d10]">{tx('כבר יש לי משתמש: כניסה')}</a>
            : <p className="text-center text-[12.5px] leading-5 text-[#7b8690]">{tx('שכחתם סיסמה או שאין לכם משתמש? מנהל המערכת מגדיר אותם בהגדרות, תחת משתמשים.')}</p>}
        </form>
      </main>
    </div>
  )
}

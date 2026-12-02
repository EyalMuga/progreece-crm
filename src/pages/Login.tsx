import { tx, lang, langName, setLang, type Lang } from '../lib/i18n'
import { useState, type FormEvent } from 'react'
import { CalendarCheck, Eye, EyeOff, Megaphone, TrendingUp } from 'lucide-react'
import { Mark } from '../components/Brand'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { Session } from '../lib/types'
import { Btn, ErrorNote, Field } from '../components/ui'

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
  const points: [typeof Megaphone, string][] = [
    [Megaphone, tx('כל ליד נכנס לבד, עם המקור והמודעה שלו')],
    [CalendarCheck, tx('משימות ופגישות, כך שאף מתעניין לא נשכח')],
    [TrendingUp, tx('מכירות, מלאי ודוחות במקום אחד')],
  ]

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      {/* צד המותג: אותו משטח כהה של תפריט המערכת, כך שהכניסה מרגישה כמו הדלת של אותו מקום */}
      <aside className="relative flex shrink-0 flex-col justify-between overflow-hidden bg-rail px-6 py-5 text-white lg:w-[42%] lg:max-w-[560px] lg:px-12 lg:py-10">
        <img src="/avelon-mark-white.png" alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-16 -end-20 hidden w-[420px] max-w-none opacity-[0.06] lg:block" />
        <div dir="ltr" className="relative flex items-center gap-3">
          <Mark size={30} />
          <span className="text-[20px] font-bold tracking-[0.02em]" style={{ fontFamily: 'var(--font-brand)' }}>Avelon <span className="font-medium text-white/60">CRM</span></span>
        </div>
        <div className="relative hidden lg:block">
          <h2 className="text-[36px] font-normal leading-[1.15]">{tx('מהליד הראשון עד החוזה')}</h2>
          <p className="mt-4 max-w-[38ch] text-[16px] leading-[1.5] text-white/70">{tx('מערכת ניהול לידים ומכירות לחברות נדל"ן.')}</p>
          <ul className="mt-8 space-y-3.5">
            {points.map(([Icon, text]) => <li key={text} className="flex items-center gap-3 text-[15px] text-white/85"><Icon size={20} strokeWidth={1.5} className="shrink-0 text-white/60" />{text}</li>)}
          </ul>
        </div>
        <p className="relative hidden text-[12px] text-white/40 lg:block">© {new Date().getFullYear()} Avelon CRM</p>
      </aside>

      <main className="flex flex-1 items-center justify-center px-4 py-8 lg:py-10">
        <form onSubmit={submit} className="card w-full max-w-[400px] space-y-4 p-6 shadow-[0_10px_40px_-12px_rgb(67_81_84/0.35)] sm:p-8">
          <div>
            <h1 className="text-[26px] font-normal leading-7 text-ink">{needsAccount ? tx('הקמת חשבון חברה') : mode === 'in' ? tx('כניסה למערכת') : tx('פתיחת חשבון לחברה חדשה')}</h1>
            <p className="mt-1.5 text-[14px] leading-5 text-muted">{needsAccount ? tx('מחובר כ-{0}. נשאר להגדיר את החברה.', session.email) : mode === 'in' ? tx('הזינו את המייל והסיסמה שקיבלתם ממנהל המערכת.') : tx('ניהול לידים ומכירות לחברות נדל"ן')}</p>
          </div>
          {needsAccount ? (
            <>
              <Field label={tx('שם החברה')}><input className="field !h-11 !text-[15px]" required value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
              <Field label={tx('השם שלך')}><input className="field !h-11 !text-[15px]" required value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
            </>
          ) : (
            <>
              <Field label={tx('מייל')}><input className="field !h-11 !text-[15px]" type="email" dir="ltr" required autoFocus autoComplete="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label={tx('סיסמה')}>
                <div className="relative">
                  <input className="field !h-11 !pe-11 !text-[15px]" type={showPw ? 'text' : 'password'} dir="ltr" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? tx('הסתרת הסיסמה') : tx('הצגת הסיסמה')} title={showPw ? tx('הסתרת הסיסמה') : tx('הצגת הסיסמה')} className="absolute end-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded text-muted hover:bg-sand">{showPw ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                </div>
              </Field>
            </>
          )}
          {error != null && <ErrorNote error={error} />}
          {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{info}</p>}
          <Btn type="submit" variant="primary" className="!h-11 w-full !text-[15px]" disabled={busy}>{busy ? tx('רגע…') : needsAccount ? tx('הקמת החשבון') : mode === 'in' ? tx('כניסה') : tx('הרשמה')}</Btn>
          {needsAccount
            ? <button type="button" className="w-full text-center text-xs text-muted hover:underline" onClick={() => api.signOut()}>{tx('יציאה')}</button>
            : mode === 'up' ? <a href="./" className="block text-center text-xs text-muted hover:underline">{tx('כבר יש לי משתמש: כניסה')}</a>
            : <p className="text-center text-xs leading-5 text-muted">{tx('שכחת סיסמה או אין לך משתמש? מנהל המערכת מגדיר אותם בהגדרות ← משתמשים.')}</p>}
          <div className="flex items-center justify-between border-t border-line pt-4">
            <a href="?demo=1" className="text-xs text-brand hover:underline">{tx('לצפייה בהדגמה עם נתוני דוגמה')}</a>
            <div className="seg" role="group" aria-label={tx('שפת הממשק')}>{(['he', 'en'] as Lang[]).map((l) => <button key={l} type="button" data-on={lang === l} onClick={() => setLang(l, true)}>{langName[l]}</button>)}</div>
          </div>
        </form>
      </main>
    </div>
  )
}

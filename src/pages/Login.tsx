import { tx, lang, langName, setLang, type Lang } from '../lib/i18n'
import { useState, type FormEvent } from 'react'
import { CalendarCheck, Eye, EyeOff, KeyRound, Megaphone } from 'lucide-react'
import { Mark } from '../components/Brand'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import type { Session } from '../lib/types'
import { Btn, ErrorNote } from '../components/ui'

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
  // סיפור של ליד אחד, מהכניסה ועד החוזה: זה מה שהמערכת עושה, בלי רשימת יתרונות
  const story: { Icon: typeof Megaphone; tone: string; title: string; detail: string; when: string }[] = [
    { Icon: Megaphone, tone: 'bg-brand', title: tx('ליד חדש נכנס'), detail: tx('דנה לוי · פייסבוק · דירה בסלוניקי'), when: tx('לפני 3 שבועות') },
    { Icon: CalendarCheck, tone: 'bg-violet', title: tx('נקבעה פגישה במשרד'), detail: tx('יום ראשון 10:00 · עם איש המכירות'), when: tx('לפני שבועיים') },
    { Icon: KeyRound, tone: 'bg-ok', title: tx('נחתם חוזה'), detail: tx('דירה B12 · €154,000'), when: tx('היום') },
  ]
  const label = 'mb-1.5 block text-[13px] font-semibold text-ink'
  const input = 'field !h-12 !rounded-md !px-3.5 !text-[15px]'

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      {/* צד המותג: אותו משטח כהה של תפריט המערכת, כך שהכניסה מרגישה כמו הדלת של אותו מקום */}
      <aside className="relative flex shrink-0 flex-col justify-between overflow-hidden bg-rail px-6 py-5 text-white lg:w-[46%] lg:max-w-[680px] lg:px-14 lg:py-11">
        <img src="/avelon-mark-white.png" alt="" aria-hidden="true" className="pointer-events-none absolute -bottom-24 -end-24 hidden w-[460px] max-w-none opacity-[0.05] lg:block" />
        <div dir="ltr" className="relative flex items-center gap-3">
          <Mark size={30} />
          <span className="text-[20px] font-bold tracking-[0.02em]" style={{ fontFamily: 'var(--font-brand)' }}>Avelon <span className="font-medium text-white/60">CRM</span></span>
        </div>
        <div className="relative hidden lg:block">
          <h2 className="text-[42px] font-semibold leading-[1.1]">{tx('מהליד הראשון עד החוזה')}</h2>
          <p className="mt-3 max-w-[40ch] text-[17px] leading-[1.55] text-white/70">{tx('מערכת ניהול לידים ומכירות לחברות נדל"ן.')}</p>
          <ol className="relative mt-10 max-w-[440px] space-y-4" aria-label={tx('הדרך של ליד במערכת')}>
            <span aria-hidden className="absolute bottom-8 start-[31px] top-8 w-0.5 rounded bg-white/25" />
            {story.map(({ Icon, tone, title, detail, when }, i) => (
              <li key={title} className="login-rise relative flex items-center gap-3.5 rounded-xl bg-white px-3.5 py-3 text-ink shadow-[0_12px_30px_-14px_rgb(0_0_0/0.45)]" style={{ animationDelay: `${150 + i * 260}ms` }}>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${tone}`}><Icon size={17} strokeWidth={2} /></span>
                <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-bold leading-tight">{title}</span><span className="mt-0.5 block truncate text-[13px] text-muted">{detail}</span></span>
                <span className="shrink-0 self-start text-[11.5px] text-slate-400">{when}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="relative hidden text-[12px] text-white/40 lg:block">© {new Date().getFullYear()} Avelon CRM</p>
      </aside>

      <main className="relative flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="seg absolute end-4 top-4 lg:end-8 lg:top-7" role="group" aria-label={tx('שפת הממשק')}>{(['he', 'en'] as Lang[]).map((l) => <button key={l} type="button" data-on={lang === l} onClick={() => setLang(l, true)}>{langName[l]}</button>)}</div>
        <form onSubmit={submit} className="w-full max-w-[420px] space-y-5 rounded-2xl border border-line/70 bg-white p-7 shadow-[0_24px_60px_-28px_rgb(67_81_84/0.45)] sm:p-9">
          <div className="pb-1">
            <h1 className="text-[30px] font-semibold leading-tight text-ink">{needsAccount ? tx('הקמת חשבון חברה') : mode === 'in' ? tx('ברוכים השבים') : tx('פתיחת חשבון לחברה חדשה')}</h1>
            <p className="mt-2 text-[15px] leading-6 text-muted">{needsAccount ? tx('מחובר כ-{0}. נשאר להגדיר את החברה.', session.email) : mode === 'in' ? tx('נכנסים עם המייל והסיסמה שקיבלתם ממנהל המערכת.') : tx('ניהול לידים ומכירות לחברות נדל"ן')}</p>
          </div>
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
                  <input className={`${input} !pe-12`} type={showPw ? 'text' : 'password'} dir="ltr" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? tx('הסתרת הסיסמה') : tx('הצגת הסיסמה')} title={showPw ? tx('הסתרת הסיסמה') : tx('הצגת הסיסמה')} className="absolute end-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:bg-sand">{showPw ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                </span>
              </label>
            </>
          )}
          {error != null && <ErrorNote error={error} />}
          {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{info}</p>}
          <Btn type="submit" variant="primary" className="!h-12 w-full !rounded-md !text-[16px] !font-semibold" disabled={busy}>{busy ? tx('רגע…') : needsAccount ? tx('הקמת החשבון') : mode === 'in' ? tx('כניסה') : tx('הרשמה')}</Btn>
          {needsAccount
            ? <button type="button" className="w-full text-center text-sm text-muted hover:underline" onClick={() => api.signOut()}>{tx('יציאה')}</button>
            : mode === 'up' ? <a href="./" className="block text-center text-sm text-muted hover:underline">{tx('כבר יש לי משתמש: כניסה')}</a>
            : <p className="text-center text-[13px] leading-5 text-muted">{tx('שכחתם סיסמה או שאין לכם משתמש? מנהל המערכת מגדיר אותם בהגדרות, תחת משתמשים.')}</p>}
        </form>
        <a href="?demo=1" className="mt-6 text-sm text-ink-2 hover:underline">{tx('לצפייה בהדגמה עם נתוני דוגמה')}</a>
      </main>
    </div>
  )
}

// שפת הממשק. הטקסטים בקוד כתובים בעברית; באנגלית כל טקסט מוחלף לפי המילון שב-i18n.en.ts.
// השפה נקבעת פעם אחת בטעינה (החלפת שפה מרעננת את הדף), ולכן אפשר לקרוא ל-tx גם ברמת המודול.
import en from './i18n.en'

export type Lang = 'he' | 'en'
const KEY = 'crm.lang'
const PICK = 'crm.lang.pick'   // השפה נבחרה עכשיו במפורש (בקישור או במסך הכניסה) וגוברת על מה ששמור למשתמש
const read = (): Lang => {
  try {
    // קישור עם ?lang=en פותח את המערכת באנגלית (שימושי לשליחה למשתמש חדש)
    const sp = new URLSearchParams(location.search); const u = sp.get('lang')
    if (u === 'en' || u === 'he') {
      localStorage.setItem(KEY, u); sessionStorage.setItem(PICK, '1')
      // מסירים את הפרמטר מהכתובת, כדי שרענון לא יחזיר את השפה שוב ושוב
      sp.delete('lang'); const qs = sp.toString()
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash)
    }
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'he'
  } catch { return 'he' }
}
export const lang: Lang = read()
export const isEn = lang === 'en'
/** לתאריכים ולמספרים: יום/חודש/שנה בשתי השפות */
export const LOCALE = isEn ? 'en-GB' : 'he-IL'
export const langName: Record<Lang, string> = { he: 'עברית', en: 'English' }

if (typeof document !== 'undefined') { document.documentElement.lang = lang; document.documentElement.dir = isEn ? 'ltr' : 'rtl' }

const dict = en as Record<string, string>
const missing = new Set<string>()
if (isEn && typeof window !== 'undefined') (window as unknown as { __i18nMissing: Set<string> }).__i18nMissing = missing

/** טקסט בשפת הממשק. {0},{1} מוחלפים בפרמטרים. תרגום בצורת "יחיד|||רבים" נבחר לפי הפרמטר הראשון. */
export function tx(s: string, ...a: (string | number | null | undefined)[]): string {
  let out = s
  if (isEn) {
    const v = dict[s]
    if (v == null) { if (/[֐-׿]/.test(s)) missing.add(s) }
    else if (v.includes('|||')) { const [one, many] = v.split('|||'); out = Number(a[0]) === 1 ? one : many }
    else out = v
  }
  return a.length ? out.replace(/\{(\d)\}/g, (_, i) => String(a[Number(i)] ?? '')) : out
}
/** טקסט שהגיע מהנתונים (נושא משימה שהמערכת יצרה, סיבה מהשרת): מתורגם רק אם הוא טקסט מערכת מוכר */
export const txData = (s?: string | null): string => (s && isEn && dict[s] != null ? dict[s] : s ?? '')

export const langPicked = (): boolean => { try { return sessionStorage.getItem(PICK) === '1' } catch { return false } }
export const clearLangPick = () => { try { sessionStorage.removeItem(PICK) } catch { /* אין אחסון */ } }

/** שומר את השפה במכשיר ומרענן. מחזיר false אם אין שינוי. pick=true: בחירה מפורשת של המשתמש, שתישמר לו אחרי הכניסה */
export function setLang(l: Lang, pick = false): boolean {
  if (l === lang) return false
  try { localStorage.setItem(KEY, l); if (pick) sessionStorage.setItem(PICK, '1') } catch { return false }
  location.reload()
  return true
}

// נושאי פעולות שהמערכת מזהה לפיהם (דוחות, ציון ליד, אוטומציות). נשמרים בעברית בכל שפה ומתורגמים בתצוגה
export const SUBJ_NO_ANSWER = 'אין מענה'
export const SUBJ_INCOMING = 'שיחה נכנסת'

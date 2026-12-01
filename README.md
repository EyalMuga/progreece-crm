# CRM נדל"ן — תחליף Bmby

המערכת לפי מסמך האפיון, בלי אינטגרציות חיצוניות: לידים, מתעניינים, כרטיס מתעניין, יומן, סדר יום, מרכז שליטה, הזדמנויות מכירה ומלאי, דוחות והגדרות.

## מה יש כאן

| נתיב | תוכן |
| --- | --- |
| `supabase/migrations/0001_schema.sql` | כל הטבלאות מהאפיון, הרשאות RLS לפי חשבון ותפקיד, לוג שינויים, חיפוש, קליטת ליד (`ingest_lead`), הזמנת משתמשים, נתוני ברירת מחדל של פרו גריס |
| `src/` | אפליקציית React + TypeScript + Vite + Tailwind, עברית RTL, מותאמת לנייד |
| `src/lib/supabaseApi.ts` | שכבת הנתונים מול Supabase |
| `src/lib/demoApi.ts` | אותה שכבה עם נתוני דוגמה בזיכרון (מצב הדגמה) |
| `tests/` | בדיקות סכמה והרשאות מול Postgres מקומי |

## הרצה

```bash
npm install
npm run dev          # בלי .env => מצב הדגמה עם נתוני דוגמה
npm run build:demo   # קובץ HTML יחיד להדגמה (dist-demo/index.html)
npm run test:db      # בדיקות בסיס נתונים (דורש Postgres מקומי, מריץ כ-root)
```

## מצב נוכחי

האתר ב-Vercel מחובר לפרויקט Supabase `muga stick` (`tsfssjnamyzrgbqvjrds`), לצד שתי טבלאות ה-stick שנשארו כמו שהן. הפונקציות `leads` ו-`ai-summary` פרוסות. להדגמה עם נתוני דוגמה: להוסיף `?demo=1` לכתובת.

סודות שצריך להגדיר בפרויקט (Edge Functions ← Secrets): `ANTHROPIC_API_KEY` לתקציר AI, `FB_PAGE_ACCESS_TOKEN` ו-`FB_APP_SECRET` לפייסבוק.

## חיבור ל-Supabase אחר

1. פרויקט Supabase חדש (מומלץ אזור eu-central-1).
2. להריץ את `supabase/migrations/0001_schema.sql` (SQL Editor או `supabase db push`).
3. להעתיק `.env.example` ל-`.env` ולמלא `VITE_SUPABASE_URL` ו-`VITE_SUPABASE_ANON_KEY`.
4. `npm run build` ולפרוס את `dist/` (Vercel או כל אירוח סטטי).
5. המשתמש הראשון נרשם, מקים את החברה והופך לאדמין. שאר המשתמשים מוזמנים מ"הגדרות ← משתמשים" ונרשמים עם אותו מייל.

אם המערכת רק לפרו גריס: אחרי הקמת החשבון לכבות הרשמה חופשית ב-Supabase Auth, אחרת כל מי שנרשם יכול לפתוח חשבון חברה משלו (מבודד לגמרי, אבל מיותר). להשאיר אימות מייל פעיל: הזמנה ממומשת רק ממייל מאומת.

## קישור לקליטת לידים (כולל פייסבוק)

1. `supabase functions deploy leads --no-verify-jwt`
2. לפייסבוק: `supabase secrets set FB_PAGE_ACCESS_TOKEN=... FB_APP_SECRET=...`
3. באפליקציה: הגדרות ← מרכז ממשקים ← יצירת קישור. הכתובת: `{SUPABASE_URL}/functions/v1/leads?key=lk_...`
4. פייסבוק: Webhooks ← Page ← `leadgen`, Callback URL = הקישור, Verify token = המפתח.

הפונקציה (`supabase/functions/leads/index.ts`) עוד לא רצה מול פייסבוק אמיתי. הלוגיקה שמאחוריה (`ingest_lead_by_key`: מפתח, זיהוי כפילות, סבב נציגים, משימה אוטומטית) נבדקת ב-`tests/`.

## מה נבדק ומה לא

- הסכמה, ה-RLS, קליטת הלידים, זיהוי כפילויות, הלוג וההזמנות נבדקו מול Postgres 16 מקומי (`tests/01_rls_and_logic.sql`).
- המסכים נבדקו בדפדפן (דסקטופ ונייד) במצב הדגמה.
- `supabaseApi.ts` עובר בדיקת טיפוסים אבל עוד לא רץ מול פרויקט Supabase אמיתי. זו הבדיקה הראשונה אחרי החיבור.

## מה עוד לא נבנה

הרשימה המלאה, מול מסמך האפיון ומול צילומי המסך של Bmby, נמצאת ב-`PARITY.md`.

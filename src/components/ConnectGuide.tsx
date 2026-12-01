import { tx } from '../lib/i18n'
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

const PLACEHOLDER = tx('https://…/functions/v1/leads?key=הקישור_שלכם')

function Code({ code }: { code: string }) {
  const [ok, setOk] = useState(false)
  return (
    <div className="relative">
      <pre dir="ltr" className="max-h-80 overflow-auto rounded-[3px] bg-[#1e2a32] p-3 pt-9 text-left font-mono text-[11.5px] leading-relaxed text-[#e6edf3]"><code>{code}</code></pre>
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(code).then(() => { setOk(true); setTimeout(() => setOk(false), 1500) }) }}
        className="absolute end-2 top-2 inline-flex items-center gap-1 rounded-[3px] bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20">{ok ? <Check size={12} /> : <Copy size={12} />}{ok ? tx('הועתק') : tx('העתקה')}</button>
    </div>
  )
}
const Steps = ({ items }: { items: React.ReactNode[] }) => <ol className="list-decimal space-y-1 ps-5 text-[13px] text-[#3a454e]">{items.map((x, i) => <li key={i}>{x}</li>)}</ol>
const Url = ({ url }: { url: string }) => <span dir="ltr" className="break-all rounded bg-[#eef0f6] px-1 font-mono text-[11.5px]">{url}</span>

/** מדריך חיבור: איך שולחים לידים מכל מקור ישירות ל-CRM, במקביל לבמבי */
export default function ConnectGuide({ url, project }: { url?: string | null; project?: string }) {
  const u = url || PLACEHOLDER
  const [tab, setTab] = useState('site')
  const projJs = project ? `project: '${project}', ` : ''

  const siteScript = tx('<!-- CRM: שולח כל טופס לידים באתר גם ל-CRM. לא משנה ולא עוצר את השליחה הקיימת (במבי וכו\') -->\n<script>\n(function () {\n  var CRM = \'{0}\';\n  var PROJECT = \'{1}\';   // שם הפרויקט ב-CRM (לא חובה)\n  var keys = [\'utm_source\',\'utm_medium\',\'utm_campaign\',\'utm_content\',\'utm_term\',\'gclid\',\'fbclid\'];\n  var q = new URLSearchParams(location.search), utm = {};\n  keys.forEach(function (k) {            // שומרים את ה-UTM גם אם הגולש עבר עמוד\n    var v = q.get(k) || sessionStorage.getItem(\'crm_\' + k);\n    if (v) { utm[k] = v; sessionStorage.setItem(\'crm_\' + k, v); }\n  });\n  document.addEventListener(\'submit\', function (e) {\n    var f = e.target; if (!f || f.tagName !== \'FORM\') return;\n    var d = new URLSearchParams();\n    new FormData(f).forEach(function (v, k) { if (typeof v === \'string\' && v) d.append(k, v); });\n    if (!/phone|tel|mail|טלפון|נייד|מייל/i.test(Array.from(d.keys()).join(\' \'))) return; // רק טפסי לידים\n    Object.keys(utm).forEach(function (k) { d.set(k, utm[k]); });\n    if (PROJECT) d.set(\'project\', PROJECT);\n    if (!d.get(\'media\')) d.set(\'media\', utm.utm_source || \'Website\');\n    d.set(\'page_url\', location.href); d.set(\'referrer\', document.referrer);\n    fetch(CRM, { method: \'POST\', body: d, keepalive: true }).catch(function () {});\n  }, true);\n})();\n</script>', u, project ?? '')

  const fetchCode = tx('// בתוך פונקציית השליחה של הטופס (React / Base44 / כל אתר), אחרי השליחה הקיימת:\nconst q = new URLSearchParams(window.location.search)\nawait fetch(\'{0}\', {\n  method: \'POST\',\n  body: new URLSearchParams({\n    name: form.name,\n    phone: form.phone,\n    email: form.email ?? \'\',\n    {1}media: q.get(\'utm_source\') || \'Website\',\n    utm_source: q.get(\'utm_source\') ?? \'\', utm_medium: q.get(\'utm_medium\') ?? \'\',\n    utm_campaign: q.get(\'utm_campaign\') ?? \'\', utm_content: q.get(\'utm_content\') ?? \'\',\n    gclid: q.get(\'gclid\') ?? \'\', fbclid: q.get(\'fbclid\') ?? \'\',\n    page_url: window.location.href,\n    // כל שדה נוסף (תקציב, אזור, מתי לרכוש...) נשמר כתשובה לשאלת סינון:\n    \'מה התקציב?\': form.budget ?? \'\',\n  }),\n}).catch(() => {})   // תקלה בשליחה ל-CRM לא תפריע לגולש', u, projJs)

  const htmlForm = tx('<!-- טופס HTML פשוט בלי JavaScript: אחרי השליחה הגולש עובר לעמוד התודה -->\n<form method="POST" action="{0}&redirect=https://YOUR-SITE.co.il/thanks">\n  <input name="name" placeholder="שם מלא" required>\n  <input name="phone" type="tel" placeholder="טלפון" required>\n  <input name="email" type="email" placeholder="מייל">\n  <select name="מה התקציב?"><option>עד 150 אלף €</option><option>150–250 אלף €</option><option>מעל 250 אלף €</option></select>\n  <input type="hidden" name="media" value="Website">{1}\n  <button>שליחה</button>\n</form>', u, project ? `\n  <input type="hidden" name="project" value="${project}">` : '')

  const jsonExample = tx('POST {0}\nContent-Type: application/json\n\n{\n  "name": "דנה כהן",\n  "phone": "052-1234567",\n  "email": "dana@example.com",\n  "media": "WhatsApp bot",{1}\n  "content": "מחפשת דירה מניבה בסלוניקי",\n  "utm_source": "noa",\n  "מה התקציב?": "200 אלף €"\n}', u, project ? `\n  "project": "${project}",` : '')

  const tabs: [string, string][] = [['site', tx('אתר / דף נחיתה')], ['wp', 'WordPress'], ['code', tx('Base44 / קוד')], ['fb', tx('פייסבוק ואינסטגרם')], ['google', 'Google Ads'], ['zap', 'Zapier / Make'], ['sign', tx('חתימה דיגיטלית')], ['api', tx('בוט / API')]]
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-line bg-[#f5f6f8] px-4 py-2.5">
        <h3 className="text-[1.05rem] font-semibold text-[#2f3a43]">{tx('מדריך חיבור: לידים ישירות ל-CRM')}{project ? ` (${project})` : ''}</h3>
        <p className="mt-0.5 text-xs text-[#5b6770]">{tx('כל השיטות כאן עובדות')} <b>{tx('במקביל לבמבי')}</b>{tx(': מוסיפים את ה-CRM כיעד נוסף, בלי לגעת בחיבור הקיים. כשתחליטו לעזוב את במבי, פשוט מנתקים אותו שם.')}{!url && tx(' הקוד כאן עם קישור לדוגמה. אחרי "יצירת קישור" הוא מתמלא בקישור האמיתי.')}</p>
      </div>
      <div className="flex overflow-x-auto border-b border-line" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === k ? 'border-brand font-semibold text-brand' : 'border-transparent text-[#5b6770] hover:text-[#333c44]'}`}>{l}</button>)}
      </div>
      <div className="space-y-3 p-4">
        {tab === 'site' && <>
          <Steps items={[
            <>{tx('מדביקים את הקוד לפני')} <span dir="ltr">&lt;/body&gt;</span> {tx('בכל עמוד שיש בו טופס (או פעם אחת בתבנית האתר / Google Tag Manager).')}</>,
            tx('כל טופס עם טלפון או מייל נשלח גם ל-CRM, עם UTM, gclid/fbclid וכתובת העמוד. הטופס ממשיך לשלוח לבמבי כרגיל.'),
            tx('שדות שאינם שם/טלפון/מייל (תקציב, אזור, מתי לרכוש) נשמרים כתשובות לשאלות הסינון, לפי שם השדה.'),
          ]} />
          <Code code={siteScript} />
          <p className="text-xs text-slate-500">{tx('בלי JavaScript בכלל? טופס HTML שנשלח ישר ל-CRM ומעביר לעמוד תודה:')}</p>
          <Code code={htmlForm} />
        </>}
        {tab === 'wp' && <>
          <p className="text-sm font-semibold text-[#333c44]">Elementor Pro</p>
          <Steps items={[
            tx('עורכים את הטופס ← Actions After Submit ← מוסיפים Webhook (בלי להוריד את הפעולה הקיימת של במבי).'),
            <>{tx('בלשונית Webhook מדביקים את הקישור:')} <Url url={u} /></>,
            tx('שומרים ושולחים טופס בדיקה. שמות השדות בעברית או באנגלית (שם, טלפון, מייל / name, phone, email) מזוהים לבד.'),
          ]} />
          <p className="text-sm font-semibold text-[#333c44]">Contact Form 7 / WPForms / Gravity Forms</p>
          <Steps items={[
            tx('הדרך הקלה: מתקינים את התוסף WPCode, ומדביקים ב-Footer את הקוד מלשונית "אתר / דף נחיתה".'),
            tx('או עם תוסף Webhook לטופס (למשל "CF7 to Webhook" או ה-Webhooks של WPForms/Gravity) ומדביקים את אותו קישור.'),
          ]} />
        </>}
        {tab === 'code' && <>
          <Steps items={[
            tx('באתרי Base44 (Kristalli 4, New Sozopoli, Porfira 5 וכו׳) או React: מוסיפים את הקריאה הזו בפונקציה ששולחת את הטופס, אחרי השליחה הקיימת.'),
            tx('אפשר גם להדביק את הקוד מלשונית "אתר / דף נחיתה" ב-index.html של האתר, והוא יתפוס את כל הטפסים לבד.'),
          ]} />
          <Code code={fetchCode} />
        </>}
        {tab === 'fb' && <>
          <p className="text-sm font-semibold text-[#333c44]">Zapier</p>
          <Steps items={[
            tx('טריגר: Facebook Lead Ads ← New Lead. בוחרים את העמוד ואת הטופס, או "כל הטפסים". אם כבר יש זאפ שמעביר לידים למערכת אחרת, מוסיפים לו צעד ולא בונים חדש.'),
            <>{tx('פעולה: Webhooks by Zapier ← POST. ב-URL מדביקים')} <Url url={u} />, Payload Type: Form.</>,
            tx('ב-Data ממפים: name ← Full Name, phone ← Phone Number, email ← Email, media ← facebook, campaign ← Campaign Name, ad_group ← Adset Name, ad ← Ad Name. לכל שאלת סינון מוסיפים שורה עם נוסח השאלה.'),
            tx('לוחצים Test ורואים את הליד בטבלת הלידים. אחר כך Publish.'),
          ]} />
          <p className="text-sm font-semibold text-[#333c44]">Make</p>
          <Steps items={[
            tx('מודול ראשון: Facebook Lead Ads ← New Lead. מחברים את חשבון הפייסבוק ובוחרים עמוד וטופס.'),
            <>{tx('מודול שני: HTTP ← Make a request. URL:')} <Url url={u} />, Method: POST, Body type: Application/x-www-form-urlencoded.</>,
            tx('בשדות: name, phone, email מהליד, media עם הערך facebook, ו-campaign, ad_group, ad משמות הקמפיין, הסדרה והמודעה. לכל שאלת סינון מוסיפים שדה עם נוסח השאלה.'),
            tx('מריצים Run once עם ליד בדיקה, ואז מפעילים את התרחיש (Scheduling: Immediately).'),
          ]} />
          <p className="text-xs text-[#5b6770]">{tx('חיבור ישיר בלי Zapier או Make: הכפתור "התחברות עם פייסבוק" שמעל. הוא שומר גם את המודעה עצמה (תמונה, טקסט, קישור).')}</p>
        </>}
        {tab === 'google' && <>
          <Steps items={[
            tx('ב-Google Ads: הנכס של טופס הלידים (Lead form asset) ← Export leads ← Webhook integration.'),
            <>Webhook URL: <Url url={u} /></>,
            tx('Key: כל מחרוזת (הקישור עצמו כבר מאובטח). לוחצים "Send test data" ורואים את הליד בטבלה.'),
            tx('השם, הטלפון, המייל, שאלות הסינון וה-gclid נקלטים לבד, עם מקור Google.'),
          ]} />
        </>}
        {tab === 'zap' && <>
          <Steps items={[
            tx('בכל זאפ / תרחיש קיים (טופס אתר, Typeform, Google Sheets, Monday...) מוסיפים צעד אחרון: Webhooks by Zapier ← POST (ב-Make: HTTP ← Make a request).'),
            <>URL: <Url url={u} />{tx(', Payload Type: Form או JSON.')}</>,
            tx('שדות: name, phone, email, media, project, campaign, content, utm_source... וכל שאלה נוספת בשם שלה.'),
          ]} />
        </>}
        {tab === 'sign' && <>
          <Steps items={[
            <>{tx('ב-Sign-IL (חבילת Pro) ← הגדרות ← Webhooks, מוסיפים את הכתובת:')} <Url url={u.replace('/functions/v1/leads', '/functions/v1/sign')} /></>,
            tx('בוחרים את האירועים: מסמך נשלח, נצפה, נחתם, נדחה.'),
            tx('כשלקוח חותם, המסמך מתעדכן ל"נחתם" בלשונית "מסמכי מתעניין" שבתיק הלקוח, ונוספת שורה בציר הזמן שלו. הלקוח מזוהה לפי הטלפון או המייל של החותם.'),
            tx('זו אותה כתובת של הממשק, עם sign במקום leads. המפתח נשאר אותו מפתח.'),
          ]} />
        </>}
        {tab === 'api' && <>
          <Steps items={[
            tx('לבוט "נועה", לאפליקציית 25/7 או לכל מערכת: שולחים POST עם JSON או טופס רגיל.'),
            tx('חובה טלפון או מייל. מתעניין קיים מזוהה לפי טלפון/מייל ונפתח לו ליד חוזר. idempotency_key מונע כפילויות אם שולחים שוב.'),
          ]} />
          <Code code={jsonExample} />
        </>}
        <details className="text-xs text-[#5b6770]">
          <summary className="cursor-pointer font-semibold">{tx('כל השדות שהקישור מבין')}</summary>
          <p dir="ltr" className="mt-1.5 text-left font-mono">name / first_name / last_name, phone, email, city, content, media, project, campaign, ad_group, ad, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, campaign_id, adgroup_id, ad_id, rep_id, idempotency_key, page_url</p>
          <p className="mt-1">{tx('גם שמות בעברית (שם, שם מלא, טלפון, נייד, מייל, עיר, הודעה) ושמות של Elementor / Contact Form 7 / Google Ads מזוהים. כל שדה אחר נשמר כתשובה לשאלת סינון ומוצג בחלון "מקור הליד".')}</p>
        </details>
      </div>
    </div>
  )
}

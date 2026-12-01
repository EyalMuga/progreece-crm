import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

const PLACEHOLDER = 'https://…/functions/v1/leads?key=הקישור_שלכם'

function Code({ code }: { code: string }) {
  const [ok, setOk] = useState(false)
  return (
    <div className="relative">
      <pre dir="ltr" className="max-h-80 overflow-auto rounded-[3px] bg-[#1e2a32] p-3 pr-3 pt-9 text-left font-mono text-[11.5px] leading-relaxed text-[#e6edf3]"><code>{code}</code></pre>
      <button type="button" onClick={() => { void navigator.clipboard?.writeText(code).then(() => { setOk(true); setTimeout(() => setOk(false), 1500) }) }}
        className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-[3px] bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20">{ok ? <Check size={12} /> : <Copy size={12} />}{ok ? 'הועתק' : 'העתקה'}</button>
    </div>
  )
}
const Steps = ({ items }: { items: React.ReactNode[] }) => <ol className="list-decimal space-y-1 pr-5 text-[13px] text-[#3a454e]">{items.map((x, i) => <li key={i}>{x}</li>)}</ol>
const Url = ({ url }: { url: string }) => <span dir="ltr" className="break-all rounded bg-[#eef0f6] px-1 font-mono text-[11.5px]">{url}</span>

/** מדריך חיבור: איך שולחים לידים מכל מקור ישירות ל-CRM, במקביל לבמבי */
export default function ConnectGuide({ url, project }: { url?: string | null; project?: string }) {
  const u = url || PLACEHOLDER
  const [tab, setTab] = useState('site')
  const projJs = project ? `project: '${project}', ` : ''

  const siteScript = `<!-- CRM: שולח כל טופס לידים באתר גם ל-CRM. לא משנה ולא עוצר את השליחה הקיימת (במבי וכו') -->
<script>
(function () {
  var CRM = '${u}';
  var PROJECT = '${project ?? ''}';   // שם הפרויקט ב-CRM (לא חובה)
  var keys = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','gclid','fbclid'];
  var q = new URLSearchParams(location.search), utm = {};
  keys.forEach(function (k) {            // שומרים את ה-UTM גם אם הגולש עבר עמוד
    var v = q.get(k) || sessionStorage.getItem('crm_' + k);
    if (v) { utm[k] = v; sessionStorage.setItem('crm_' + k, v); }
  });
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || f.tagName !== 'FORM') return;
    var d = new URLSearchParams();
    new FormData(f).forEach(function (v, k) { if (typeof v === 'string' && v) d.append(k, v); });
    if (!/phone|tel|mail|טלפון|נייד|מייל/i.test(Array.from(d.keys()).join(' '))) return; // רק טפסי לידים
    Object.keys(utm).forEach(function (k) { d.set(k, utm[k]); });
    if (PROJECT) d.set('project', PROJECT);
    if (!d.get('media')) d.set('media', utm.utm_source || 'Website');
    d.set('page_url', location.href); d.set('referrer', document.referrer);
    fetch(CRM, { method: 'POST', body: d, keepalive: true }).catch(function () {});
  }, true);
})();
</script>`

  const fetchCode = `// בתוך פונקציית השליחה של הטופס (React / Base44 / כל אתר), אחרי השליחה הקיימת:
const q = new URLSearchParams(window.location.search)
await fetch('${u}', {
  method: 'POST',
  body: new URLSearchParams({
    name: form.name,
    phone: form.phone,
    email: form.email ?? '',
    ${projJs}media: q.get('utm_source') || 'Website',
    utm_source: q.get('utm_source') ?? '', utm_medium: q.get('utm_medium') ?? '',
    utm_campaign: q.get('utm_campaign') ?? '', utm_content: q.get('utm_content') ?? '',
    gclid: q.get('gclid') ?? '', fbclid: q.get('fbclid') ?? '',
    page_url: window.location.href,
    // כל שדה נוסף (תקציב, אזור, מתי לרכוש...) נשמר כתשובה לשאלת סינון:
    'מה התקציב?': form.budget ?? '',
  }),
}).catch(() => {})   // תקלה בשליחה ל-CRM לא תפריע לגולש`

  const htmlForm = `<!-- טופס HTML פשוט בלי JavaScript: אחרי השליחה הגולש עובר לעמוד התודה -->
<form method="POST" action="${u}&redirect=https://YOUR-SITE.co.il/thanks">
  <input name="name" placeholder="שם מלא" required>
  <input name="phone" type="tel" placeholder="טלפון" required>
  <input name="email" type="email" placeholder="מייל">
  <select name="מה התקציב?"><option>עד 150 אלף €</option><option>150–250 אלף €</option><option>מעל 250 אלף €</option></select>
  <input type="hidden" name="media" value="Website">${project ? `\n  <input type="hidden" name="project" value="${project}">` : ''}
  <button>שליחה</button>
</form>`

  const jsonExample = `POST ${u}
Content-Type: application/json

{
  "name": "דנה כהן",
  "phone": "052-1234567",
  "email": "dana@example.com",
  "media": "WhatsApp bot",${project ? `\n  "project": "${project}",` : ''}
  "content": "מחפשת דירה מניבה בסלוניקי",
  "utm_source": "noa",
  "מה התקציב?": "200 אלף €"
}`

  const tabs: [string, string][] = [['site', 'אתר / דף נחיתה'], ['wp', 'WordPress'], ['code', 'Base44 / קוד'], ['fb', 'פייסבוק ואינסטגרם'], ['google', 'Google Ads'], ['zap', 'Zapier / Make'], ['sign', 'חתימה דיגיטלית'], ['api', 'בוט / API']]
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-line bg-[#f5f6f8] px-4 py-2.5">
        <h3 className="text-[1.05rem] font-semibold text-[#2f3a43]">מדריך חיבור: לידים ישירות ל-CRM{project ? ` (${project})` : ''}</h3>
        <p className="mt-0.5 text-xs text-[#5b6770]">כל השיטות כאן עובדות <b>במקביל לבמבי</b>: מוסיפים את ה-CRM כיעד נוסף, בלי לגעת בחיבור הקיים. כשתחליטו לעזוב את במבי, פשוט מנתקים אותו שם.{!url && ' הקוד כאן עם קישור לדוגמה. אחרי "יצירת קישור" הוא מתמלא בקישור האמיתי.'}</p>
      </div>
      <div className="flex overflow-x-auto border-b border-line" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === k ? 'border-brand font-semibold text-brand' : 'border-transparent text-[#5b6770] hover:text-[#333c44]'}`}>{l}</button>)}
      </div>
      <div className="space-y-3 p-4">
        {tab === 'site' && <>
          <Steps items={[
            <>מדביקים את הקוד לפני <span dir="ltr">&lt;/body&gt;</span> בכל עמוד שיש בו טופס (או פעם אחת בתבנית האתר / Google Tag Manager).</>,
            'כל טופס עם טלפון או מייל נשלח גם ל-CRM, עם UTM, gclid/fbclid וכתובת העמוד. הטופס ממשיך לשלוח לבמבי כרגיל.',
            'שדות שאינם שם/טלפון/מייל (תקציב, אזור, מתי לרכוש) נשמרים כתשובות לשאלות הסינון, לפי שם השדה.',
          ]} />
          <Code code={siteScript} />
          <p className="text-xs text-slate-500">בלי JavaScript בכלל? טופס HTML שנשלח ישר ל-CRM ומעביר לעמוד תודה:</p>
          <Code code={htmlForm} />
        </>}
        {tab === 'wp' && <>
          <p className="text-sm font-semibold text-[#333c44]">Elementor Pro</p>
          <Steps items={[
            'עורכים את הטופס ← Actions After Submit ← מוסיפים Webhook (בלי להוריד את הפעולה הקיימת של במבי).',
            <>בלשונית Webhook מדביקים את הקישור: <Url url={u} /></>,
            'שומרים ושולחים טופס בדיקה. שמות השדות בעברית או באנגלית (שם, טלפון, מייל / name, phone, email) מזוהים לבד.',
          ]} />
          <p className="text-sm font-semibold text-[#333c44]">Contact Form 7 / WPForms / Gravity Forms</p>
          <Steps items={[
            'הדרך הקלה: מתקינים את התוסף WPCode, ומדביקים ב-Footer את הקוד מלשונית "אתר / דף נחיתה".',
            'או עם תוסף Webhook לטופס (למשל "CF7 to Webhook" או ה-Webhooks של WPForms/Gravity) ומדביקים את אותו קישור.',
          ]} />
        </>}
        {tab === 'code' && <>
          <Steps items={[
            'באתרי Base44 (Kristalli 4, New Sozopoli, Porfira 5 וכו׳) או React: מוסיפים את הקריאה הזו בפונקציה ששולחת את הטופס, אחרי השליחה הקיימת.',
            'אפשר גם להדביק את הקוד מלשונית "אתר / דף נחיתה" ב-index.html של האתר, והוא יתפוס את כל הטפסים לבד.',
          ]} />
          <Code code={fetchCode} />
        </>}
        {tab === 'fb' && <>
          <p className="text-sm font-semibold text-[#333c44]">Zapier</p>
          <Steps items={[
            'טריגר: Facebook Lead Ads ← New Lead. בוחרים את העמוד ואת הטופס, או "כל הטפסים". אם כבר יש זאפ שמעביר לידים למערכת אחרת, מוסיפים לו צעד ולא בונים חדש.',
            <>פעולה: Webhooks by Zapier ← POST. ב-URL מדביקים <Url url={u} />, Payload Type: Form.</>,
            'ב-Data ממפים: name ← Full Name, phone ← Phone Number, email ← Email, media ← facebook, campaign ← Campaign Name, ad_group ← Adset Name, ad ← Ad Name. לכל שאלת סינון מוסיפים שורה עם נוסח השאלה.',
            'לוחצים Test ורואים את הליד בטבלת הלידים. אחר כך Publish.',
          ]} />
          <p className="text-sm font-semibold text-[#333c44]">Make</p>
          <Steps items={[
            'מודול ראשון: Facebook Lead Ads ← New Lead. מחברים את חשבון הפייסבוק ובוחרים עמוד וטופס.',
            <>מודול שני: HTTP ← Make a request. URL: <Url url={u} />, Method: POST, Body type: Application/x-www-form-urlencoded.</>,
            'בשדות: name, phone, email מהליד, media עם הערך facebook, ו-campaign, ad_group, ad משמות הקמפיין, הסדרה והמודעה. לכל שאלת סינון מוסיפים שדה עם נוסח השאלה.',
            'מריצים Run once עם ליד בדיקה, ואז מפעילים את התרחיש (Scheduling: Immediately).',
          ]} />
          <p className="text-xs text-[#5b6770]">חיבור ישיר בלי Zapier או Make: הכפתור "התחברות עם פייסבוק" שמעל. הוא שומר גם את המודעה עצמה (תמונה, טקסט, קישור).</p>
        </>}
        {tab === 'google' && <>
          <Steps items={[
            'ב-Google Ads: הנכס של טופס הלידים (Lead form asset) ← Export leads ← Webhook integration.',
            <>Webhook URL: <Url url={u} /></>,
            'Key: כל מחרוזת (הקישור עצמו כבר מאובטח). לוחצים "Send test data" ורואים את הליד בטבלה.',
            'השם, הטלפון, המייל, שאלות הסינון וה-gclid נקלטים לבד, עם מקור Google.',
          ]} />
        </>}
        {tab === 'zap' && <>
          <Steps items={[
            'בכל זאפ / תרחיש קיים (טופס אתר, Typeform, Google Sheets, Monday...) מוסיפים צעד אחרון: Webhooks by Zapier ← POST (ב-Make: HTTP ← Make a request).',
            <>URL: <Url url={u} />, Payload Type: Form או JSON.</>,
            'שדות: name, phone, email, media, project, campaign, content, utm_source... וכל שאלה נוספת בשם שלה.',
          ]} />
        </>}
        {tab === 'sign' && <>
          <Steps items={[
            <>ב-Sign-IL (חבילת Pro) ← הגדרות ← Webhooks, מוסיפים את הכתובת: <Url url={u.replace('/functions/v1/leads', '/functions/v1/sign')} /></>,
            'בוחרים את האירועים: מסמך נשלח, נצפה, נחתם, נדחה.',
            'כשלקוח חותם, המסמך מתעדכן ל"נחתם" בלשונית "מסמכי מתעניין" שבתיק הלקוח, ונוספת שורה בציר הזמן שלו. הלקוח מזוהה לפי הטלפון או המייל של החותם.',
            'זו אותה כתובת של הממשק, עם sign במקום leads. המפתח נשאר אותו מפתח.',
          ]} />
        </>}
        {tab === 'api' && <>
          <Steps items={[
            'לבוט "נועה", לאפליקציית 25/7 או לכל מערכת: שולחים POST עם JSON או טופס רגיל.',
            'חובה טלפון או מייל. מתעניין קיים מזוהה לפי טלפון/מייל ונפתח לו ליד חוזר. idempotency_key מונע כפילויות אם שולחים שוב.',
          ]} />
          <Code code={jsonExample} />
        </>}
        <details className="text-xs text-[#5b6770]">
          <summary className="cursor-pointer font-semibold">כל השדות שהקישור מבין</summary>
          <p dir="ltr" className="mt-1.5 text-left font-mono">name / first_name / last_name, phone, email, city, content, media, project, campaign, ad_group, ad, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, campaign_id, adgroup_id, ad_id, rep_id, idempotency_key, page_url</p>
          <p className="mt-1">גם שמות בעברית (שם, שם מלא, טלפון, נייד, מייל, עיר, הודעה) ושמות של Elementor / Contact Form 7 / Google Ads מזוהים. כל שדה אחר נשמר כתשובה לשאלת סינון ומוצג בחלון "מקור הליד".</p>
        </details>
      </div>
    </div>
  )
}

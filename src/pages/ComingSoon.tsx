import { tx } from '../lib/i18n'
import { useParams } from 'react-router-dom'
import { Empty } from '../components/ui'

const info: Record<string, [string, string]> = {
  sales: [tx('הזדמנויות מכירה, פייפליין ומלאי דירות'), tx('שלב 3 באפיון. הטבלאות כבר קיימות בבסיס הנתונים.')],
  reports: [tx('דוחות ומרכז שליטה'), tx('שלב 5 באפיון.')],
  inbox: [tx('וואטסאפ, SMS, דואר ודיוור'), tx('שלב 4 באפיון. ייבנה יחד עם האינטגרציות.')],
  telephony: [tx('טלפוניה: מרכז שליטה, יומן שיחות, חייגן'), tx('דורש חיבור למרכזיה. ייבנה עם האינטגרציות.')],
  whatsapp: [tx('תיבת וואטסאפ ו-SMS'), tx('דורש חיבור WhatsApp Business וספק SMS. בינתיים אפשר לשלוח הודעה מוכנה מכרטיס המתעניין.')],
  help: [tx('עזרה'), tx('מדריך שימוש ייכתב כשהמערכת תתייצב. בינתיים: Ctrl+K לחיפוש, כפתור "חדש" להוספה מכל מסך.')],
  mail: [tx('דואר'), tx('דורש חיבור לתיבת המייל. ייבנה עם האינטגרציות.')],
  mailing: [tx('דיוור ישיר'), tx('דורש חיבור לספק הדיוור (InforU). ייבנה עם האינטגרציות.')],
}
export default function ComingSoon() {
  const { what = '' } = useParams()
  const [title, hint] = info[what] ?? [tx('בקרוב'), '']
  return <div className="card m-4"><Empty title={title} hint={tx('עוד לא נבנה. {0}', hint)} /></div>
}

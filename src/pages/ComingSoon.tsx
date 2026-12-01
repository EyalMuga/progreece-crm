import { useParams } from 'react-router-dom'
import { Empty } from '../components/ui'

const info: Record<string, [string, string]> = {
  sales: ['הזדמנויות מכירה, פייפליין ומלאי דירות', 'שלב 3 באפיון. הטבלאות כבר קיימות בבסיס הנתונים.'],
  reports: ['דוחות ומרכז שליטה', 'שלב 5 באפיון.'],
  inbox: ['וואטסאפ, SMS, דואר ודיוור', 'שלב 4 באפיון. ייבנה יחד עם האינטגרציות.'],
  telephony: ['טלפוניה: מרכז שליטה, יומן שיחות, חייגן', 'דורש חיבור למרכזיה. ייבנה עם האינטגרציות.'],
  whatsapp: ['תיבת וואטסאפ ו-SMS', 'דורש חיבור WhatsApp Business וספק SMS. בינתיים אפשר לשלוח הודעה מוכנה מכרטיס המתעניין.'],
  help: ['עזרה', 'מדריך שימוש ייכתב כשהמערכת תתייצב. בינתיים: Ctrl+K לחיפוש, כפתור "חדש" להוספה מכל מסך.'],
  mail: ['דואר', 'דורש חיבור לתיבת המייל. ייבנה עם האינטגרציות.'],
  mailing: ['דיוור ישיר', 'דורש חיבור לספק הדיוור (InforU). ייבנה עם האינטגרציות.'],
}
export default function ComingSoon() {
  const { what = '' } = useParams()
  const [title, hint] = info[what] ?? ['בקרוב', '']
  return <div className="card m-4"><Empty title={title} hint={`עוד לא נבנה. ${hint}`} /></div>
}

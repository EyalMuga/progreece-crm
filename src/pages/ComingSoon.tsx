import { useParams } from 'react-router-dom'
import { Empty } from '../components/ui'

const info: Record<string, [string, string]> = {
  sales: ['הזדמנויות מכירה, פייפליין ומלאי דירות', 'שלב 3 באפיון. הטבלאות כבר קיימות בבסיס הנתונים.'],
  reports: ['דוחות ומרכז שליטה', 'שלב 5 באפיון.'],
  inbox: ['וואטסאפ, SMS, דואר ודיוור', 'שלב 4 באפיון. ייבנה יחד עם האינטגרציות.'],
  telephony: ['טלפוניה וחייגן', 'שלב 6 באפיון.'],
}
export default function ComingSoon() {
  const { what = '' } = useParams()
  const [title, hint] = info[what] ?? ['בקרוב', '']
  return <div className="card m-4"><Empty title={title} hint={`עוד לא נבנה. ${hint}`} /></div>
}

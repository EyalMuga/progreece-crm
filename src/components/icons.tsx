import { CalendarDays, Crown, Flag, Headset, Mail, MessageCircle, MessageSquareText, Phone, PhoneMissed, UserPlus, HandCoins, StickyNote } from 'lucide-react'
import type { ActivityKind } from '../lib/types'

// אייקון צבעוני לכל סוג פעילות, כמו ב-Bmby: דגל כתום למשימה, לוח שנה ירוק לפגישה, בועה תכלת להערה, כתר ללידים
const map: Record<ActivityKind | 'noanswer' | 'contact' | 'opp' | 'caller', [typeof Flag, string, boolean?]> = {
  task: [Flag, '#f15a24', true], meeting: [CalendarDays, '#7aa800'], note: [MessageSquareText, '#1fb0c9', true], call: [Phone, '#29abe2'],
  email: [Mail, '#64748b'], service: [Headset, '#a763c9'], lead: [Crown, '#1a8fe3'], sms: [MessageSquareText, '#29abe2'],
  whatsapp: [MessageCircle, '#25d366'], noanswer: [PhoneMissed, '#ed1e79'], contact: [UserPlus, '#29abe2'], opp: [HandCoins, '#a763c9'], caller: [StickyNote, '#f5a623'],
}
export function KindIcon({ kind, size = 17, title }: { kind: keyof typeof map; size?: number; title?: string }) {
  const [I, color, fill] = map[kind] ?? map.note
  return <I size={size} color={color} fill={fill ? color + '33' : 'none'} strokeWidth={2} aria-label={title} role={title ? 'img' : undefined} className="inline-block shrink-0" />
}

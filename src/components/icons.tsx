import { tx } from '../lib/i18n'
import { CalendarDays, Crown, RotateCw, Flag, Headset, Mail, MessageCircle, MessageSquareText, Phone, PhoneMissed, UserPlus, HandCoins, StickyNote } from 'lucide-react'
import type { ActivityKind } from '../lib/types'

// אייקון צבעוני לכל סוג פעילות, כמו ב-Bmby: דגל כתום למשימה, לוח שנה ירוק לפגישה, בועה תכלת להערה, כתר ללידים
const map: Record<ActivityKind | 'noanswer' | 'contact' | 'opp' | 'caller', [typeof Flag, string, boolean?]> = {
  task: [Flag, '#f15a24', true], meeting: [CalendarDays, '#7aa800'], note: [MessageSquareText, '#1fb0c9', true], call: [Phone, '#29abe2'],
  email: [Mail, '#64748b'], service: [Headset, '#a763c9'], lead: [Crown, '#1a8fe3'], sms: [MessageSquareText, '#29abe2'],
  whatsapp: [MessageCircle, '#25d366'], noanswer: [PhoneMissed, '#ed1e79'], contact: [UserPlus, '#29abe2'], opp: [HandCoins, '#a763c9'], caller: [StickyNote, '#f5a623'],
}
export function KindIcon({ kind, size = 17, title }: { kind: keyof typeof map; size?: number; title?: string }) {
  if (kind === 'whatsapp') return <span role={title ? 'img' : undefined} aria-label={title} className="inline-flex"><WaLogo size={size + 1} /></span>
  const [I, color, fill] = map[kind] ?? map.note
  return <I size={size} color={color} fill={fill ? color + '33' : 'none'} strokeWidth={2} aria-label={title} role={title ? 'img' : undefined} className="inline-block shrink-0" />
}

/** סוג הליד כמו ב-Bmby: כתר כחול = ליד חדש, כתר עם חץ = ליד חוזר, כתר ירוק עם וואטסאפ = ליד מוואטסאפ */
export type LeadType = 'new' | 'returning' | 'whatsapp' | 'none'
export const leadTypeLabel: Record<LeadType, string> = { new: tx('ליד חדש'), returning: tx('ליד חוזר'), whatsapp: tx('ליד וואטסאפ'), none: tx('ללא ליד') }
export function leadType(l: { is_returning?: boolean } | null | undefined, mediaName?: string | null): LeadType {
  if (!l) return 'none'
  if (/וואטס|whats/i.test(mediaName ?? '')) return 'whatsapp'
  return l.is_returning ? 'returning' : 'new'
}
export function LeadTypeIcon({ type, size = 18 }: { type: LeadType; size?: number }) {
  if (type === 'none') return <span className="inline-block" style={{ width: size }} aria-hidden />
  const color = type === 'whatsapp' ? '#7aa800' : '#29abe2'
  return (
    <span className="relative inline-flex shrink-0" role="img" aria-label={leadTypeLabel[type]} title={leadTypeLabel[type]}>
      <Crown size={size} color={color} fill={color + '33'} strokeWidth={2} />
      {type === 'returning' && <RotateCw size={Math.round(size * 0.55)} color={color} strokeWidth={3} className="absolute -bottom-1 -end-1 rounded-full bg-white" />}
      {type === 'whatsapp' && <MessageCircle size={Math.round(size * 0.6)} color="#25d366" fill="#fff" strokeWidth={2.6} className="absolute -bottom-1 -end-1" />}
    </span>
  )
}

/** הלוגו של וואטסאפ (קובץ שהמשתמש סיפק), לכפתורים ולתפריט. מקבל את אותם props כמו אייקון של lucide */
export function WaLogo({ size = 24, className = '' }: { size?: number; className?: string; strokeWidth?: number }) {
  return <img src={`${import.meta.env.BASE_URL}whatsapp.png`} width={size} height={size} alt="" aria-hidden className={`inline-block shrink-0 ${className}`} draggable={false} />
}

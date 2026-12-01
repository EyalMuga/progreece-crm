import { tx } from '../lib/i18n'
import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { api } from '../lib/api'
import { contactHref } from '../lib/util'

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'confirm' | 'ghost' | 'outline' | 'danger'; size?: 'sm' | 'md' }
export function Btn({ variant = 'outline', size = 'md', className = '', ...p }: BtnProps) {
  const v = {
    primary: 'bg-brand text-white hover:bg-ink-2 border-transparent shadow-[0_1px_2px_rgb(41_171_226/0.35)]',
    confirm: 'bg-ok text-white hover:bg-[#7ab317] border-transparent shadow-[0_1px_2px_rgb(140_198_63/0.4)]',
    outline: 'bg-white text-slate-700 border-[#d7dbe3] hover:bg-slate-50',
    ghost: 'bg-transparent text-slate-600 border-transparent hover:bg-slate-100',
    danger: 'bg-white text-alert border-alert/40 hover:bg-[#fde6f0]',
  }[variant]
  const s = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-4 py-1.5 text-sm'
  return <button type="button" {...p} className={`inline-flex items-center justify-center gap-1.5 rounded-[3px] border font-semibold transition-colors disabled:opacity-50 ${v} ${s} ${className}`} />
}

export function Badge({ color = '#64748b', children }: { color?: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[3px] px-1.5 py-px text-xs" style={{ background: color + '1f', color: `color-mix(in srgb, ${color} 80%, #000)` }}>
      {children}
    </span>
  )
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 backdrop-blur-[2px] sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`anim-pop flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-pop sm:rounded-2xl ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-[1.15rem] font-normal text-[#2f3a43]">{title}</h2>
          <button onClick={onClose} aria-label={tx('סגירה')} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`block ${className}`}><span className="label">{label}</span>{children}</label>
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="text-sm font-medium text-slate-700">{title}</p>
      {hint && <p className="max-w-sm text-sm text-slate-500">{hint}</p>}
      {action}
    </div>
  )
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  const from = total ? page * pageSize + 1 : 0
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-xs text-slate-600">
      <span className="num">{from}–{Math.min(total, (page + 1) * pageSize)} {tx('מתוך')} {total.toLocaleString()}</span>
      <div className="flex items-center gap-1.5">
        <Btn size="sm" disabled={page === 0} onClick={() => onPage(page - 1)}>{tx('הקודם')}</Btn>
        <span className="num px-1">{page + 1} / {pages}</span>
        <Btn size="sm" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>{tx('הבא')}</Btn>
      </div>
    </div>
  )
}

export function Spinner() {
  return <div className="flex justify-center py-10"><div className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-brand" /></div>
}
export const ErrorNote = ({ error }: { error: unknown }) => (
  <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error instanceof Error ? error.message : tx('אירעה שגיאה')}</p>
)

/** שם מתעניין: לחיצה פותחת את הכרטיס שלו בכרטיסייה חדשה (בהדגמה, בחלון צד) */
export function ContactLink({ id, children, className = '', onOpen }: { id: string; children: ReactNode; className?: string; onOpen: (id: string) => void }) {
  if (api.mode === 'demo') return <button type="button" className={`text-start hover:text-brand hover:underline ${className}`} onClick={(e) => { e.stopPropagation(); onOpen(id) }}>{children}</button>
  return <a href={contactHref(id)} target="_blank" rel="noreferrer" title={tx('פתיחת כרטיס המתעניין בכרטיסייה חדשה')} className={`hover:text-brand hover:underline ${className}`} onClick={(e) => e.stopPropagation()}>{children}</a>
}

/** כפתור מחיקה בשני שלבים: לחיצה ראשונה שואלת, שנייה מוחקת */
export function DeleteBtn({ onDelete, busy, label = tx('מחיקה'), icon, className = '' }: { onDelete: () => void; busy?: boolean; label?: string; icon?: ReactNode; className?: string }) {
  const [ask, setAsk] = useState(false)
  if (!ask) return icon
    ? <button type="button" aria-label={label} title={label} onClick={() => setAsk(true)} className={`rounded p-1 text-slate-300 hover:bg-red-50 hover:text-red-600 ${className}`}>{icon}</button>
    : <Btn variant="danger" className={className} onClick={() => setAsk(true)}>{label}</Btn>
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${className}`}>
      <span className="text-slate-600">{tx('למחוק?')}</span>
      <button type="button" disabled={busy} onClick={onDelete} className="rounded bg-alert px-2 py-1 font-semibold text-white hover:opacity-90 disabled:opacity-50">{busy ? tx('מוחק…') : tx('כן, למחוק')}</button>
      <button type="button" onClick={() => setAsk(false)} className="rounded px-1.5 py-1 text-slate-600 hover:bg-slate-100">{tx('ביטול')}</button>
    </span>
  )
}

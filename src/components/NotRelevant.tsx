import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { api } from '../lib/api'
import { useApp } from '../lib/store'
import { Btn, ErrorNote, Modal } from './ui'

export const defaultReasons = ['המחיר יקר לו', 'לא מעוניין', 'חשב שזה מיקום אחר', 'מחפש למגורים ולא להשקעה', 'אין תקציב / מימון', 'כבר קנה במקום אחר', 'לא ענה אחרי כמה ניסיונות', 'פרטים שגויים', 'ליד כפול']

/** רשימת הסיבות של החשבון (שדה מותאם not_relevant_reason), או ברירת המחדל */
export function useReasons() {
  const { lookups } = useApp()
  const def = lookups.customFields.find((d) => d.key === 'not_relevant_reason')
  return { def, reasons: def?.options?.length ? def.options : defaultReasons }
}

/**
 * חלון "למה לא רלוונטי": בחירה של סיבה אחת או יותר מהרשימה, או כתיבה חופשית.
 * מנהל יכול לשמור סיבה חדשה ברשימה הקבועה כדי שתופיע לכולם בפעם הבאה.
 */
export function NotRelevantDialog({ title = 'למה הליד לא רלוונטי?', initial, onClose, onConfirm, pending, error }: {
  title?: string; initial?: string | null; onClose: () => void; onConfirm: (reason: string) => void; pending?: boolean; error?: unknown
}) {
  const { isManager } = useApp()
  const qc = useQueryClient()
  const { def, reasons } = useReasons()
  const start = (initial ?? '').split(/\s*[·,]\s*/).filter(Boolean)
  const [picked, setPicked] = useState<string[]>(start.filter((r) => reasons.includes(r)))
  const [free, setFree] = useState(start.filter((r) => !reasons.includes(r)).join(', '))
  const [keep, setKeep] = useState(true)
  const toggle = (r: string) => setPicked((p) => (p.includes(r) ? p.filter((x) => x !== r) : [...p, r]))
  const addToList = useMutation({
    mutationFn: (r: string) => api.saveSetting('custom_field_defs', def
      ? { id: def.id, options: [...def.options, r] }
      : { entity: 'lead', key: 'not_relevant_reason', label: 'סיבת לא רלוונטי', field_type: 'select', options: [...defaultReasons, r], sort_order: 900, is_active: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lookups'] }),
  })
  const extra = free.trim()
  const reason = [...picked, extra].filter(Boolean).join(', ')
  const confirm = () => {
    if (extra && keep && isManager && !reasons.includes(extra)) addToList.mutate(extra)
    onConfirm(reason)
  }
  return (
    <Modal title={title} onClose={onClose}
      footer={<><Btn onClick={onClose}>ביטול</Btn><Btn variant="confirm" disabled={pending} onClick={confirm}>{reason ? 'סימון כלא רלוונטי' : 'סימון בלי סיבה'}</Btn></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {reasons.map((r) => {
            const on = picked.includes(r)
            return (
              <button key={r} type="button" aria-pressed={on} onClick={() => toggle(r)}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[13px] transition ${on ? 'border-alert bg-[#fde6f0] font-semibold text-alert' : 'border-line bg-white text-slate-700 hover:border-slate-400'}`}>
                {on && <Check size={13} />}{r}
              </button>
            )
          })}
        </div>
        <label className="block">
          <span className="mb-1 flex items-center gap-1 text-xs text-slate-500"><Plus size={12} />סיבה אחרת, במילים שלך</span>
          <input className="field" value={free} onChange={(e) => setFree(e.target.value)} placeholder="למשל: רוצה רק דירה עם חניה" onKeyDown={(e) => e.key === 'Enter' && confirm()} />
        </label>
        {extra && isManager && !reasons.includes(extra) && (
          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />להוסיף את "{extra}" לרשימה הקבועה</label>
        )}
        <p className="text-[11px] text-slate-400">אפשר לבחור כמה סיבות. הסיבה נשמרת בליד ונוספת להתנגדויות של המתעניין. את הרשימה הקבועה עורכים בהגדרות ← שדות מותאמים ← "סיבת לא רלוונטי".</p>
        {(error != null || addToList.error != null) && <ErrorNote error={error ?? addToList.error} />}
      </div>
    </Modal>
  )
}

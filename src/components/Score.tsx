import { useState } from 'react'
import { useScore } from '../lib/scores'
import type { ContactScore } from '../lib/types'

const tierLabel: Record<ContactScore['tier'], string> = { hot: 'חם', warm: 'פושר', cold: 'קר', none: 'לא רלוונטי' }
const tierColor: Record<ContactScore['tier'], string> = { hot: '#e2574c', warm: '#f5a623', cold: '#7b8a97', none: '#b7c0c8' }

/** ציון הליד (0-100) עם צבע לפי חום. מעבר עם העכבר מציג ממה הציון מורכב ומה הצעד המומלץ */
export function ScoreBadge({ contactId, showLabel = false }: { contactId: string; showLabel?: boolean }) {
  const { data: s } = useScore(contactId)
  const [open, setOpen] = useState(false)
  if (!s) return <span className="text-slate-300">·</span>
  if (s.tier === 'none') return <span className="text-xs text-slate-400">—</span>
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} aria-label={`ציון ${s.score}, ${tierLabel[s.tier]}`}
        className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ background: tierColor[s.tier] }}>
        <span className="num">{s.score}</span>{showLabel && <span className="font-medium">{tierLabel[s.tier]}</span>}
      </button>
      {open && (
        <span role="tooltip" className="absolute right-0 top-full z-30 mt-1 block w-60 whitespace-normal rounded-lg border border-line bg-white p-2.5 text-right text-xs font-normal text-slate-600 shadow-pop">
          <b className="block text-ink">ציון {s.score} · {tierLabel[s.tier]}</b>
          <span className="mt-1 block">בסיס <b className="num float-left text-ink">20</b></span>
          {s.reasons.map((r) => <span key={r.t} className="block">{r.t} <b className={`num float-left ${r.p < 0 ? 'text-alert' : 'text-[#5f9a17]'}`}>{r.p > 0 ? '+' : ''}{r.p}</b></span>)}
          {s.action_text && <span className="mt-1.5 block border-t border-line pt-1.5 text-ink">הצעד המומלץ: {s.action_text}</span>}
        </span>
      )}
    </span>
  )
}

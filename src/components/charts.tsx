import { tx } from '../lib/i18n'
import { useState } from 'react'
// גרפים קלים ב-SVG, בלי ספרייה
export function Donut({ parts, size = 132, label, sub, showPct = false }: { parts: { value: number; color: string; name: string }[]; size?: number; label: string; sub?: string; showPct?: boolean }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1
  const r = 46, c = 2 * Math.PI * r
  let off = 0
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(', ')}>
      <circle cx="60" cy="60" r={r} fill="none" stroke="#edf0f4" strokeWidth={showPct ? 20 : 13} />
      {parts.map((p) => {
        const len = (p.value / total) * c
        // אחוז על הפלח, כמו בעוגת המדיה של Bmby (רק בפלחים מעל 6%)
        const mid = ((off + len / 2) / c) * 2 * Math.PI - Math.PI / 2
        const pct = Math.round((p.value / total) * 100)
        const el = <g key={p.name}>
          <circle cx="60" cy="60" r={r} fill="none" stroke={p.color} strokeWidth={showPct ? 20 : 13} strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" />
          {showPct && pct >= 6 && <text x={60 + r * Math.cos(mid)} y={60 + r * Math.sin(mid) + 3} textAnchor="middle" fontSize="8" fontWeight="700" fill="#fff">{pct}%</text>}
        </g>
        off += len
        return el
      })}
      <text x="60" y="60" textAnchor="middle" fontSize="24" fontWeight="700" fill="#33434f">{label}</text>
      {sub && <text x="60" y="77" textAnchor="middle" fontSize="10" fill="#64748b">{sub}</text>}
    </svg>
  )
}

/** לידומטר: כמה לידים מחכים לטיפול, על מד חצי-עיגול */
export function Gauge({ value, max, size = 170 }: { value: number; max: number; size?: number }) {
  const pct = Math.min(1, max ? value / max : 0)
  const a = Math.PI * (1 - pct)
  const x = 80 + 62 * Math.cos(a), y = 84 - 62 * Math.sin(a)
  const color = pct < 0.15 ? '#8cc63f' : pct < 0.35 ? '#f5a623' : '#ed1e79'
  return (
    <svg width={size} height={size * 0.62} viewBox="0 0 160 100" role="img" aria-label={tx('{0} לידים לא טופלו מתוך {1}', value, max)}>
      <path d="M18 84 A62 62 0 0 1 142 84" fill="none" stroke="#edf0f4" strokeWidth="12" strokeLinecap="round" />
      {pct > 0 && <path d={`M18 84 A62 62 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round" />}
      <text x="80" y="78" textAnchor="middle" fontSize="30" fontWeight="700" fill={color}>{value}</text>
      <text x="80" y="96" textAnchor="middle" fontSize="10" fill="#64748b">{tx('לא טופלו')}</text>
    </svg>
  )
}

export function Bars({ data, height = 150, color = '#29abe2' }: { data: { label: string; value: number; title?: string }[]; height?: number; color?: string }) {
  const max = Math.max(1, ...data.map((d) => d.value))
  const every = Math.ceil(data.length / 8)
  return (
    <div className="flex items-end gap-[3px]" style={{ height }} dir="ltr">
      {data.map((d, i) => (
        <div key={d.label} className="group flex h-full min-w-0 flex-1 flex-col justify-end" title={`${d.title ?? d.label}: ${d.value}`}>
          <div className="rounded-t-[3px] transition-opacity group-hover:opacity-70" style={{ height: `${(d.value / max) * 100}%`, minHeight: d.value ? 3 : 0, background: color }} />
          <div className="mt-1 h-3 truncate text-center text-[9px] text-slate-400">{i % every === 0 ? d.label : ''}</div>
        </div>
      ))}
    </div>
  )
}

export function HBars({ rows, color = '#29abe2', fmt = (n: number) => n.toLocaleString() }: { rows: { label: string; value: number; hint?: string }[]; color?: string; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate text-slate-700">{r.label}</span>
            <span className="flex shrink-0 items-baseline gap-3">{r.hint && <span className="text-xs text-slate-400">{r.hint}</span>}<b className="min-w-7 text-end font-semibold text-ink">{fmt(r.value)}</b></span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: color }} /></div>
        </li>
      ))}
    </ul>
  )
}

export function Avatar({ name, color = '#29abe2', size = 36 }: { name: string; color?: string; size?: number }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('')
  return <span className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold" style={{ width: size, height: size, fontSize: size * 0.38, background: color + '1f', color }}>{initials || '?'}</span>
}
/** צבע עקבי לפי שם */
export function hue(name: string) {
  const palette = ['#29abe2', '#0f766e', '#7c3aed', '#b45309', '#be185d', '#0369a1', '#4d7c0f']
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return palette[h % palette.length]
}
const curSign: Record<string, string> = { EUR: '€', ILS: '₪', USD: '$', GBP: '£' }
/** מטבע ברירת המחדל של החברה, נקבע כשהחשבון נטען */
let defCur = 'EUR'
export const setDefaultCurrency = (c?: string | null) => { if (c) defCur = c }
export const defaultCurrency = () => defCur
/** סכום במטבע של העסקה, ובלי מטבע: במטבע החברה */
export const money = (n: number | null | undefined, cur: string = defCur) => (n == null ? '' : (curSign[cur] ?? cur + ' ') + Math.round(n).toLocaleString('en-US'))
/** סכום במטבע החברה */
export const eur = (n: number | null | undefined) => money(n)

/** גרף קווים: כמה סדרות על אותו ציר. מעבר עם העכבר (או נגיעה) מראה את הערכים של אותו יום */
export function Lines({ labels, series, height = 190 }: { labels: string[]; series: { name: string; color: string; values: number[]; tooltipOnly?: boolean }[]; height?: number }) {
  // סדרה עם tooltipOnly לא מצוירת, רק מופיעה בחלון שבמעבר העכבר
  const all = series
  series = series.filter((s) => !s.tooltipOnly)
  const [hover, setHover] = useState<number | null>(null)
  const W = 700, H = height, L = 30, B = 22, T = 8
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const top = Math.ceil(max / 4) * 4 || 4
  const x = (i: number) => L + (labels.length <= 1 ? 0 : (i / (labels.length - 1)) * (W - L - 8))
  const y = (v: number) => T + (1 - v / top) * (H - T - B)
  const every = Math.ceil(labels.length / 10)
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    const n = labels.length
    if (!n) return
    setHover(Math.max(0, Math.min(n - 1, Math.round(n <= 1 ? 0 : ((px - L) / (W - L - 8)) * (n - 1)))))
  }
  const hx = hover != null ? x(hover) : 0
  const hy = hover != null ? Math.min(...series.map((s) => y(s.values[hover] ?? 0))) : 0
  return (
    <div dir="ltr" className="select-none">
      <div className="mb-1 flex flex-wrap gap-4 text-xs text-slate-600">{series.map((s) => <span key={s.name} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.name}</span>)}</div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full touch-pan-y" role="img" aria-label={series.map((s) => s.name).join(', ')} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setHover(null)}>
          {[0, 1, 2, 3, 4].map((k) => { const v = (top / 4) * k; return <g key={k}><line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} stroke="#e6eaef" /><text x={L - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#8795a1">{v}</text></g> })}
          {hover != null && <line x1={hx} x2={hx} y1={T} y2={H - B} stroke="#94a3b8" strokeDasharray="3 3" />}
          {series.map((s) => (
            <g key={s.name}>
              <polyline fill="none" stroke={s.color} strokeWidth="2.5" strokeLinejoin="round" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
              {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={hover === i ? 6.5 : 4.5} fill={s.color} stroke={hover === i ? '#fff' : 'none'} strokeWidth="2" />)}
            </g>
          ))}
          {labels.map((l, i) => (i % every === 0 || i === hover ? <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fontWeight={i === hover ? 700 : 400} fill={i === hover ? '#1f2937' : '#8795a1'}>{l}</text> : null))}
        </svg>
        {hover != null && (
          <div className="pointer-events-none absolute z-10 min-w-[120px] rounded-lg bg-white px-3 py-2 text-xs shadow-[0_6px_24px_-6px_rgb(15_23_42/0.35)] ring-1 ring-black/5"
            style={{ left: `${(hx / W) * 100}%`, top: `${(hy / H) * 100}%`, transform: `translate(${hx > W * 0.7 ? 'calc(-100% - 12px)' : '12px'}, -50%)` }}>
            <div className="mb-1 font-bold text-ink">{labels[hover]}</div>
            {all.map((s) => (
              <div key={s.name} dir="rtl" className="flex items-center gap-2 py-0.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="text-slate-600">{s.name}</span>
                <b className="num ms-auto ps-3 text-[13px] text-ink">{(s.values[hover] ?? 0).toLocaleString()}</b>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** עמודות אנכיות צבעוניות עם ערך מעל, כמו "מוצרים מובילים" ב-Bmby */
export function Columns({ rows, height = 180, palette = ['#a763c9', '#29abe2', '#8cc63f', '#f5a623', '#ed1e79', '#1b75bc', '#5f9a17', '#7b8a97'] }: { rows: { label: string; value: number }[]; height?: number; palette?: string[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="flex items-end justify-center gap-3 overflow-x-auto px-2" style={{ height: height + 44 }}>
      {rows.map((r, i) => (
        <div key={r.label} className="flex w-16 shrink-0 flex-col items-center justify-end" style={{ height: height + 44 }} title={`${r.label}: ${r.value}`}>
          <span className="mb-1 text-sm font-bold text-[#222]">{r.value}</span>
          <div className="w-11" style={{ height: Math.max(r.value ? 4 : 1, (r.value / max) * height), background: r.value ? palette[i % palette.length] : '#dfe3e8' }} />
          <span className="mt-1.5 line-clamp-2 h-8 w-full text-center text-[11px] leading-tight text-muted">{r.label}</span>
        </div>
      ))}
    </div>
  )
}

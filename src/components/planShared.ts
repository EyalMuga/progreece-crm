import { tx } from '../lib/i18n'
import type { Unit } from '../lib/types'

export const statusColor: Record<Unit['status'], [string, string]> = { available: ['#8cc63f', tx('פנויה')], reserved: ['#f5a623', tx('שמורה')], sold: ['#94a3b8', tx('נמכרה')] }
export const centroid = (pts: [number, number][]) => pts.reduce(([x, y], [a, b]) => [x + a / pts.length, y + b / pts.length], [0, 0])
/** "3 חדרים, 77 מ"ר" בלי לחזור על מספר החדרים כשהוא כבר בסוג הדירה */
export const unitLine = (u: Unit) => [u.unit_type, u.rooms && !/חדר|room|סטודיו|studio/i.test(u.unit_type ?? '') ? tx('{0} חדרים', u.rooms) : '', u.sqm ? tx('{0} מ"ר', u.sqm) : ''].filter(Boolean).join(', ')

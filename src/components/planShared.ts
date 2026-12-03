import { tx } from '../lib/i18n'
import type { Unit } from '../lib/types'

export const statusColor: Record<Unit['status'], [string, string]> = { available: ['#8cc63f', tx('פנויה')], reserved: ['#f5a623', tx('שמורה')], sold: ['#94a3b8', tx('נמכרה')] }
export const centroid = (pts: [number, number][]) => pts.reduce(([x, y], [a, b]) => [x + a / pts.length, y + b / pts.length], [0, 0])

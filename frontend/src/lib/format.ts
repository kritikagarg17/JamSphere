import type { Range } from './api'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** '2026-12-16' -> '16 Dec 2026'. Parsed by hand so no time zone can shift the day. */
export function formatDate(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '')
  if (!m) return null
  const month = MONTHS[Number(m[2]) - 1]
  return month ? `${Number(m[3])} ${month} ${m[1]}` : null
}

/** Fee for display. null is unknown, never free. */
export function formatFee(inr: number | null | undefined): string | null {
  if (inr === null || inr === undefined) return null
  return inr === 0 ? 'Free' : `₹${inr}`
}

export function formatMinutes(min: number | null | undefined): string | null {
  if (min === null || min === undefined) return null
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const rest = min % 60
  return rest ? `${h} h ${rest} min` : `${h} h`
}

function range(r: Range, unit: (n: string) => string): string | null {
  const fmt = (n: number) => n.toLocaleString('en-IN')
  if (r.low === null && r.high === null) return null
  if (r.low === null || r.high === null || r.low === r.high) return unit(fmt((r.low ?? r.high) as number))
  return unit(`${fmt(r.low)}–${fmt(r.high)}`)
}

/** {low: 10, high: 18} -> '10–18 min'. Both null is unknown (null). */
export const minutesRange = (r: Range) => range(r, (s) => `${s} min`)
/** {low: 150, high: 250} -> '₹150–250'. Both null is unknown (null), never free. */
export const fareRange = (r: Range) => range(r, (s) => `₹${s}`)

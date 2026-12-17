import type { Place } from './api'

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/** Opening hours in one line. exterior_only and event_based places are never shown as open or closed. */
export function hoursSummary(place: Pick<Place, 'access' | 'opening_hours' | 'closed_days'>): string | null {
  if (place.access === 'exterior_only') return 'Seen from outside only'
  if (place.access === 'event_based') return 'Opens for events only'
  const hours = place.opening_hours
  if (!hours) return null
  const closed = new Set(place.closed_days ?? [])
  const open = DAYS.filter((d) => !closed.has(d) && (hours[d]?.length ?? 0) > 0)
  if (open.length === 0) return null
  const slots = open.map((d) => (hours[d] ?? []).join(', ').replace(/-/g, '–'))
  const same = slots.every((s) => s === slots[0])
  if (!same) return 'Varies by day'
  if (open.length === 7) return `Daily ${slots[0]}`
  const shut = DAYS.filter((d) => !open.includes(d)).map((d) => d[0].toUpperCase() + d.slice(1))
  return `${slots[0]}, closed ${shut.join(', ')}`
}

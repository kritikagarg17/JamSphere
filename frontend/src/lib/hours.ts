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

/**
 * Jamshedpur time. Every open/closed check uses a fixed +05:30 offset, never the browser's time zone, so a visitor
 * planning from abroad sees the same state as someone in the city. Same rule as core-api places/hours.py (IST has no DST).
 */
export const IST_OFFSET_MINUTES = 330

export function istNow(now: Date = new Date()): { day: (typeof DAYS)[number]; minutes: number; hhmm: string } {
  const t = new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000)
  const h = t.getUTCHours()
  const m = t.getUTCMinutes()
  return {
    day: DAYS[(t.getUTCDay() + 6) % 7],
    minutes: h * 60 + m + t.getUTCSeconds() / 60,
    hhmm: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
  }
}

/** Today's date in Jamshedpur as YYYY-MM-DD, whatever the browser time zone. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10)
}

export type OpenState =
  | { kind: 'open'; until: string }
  | { kind: 'closed' }
  /** exterior_only and event_based places are never called open or closed. */
  | { kind: 'not-applicable' }
  /** No hours in the data. */
  | { kind: 'unknown' }

type HoursFields = Pick<Place, 'access' | 'opening_hours' | 'closed_days'>

function slots(place: HoursFields, day: (typeof DAYS)[number]) {
  if (place.closed_days?.includes(day)) return []
  return (place.opening_hours?.[day] ?? []).map((slot) => {
    const [start, end] = slot.split('-').map((s) => s.trim())
    const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5))
    return { start: toMin(start), end: toMin(end), endText: end }
  })
}

/** Open or closed at `now` in IST. A slot ending at or before its start crosses midnight, as in core-api. */
export function openState(place: HoursFields, now: Date = new Date()): OpenState {
  if (place.access === 'exterior_only' || place.access === 'event_based') return { kind: 'not-applicable' }
  if (!place.opening_hours) return { kind: 'unknown' }
  const { day, minutes } = istNow(now)
  const yesterday = DAYS[(DAYS.indexOf(day) + 6) % 7]
  for (const s of slots(place, day)) {
    if (s.end > s.start ? s.start <= minutes && minutes < s.end : minutes >= s.start) return { kind: 'open', until: s.endText }
  }
  for (const s of slots(place, yesterday)) {
    if (s.end <= s.start && minutes < s.end) return { kind: 'open', until: s.endText }
  }
  return { kind: 'closed' }
}

export function isOpenNow(place: HoursFields, now: Date = new Date()): boolean {
  return openState(place, now).kind === 'open'
}

/** Places open at `now` in IST by their listed hours, iconic first, then data order. Irregular access is left out. */
export function openNow<P extends HoursFields & Pick<Place, 'iconic'>>(places: P[], now: Date = new Date()): { place: P; until: string }[] {
  const out: { place: P; until: string }[] = []
  for (const place of places) {
    const s = openState(place, now)
    if (s.kind === 'open') out.push({ place, until: s.until })
  }
  // No other ranking: we have no data that says one open place is better than another.
  return out.sort((a, b) => Number(!!b.place.iconic) - Number(!!a.place.iconic))
}

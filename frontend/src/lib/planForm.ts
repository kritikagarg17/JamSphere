import type { Group, Interest, ItineraryRequest } from './api'
import { istToday } from './hours'

/** The groups POST /api/itinerary accepts (ranking.GROUPS in core-api). */
export const GROUPS: { id: Group; label: string }[] = [
  { id: 'kids', label: 'Kids' },
  { id: 'seniors', label: 'Seniors' },
  { id: 'couple', label: 'Couple' },
  { id: 'friends', label: 'Friends' },
  { id: 'solo', label: 'Solo' },
]

/**
 * Interest chips, in the order they show. The list itself lives in core-api ranking/interests.py and is served by
 * GET /api/interests; this copy is the fallback when that call fails, and sets the chip order. plan.test.tsx fails
 * if the two differ, or if any chip matches fewer than 3 places in places.json.
 */
export const INTERESTS: { id: string; label: string }[] = [
  { id: 'heritage', label: 'Heritage' },
  { id: 'food', label: 'Food' },
  { id: 'nature', label: 'Nature' },
  { id: 'family', label: 'Family' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'temple', label: 'Temples' },
  { id: 'park', label: 'Parks' },
  { id: 'lake', label: 'Lakes' },
  { id: 'hills', label: 'Hills' },
  { id: 'museum', label: 'Museums' },
  { id: 'cafe', label: 'Cafes' },
  { id: 'picnic', label: 'Picnic' },
  { id: 'sunrise', label: 'Sunrise' },
  { id: 'sunset', label: 'Sunset' },
]

export type InterestChip = { id: string; label: string; places: number | null }

/**
 * The chips to show. Without a usable answer (failed, timed out or empty), every fallback chip shows, with no count.
 * With one, the fallback order stays and nothing is added: words the API leaves out (no place matches) are dropped,
 * except one the visitor has already selected, so a selection never disappears from the form.
 */
export function interestChips(answer: Interest[] | null, selected: string[] = []): InterestChip[] {
  if (!answer?.length) return INTERESTS.map((i) => ({ ...i, places: null }))
  const counts = new Map(answer.filter((i) => i.places > 0).map((i) => [i.id, i.places]))
  return INTERESTS.filter((i) => counts.has(i.id) || selected.includes(i.id)).map((i) => ({ ...i, places: counts.get(i.id) ?? null }))
}

export const MAX_STOPS = { min: 1, max: 8, default: 6 }
export const DEFAULT_ZONE = 'Tatanagar Station'

export interface PlanForm {
  date: string
  start_time: string
  end_time: string
  start_zone: string
  group: Group[]
  interests: string[]
  max_stops: string
}

export type Field = keyof PlanForm
export const FIELDS: Field[] = ['date', 'start_time', 'end_time', 'start_zone', 'group', 'interests', 'max_stops']
export type FieldErrors = Partial<Record<Field, string>>

export function defaultForm(now: Date = new Date(), zone = ''): PlanForm {
  return {
    date: istToday(now),
    start_time: '09:00',
    end_time: '18:00',
    start_zone: zone,
    group: [],
    interests: [],
    max_stops: String(MAX_STOPS.default),
  }
}

/** Trip ideas fill the form. They hold only form values, never claims about places. */
export const TRIP_IDEAS: { id: string; title: string; line: string; sketch: 'roundabout' | 'steelworks' | 'dalma'; values: Partial<PlanForm> }[] = [
  {
    id: 'family',
    title: 'A family day',
    line: 'Kids and grandparents, parks and easy stops, back by evening.',
    sketch: 'roundabout',
    values: { start_time: '09:30', end_time: '17:30', group: ['kids', 'seniors'], interests: ['family', 'park', 'nature'], max_stops: '4' },
  },
  {
    id: 'heritage-food',
    title: 'Heritage and food',
    line: 'The planned city, its temples and a long lunch, for two.',
    sketch: 'steelworks',
    values: { start_time: '10:00', end_time: '19:00', group: ['couple'], interests: ['heritage', 'temple', 'food'], max_stops: '5' },
  },
  {
    id: 'early',
    title: 'An early morning',
    line: 'Out at first light for lakes and hills, done before the heat.',
    sketch: 'dalma',
    values: { start_time: '05:30', end_time: '11:00', group: ['friends'], interests: ['sunrise', 'lake', 'hills'], max_stops: '3' },
  },
]

const TIME = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/

function minutes(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

function validDate(s: string) {
  const m = DATE.exec(s)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

export const PAST_DATE = 'That day has already passed in Jamshedpur. Pick today or a later date.'

/** The same rules as core-api itinerary/validate.py, in friendly words. now: the current time (today is India time). */
export function validate(form: PlanForm, zones: string[], now: Date = new Date()): FieldErrors {
  const e: FieldErrors = {}
  if (!form.date) e.date = 'Pick the day of your visit.'
  else if (!validDate(form.date)) e.date = 'That date does not look right. Use the date picker.'
  else if (form.date < istToday(now)) e.date = PAST_DATE
  if (!TIME.test(form.start_time)) e.start_time = 'Pick a start time.'
  if (!TIME.test(form.end_time)) e.end_time = 'Pick an end time.'
  if (!e.start_time && !e.end_time && minutes(form.end_time) <= minutes(form.start_time))
    e.end_time = 'The day has to end after it starts.'
  if (!form.start_zone) e.start_zone = 'Pick where you start. The day ends back there.'
  else if (zones.length && !zones.includes(form.start_zone)) e.start_zone = 'Pick a starting area from the list.'
  if (!form.group.length) e.group = 'Pick who is coming, so the plan suits them.'
  if (!form.interests.length) e.interests = 'Pick at least one thing you enjoy. Without it nothing can be ranked.'
  const n = Number(form.max_stops)
  if (!/^\d+$/.test(form.max_stops.trim()) || n < MAX_STOPS.min || n > MAX_STOPS.max)
    e.max_stops = `Choose between ${MAX_STOPS.min} and ${MAX_STOPS.max} stops.`
  return e
}

export function toRequest(form: PlanForm): ItineraryRequest {
  return {
    date: form.date,
    start_time: form.start_time,
    end_time: form.end_time,
    start_zone: form.start_zone,
    group: form.group,
    interests: form.interests,
    max_stops: Number(form.max_stops),
  }
}

/**
 * Map a 400 message to a form field. core-api writes "field: message"; anything else goes to the
 * error summary at the top of the form.
 */
export function mapApiError(message: string): { field: Field | null; message: string } {
  const m = /^([a-z_]+):\s*(.+)$/s.exec(message.trim())
  if (m && (FIELDS as string[]).includes(m[1])) {
    const text = m[2].charAt(0).toUpperCase() + m[2].slice(1)
    return { field: m[1] as Field, message: /[.!?]$/.test(text) ? text : `${text}.` }
  }
  return { field: null, message }
}

/** Plain words for the optimizer's dropped reasons. */
export const DROP_REASON: Record<string, string> = {
  closed: 'Closed while you could be there',
  too_far: 'Too far for this day',
  out_of_time: 'No room left in the day',
  low_score: 'Other places matched you better',
  missing_data: 'We lack the details to time it',
  event_based: 'Opens only for events',
  lunch: 'Left out to make room for lunch',
}

export function dropReason(code: string): string {
  return DROP_REASON[code] ?? 'Left out of this plan'
}

/** Plain words for the hard filters, counted in filtered_counts. */
export function filterLine(code: string, n: number): string {
  const places = n === 1 ? '1 place' : `${n} places`
  switch (code) {
    case 'kids':
      return `${places} not marked suitable for kids`
    case 'seniors':
      return `${places} not marked easy for seniors`
    case 'event_based':
      return `${places} open only for events`
    case 'season':
      return `${places} best avoided in this month`
    case 'excluded':
      return `${places} you left out`
    default:
      return `${places} left out (${code.replace(/_/g, ' ')})`
  }
}

export const MODE_LABEL: Record<string, string> = {
  walk: 'Walk',
  shared_auto: 'Shared auto',
  reserved_auto: 'Reserved auto',
  cab: 'Cab',
}

export function modeLabel(mode: string): string {
  return MODE_LABEL[mode] ?? mode.replace(/_/g, ' ')
}

/** 'seniors in group' -> 'Seniors in group.' */
export function sentence(text: string | null | undefined): string | null {
  const t = (text ?? '').trim()
  if (!t) return null
  const s = t.charAt(0).toUpperCase() + t.slice(1)
  return /[.!?]$/.test(s) ? s : `${s}.`
}

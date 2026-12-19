import type { Access, Group, ItineraryRequest, ItineraryResponse, Leg, Range, Stop, Verification, Weekday, Why } from './api'
import { GROUPS } from './planForm'
import { HHMM, INTEREST, isDate, isObj, num, type Obj, PLACE_ID, str } from './safeJson'
import { FREE_LUNCH_NAME, isPlaceStop } from './stops'

/**
 * Schema checks for a stored plan (request and response). Each function returns a fresh object built only
 * from known fields with the right types and lengths, or null. Arrays are capped, so a hostile value cannot
 * grow without bound.
 */

const GROUP_IDS = new Set<string>(GROUPS.map((g) => g.id))
const WEEKDAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
const VERIFICATIONS = new Set(['unverified', 'spot-checked', 'visited'])
const ACCESS = new Set(['regular', 'exterior_only', 'event_based'])
const SOURCES = new Set(['recommender', 'baseline', 'shared'])
const TEXT = 300
const NAME = 120
export const MAX_STOPS_STORED = 30

function list<T>(x: unknown, max: number, each: (v: unknown) => T | null): T[] | null {
  if (!Array.isArray(x) || x.length > max) return null
  const out: T[] = []
  for (const v of x) {
    const item = each(v)
    if (item === null) return null
    out.push(item)
  }
  return out
}

const nstr = (x: unknown, max = TEXT) => (x === null || x === undefined ? null : str(x, max))
const ok = <T>(x: T | null | undefined): x is T => x !== null && x !== undefined

function range(x: unknown): Range | null {
  if (!isObj(x)) return null
  const low = x.low === null ? null : num(x.low, 0, 1e6)
  const high = x.high === null ? null : num(x.high, 0, 1e6)
  if ((x.low !== null && low === null) || (x.high !== null && high === null)) return null
  return { low, high }
}

export function cleanRequest(x: unknown): ItineraryRequest | null {
  if (!isObj(x)) return null
  const group = list(x.group, 5, (g) => (typeof g === 'string' && GROUP_IDS.has(g) ? (g as Group) : null))
  const interests = list(x.interests, 20, (i) => (typeof i === 'string' && i.length <= 40 && INTEREST.test(i) ? i : null))
  const zone = str(x.start_zone, 80)
  if (!isDate(x.date) || typeof x.start_time !== 'string' || !HHMM.test(x.start_time)) return null
  if (typeof x.end_time !== 'string' || !HHMM.test(x.end_time) || !group || !interests || !zone) return null
  const out: ItineraryRequest = { date: x.date, start_time: x.start_time, end_time: x.end_time, start_zone: zone, group, interests }
  const maxStops = num(x.max_stops, 1, 30)
  if (maxStops !== null && Number.isInteger(maxStops)) out.max_stops = maxStops
  return out
}

const KINDS = new Set(['visit', 'lunch'])

/** The free lunch slot: no place, so only its times are kept. Its name is always the planner's own. */
function cleanFreeLunch(x: Obj): Stop | null {
  const order = num(x.order, 1, MAX_STOPS_STORED)
  const wait = num(x.wait_minutes, 0, 1440)
  const visit = num(x.visit_minutes, 0, 1440)
  const times = [x.arrive, x.visit_start, x.depart]
  if (order === null || wait === null || visit === null || !times.every((t) => typeof t === 'string' && HHMM.test(t))) return null
  return {
    order,
    kind: 'lunch',
    id: null,
    name: FREE_LUNCH_NAME,
    area: null,
    zone: null,
    arrive: x.arrive as string,
    visit_start: x.visit_start as string,
    depart: x.depart as string,
    wait_minutes: wait,
    visit_minutes: visit,
    open_window: null,
    entry_fee_inr: null,
    access: null,
    verification: null,
    last_verified: null,
    verified_source: null,
    lat: null,
    lng: null,
  }
}

const WHY_SOURCES = new Set(['template', 'ai'])

/** A stored reason, or undefined (plans saved before reasons existed have none, and that is fine). */
function cleanWhy(x: unknown): Why | undefined {
  if (!isObj(x) || typeof x.source !== 'string' || !WHY_SOURCES.has(x.source)) return undefined
  const text = str(x.text, TEXT)
  return text ? { text, source: x.source as Why['source'] } : undefined
}

function cleanStop(x: unknown): Stop | null {
  if (!isObj(x)) return null
  if (x.kind !== undefined && (typeof x.kind !== 'string' || !KINDS.has(x.kind))) return null
  const kind = x.kind === 'lunch' ? 'lunch' : 'visit'  // plans saved before lunch existed have no kind
  if (kind === 'lunch' && x.id === null) return cleanFreeLunch(x)
  const id = str(x.id, 80)
  const name = str(x.name, NAME)
  const zone = str(x.zone, 80)
  const order = num(x.order, 1, MAX_STOPS_STORED)
  const wait = num(x.wait_minutes, 0, 1440)
  const visit = num(x.visit_minutes, 0, 1440)
  const times = [x.arrive, x.visit_start, x.depart]
  if (!id || !PLACE_ID.test(id) || !name || zone === null || order === null || wait === null || visit === null) return null
  if (!times.every((t) => typeof t === 'string' && HHMM.test(t))) return null
  const verification = typeof x.verification === 'string' && VERIFICATIONS.has(x.verification) ? (x.verification as Verification) : 'unverified'
  const access = typeof x.access === 'string' && ACCESS.has(x.access) ? (x.access as Access) : null
  const lastVerified = isDate(x.last_verified) ? x.last_verified : null
  return {
    order,
    kind,
    id,
    name,
    area: nstr(x.area, 80),
    zone,
    arrive: x.arrive as string,
    visit_start: x.visit_start as string,
    depart: x.depart as string,
    wait_minutes: wait,
    visit_minutes: visit,
    open_window: nstr(x.open_window, 20),
    entry_fee_inr: x.entry_fee_inr === null ? null : num(x.entry_fee_inr, 0, 1e6),
    access,
    verification,
    last_verified: lastVerified,
    verified_source: nstr(x.verified_source),
    lat: num(x.lat, -90, 90),
    lng: num(x.lng, -180, 180),
    ...(cleanWhy(x.why) ? { why: cleanWhy(x.why) } : {}),
  }
}

function cleanLeg(x: unknown): Leg | null {
  if (!isObj(x)) return null
  const minutes = range(x.minutes)
  const fare = range(x.fare_inr)
  const from = str(x.from, NAME)
  const to = str(x.to, NAME)
  const mode = str(x.mode, 30)
  if (!minutes || !fare || from === null || to === null || !mode) return null
  return {
    from,
    to,
    mode,
    mode_reason: nstr(x.mode_reason),
    minutes,
    fare_inr: fare,
    fare_note: nstr(x.fare_note),
    same_zone: x.same_zone === true,
    verification: nstr(x.verification, 30),
  }
}

export function cleanResponse(x: unknown): ItineraryResponse | null {
  if (!isObj(x) || !isObj(x.itinerary)) return null
  const it: Obj = x.itinerary
  const stops = list(it.stops, MAX_STOPS_STORED, cleanStop)
  const legs = list(it.legs, MAX_STOPS_STORED + 1, cleanLeg)
  const total = range(it.total_fare_inr)
  const group = list(it.group, 5, (g) => (typeof g === 'string' && GROUP_IDS.has(g) ? (g as Group) : null))
  if (!stops || !legs || !total || !group || !isDate(it.date) || typeof it.weekday !== 'string' || !WEEKDAYS.has(it.weekday)) return null
  const hhmm = (v: unknown) => (typeof v === 'string' && HHMM.test(v) ? v : null)
  const start = hhmm(it.start)
  const end = hhmm(it.end)
  const startZone = str(it.start_zone, 80)
  if (!start || !end || startZone === null) return null
  const dropped = (list(x.dropped ?? [], 200, (d) => {
    if (!isObj(d)) return null
    const id = str(d.id, 80)
    const reason = str(d.reason, 40)
    if (!id || !reason) return null
    return { id, name: str(d.name, NAME) ?? id, reason, detail: str(d.detail, TEXT) ?? '' }
  }) ?? []).filter(ok)
  const notes = (list(x.notes ?? [], 20, (n) => str(n, TEXT)) ?? []).filter(ok)
  const mix: Record<Verification, number> = { unverified: 0, 'spot-checked': 0, visited: 0 }
  for (const s of stops) if (isPlaceStop(s)) mix[s.verification ?? 'unverified'] += 1
  const counts: Record<string, number> = {}
  if (isObj(x.filtered_counts)) {
    for (const [k, v] of Object.entries(x.filtered_counts).slice(0, 20)) {
      const n = num(v, 0, 1e6)
      if (n !== null && k.length <= 40 && /^[a-z_]+$/.test(k)) counts[k] = n
    }
  }
  return {
    itinerary: {
      date: it.date,
      weekday: it.weekday as Weekday,
      start,
      end,
      start_zone: startZone,
      end_zone: str(it.end_zone, 80) ?? startZone,
      group,
      stops,
      legs,
      suggested_departure: hhmm(it.suggested_departure),
      finish: hhmm(it.finish),
      total_fare_inr: total,
      travel_minutes_high: num(it.travel_minutes_high, 0, 1e5) ?? 0,
    },
    dropped,
    filtered_counts: counts,
    source: typeof x.source === 'string' && SOURCES.has(x.source) ? (x.source as ItineraryResponse['source']) : 'baseline',
    fallback_reason: nstr(x.fallback_reason, 120),
    note: str(x.note, TEXT) ?? '',
    notes,
    verification_mix: mix,
    why_fallback: nstr(x.why_fallback, 20),
  }
}

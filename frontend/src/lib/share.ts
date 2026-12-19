import type { Group, ItineraryRequest, ItineraryResponse } from './api'
import { cleanName } from './savedPlans'
import { isPlaceStop } from './stops'
import { HHMM, INTEREST, isDate, isObj, parseJson, PLACE_ID } from './safeJson'

/**
 * Share links and plan files. A plan travels as a short code: date, hours, start area, group, interests
 * (the mood) and the stops in order with their visit times. Only ids and settings travel, never names,
 * fares or text, so a tampered link cannot make the page show anything the server did not say: the
 * receiving page re-times the stops through POST /api/itinerary, which ignores ids it does not know.
 */
export const SHARE_PATH = '/share'
export const MAX_SHARE_STOPS = 30
const MAX_CODE = 4000
const MAX_FILE_CHARS = 64 * 1024
export const FILE_FORMAT = 'jamsphere-plan'

const GROUP_LETTER: Record<Group, string> = { kids: 'k', seniors: 's', couple: 'c', friends: 'f', solo: 'o' }
const LETTER_GROUP = Object.fromEntries(Object.entries(GROUP_LETTER).map(([g, l]) => [l, g])) as Record<string, Group>

export interface SharedPlan {
  request: ItineraryRequest
  stops: { id: string; time: string }[]
}

export type ShareError = 'missing' | 'malformed' | 'too_many' | 'too_large'
export type Decoded = { ok: true; plan: SharedPlan } | { ok: false; error: ShareError }

export const SHARE_ERROR: Record<ShareError, string> = {
  missing: 'This link has no plan in it. Ask for the link again, or plan a day yourself.',
  malformed: 'This plan link is broken or incomplete, so it cannot be opened. Ask for the link again.',
  too_many: `This link has more than ${MAX_SHARE_STOPS} stops, more than a day can hold, so it was not opened.`,
  too_large: 'This plan link is too long to be a JamSphere plan, so it was not opened.',
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(code: string): string {
  const bin = atob(code.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
}

const compactTime = (t: string) => t.replace(':', '')
const fullTime = (t: string) => `${t.slice(0, 2)}:${t.slice(2)}`

/** The code for a plan: stops in order with their visit start times. */
export function encodePlan(request: ItineraryRequest, response: ItineraryResponse): string {
  const payload = {
    v: 1,
    d: request.date,
    t: `${compactTime(request.start_time)}-${compactTime(request.end_time)}`,
    z: request.start_zone,
    g: request.group.map((g) => GROUP_LETTER[g]).join(''),
    i: request.interests,
    // Only places travel; the free lunch slot has no id and the server adds lunch again when it re-times.
    p: response.itinerary.stops
      .filter(isPlaceStop)
      .slice(0, MAX_SHARE_STOPS)
      .map((s) => `${s.id}@${compactTime(s.visit_start)}`),
  }
  return toBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
}

export function shareUrl(code: string, origin = window.location.origin): string {
  return `${origin}${SHARE_PATH}#p=${code}`
}

const CODE = /^[A-Za-z0-9_-]+$/
const TIMES = /^(\d{4})-(\d{4})$/
const STOP = /^([a-z0-9][a-z0-9-]{0,79})@(\d{4})$/

/** Checks everything; returns a fresh SharedPlan or an error. Never throws. */
export function decodePlan(code: unknown): Decoded {
  if (typeof code !== 'string' || !code) return { ok: false, error: 'missing' }
  if (code.length > MAX_CODE) return { ok: false, error: 'too_large' }
  if (!CODE.test(code)) return { ok: false, error: 'malformed' }
  let raw: unknown
  try {
    raw = parseJson(fromBase64Url(code), MAX_CODE)
  } catch {
    return { ok: false, error: 'malformed' }
  }
  if (!isObj(raw) || raw.v !== 1) return { ok: false, error: 'malformed' }
  if (Array.isArray(raw.p) && raw.p.length > MAX_SHARE_STOPS) return { ok: false, error: 'too_many' }
  const times = typeof raw.t === 'string' ? TIMES.exec(raw.t) : null
  const start = times ? fullTime(times[1]) : ''
  const end = times ? fullTime(times[2]) : ''
  const zone = typeof raw.z === 'string' && raw.z.length <= 80 && raw.z.trim() ? raw.z : null
  const letters = typeof raw.g === 'string' && raw.g.length <= 5 ? [...raw.g] : null
  const group = letters?.map((l) => LETTER_GROUP[l]).filter(Boolean) ?? []
  const interests = Array.isArray(raw.i) && raw.i.length <= 20 ? raw.i : null
  if (!isDate(raw.d) || !HHMM.test(start) || !HHMM.test(end) || end <= start || !zone) return { ok: false, error: 'malformed' }
  if (!letters || !group.length || group.length !== letters.length || new Set(group).size !== group.length) return { ok: false, error: 'malformed' }
  if (!interests || !interests.every((i): i is string => typeof i === 'string' && i.length <= 40 && INTEREST.test(i))) return { ok: false, error: 'malformed' }
  if (!Array.isArray(raw.p) || !raw.p.length) return { ok: false, error: 'malformed' }
  const stops: SharedPlan['stops'] = []
  for (const s of raw.p) {
    const m = typeof s === 'string' && s.length <= 90 ? STOP.exec(s) : null
    if (!m || !PLACE_ID.test(m[1]) || !HHMM.test(fullTime(m[2]))) return { ok: false, error: 'malformed' }
    if (stops.some((x) => x.id === m[1])) return { ok: false, error: 'malformed' }
    stops.push({ id: m[1], time: fullTime(m[2]) })
  }
  return {
    ok: true,
    plan: { request: { date: raw.d, start_time: start, end_time: end, start_zone: zone, group, interests: [...interests] }, stops },
  }
}

/** The code from a location hash like #p=CODE. Anything else in the hash is ignored. */
export function codeFromHash(hash: string): string | null {
  if (hash.length > MAX_CODE + 10) return hash.slice(0, 3) === '#p=' ? hash.slice(3) : null
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  return params.get('p')
}

/** A plan file: the share code plus a name and, for people reading the file, the stop names. */
export function planFile(name: string, request: ItineraryRequest, response: ItineraryResponse): string {
  const file = {
    format: FILE_FORMAT,
    version: 1,
    name,
    share: encodePlan(request, response),
    note: 'A JamSphere plan. Open JamSphere, go to My plans and choose Import to open it.',
    stops: response.itinerary.stops.map((s) => `${s.visit_start} ${s.name}`),
  }
  return JSON.stringify(file, null, 2)
}

export function fileName(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return `jamsphere-${slug || 'plan'}.json`
}

export type Imported = { ok: true; name: string | null; code: string } | { ok: false; message: string }

/** Reads an imported plan file. Checks size, format and the share code inside it. */
export function readPlanFile(text: string): Imported {
  const bad = { ok: false as const, message: 'This file is not a JamSphere plan, or it is damaged. Nothing was imported.' }
  if (text.length > MAX_FILE_CHARS) return { ok: false, message: 'This file is too large to be a JamSphere plan. Nothing was imported.' }
  let raw: unknown
  try {
    raw = parseJson(text, MAX_FILE_CHARS)
  } catch {
    return bad
  }
  if (!isObj(raw) || raw.format !== FILE_FORMAT || raw.version !== 1 || typeof raw.share !== 'string') return bad
  const decoded = decodePlan(raw.share)
  if (!decoded.ok) return decoded.error === 'too_many' ? { ok: false, message: SHARE_ERROR.too_many } : bad
  return { ok: true, name: cleanName(raw.name), code: raw.share }
}

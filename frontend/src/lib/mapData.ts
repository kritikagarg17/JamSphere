/**
 * Pure builders that turn API data into what the map draws. No Leaflet here, so they are easy to test.
 * A place without coordinates is never guessed: it is left off the map and counted in `missing`.
 */
import type { LatLng, Place, Stop, Verification, Zone } from './api'
import { isPlaceStop, pinNumbers } from './stops'

export type Point = [number, number]
export type Bounds = [Point, Point]

export interface StopPin {
  id: string
  order: number
  name: string
  lat: number
  lng: number
}

export interface PlacePin {
  id: string
  name: string
  area: string | null
  category: string | null
  verification: Verification | null
  lastVerified: string | null
  lat: number
  lng: number
}

/** Start or end of the day: the approximate centre of a zone, never a real address. */
export interface ZonePin {
  kind: 'start' | 'end' | 'start-end'
  zone: string
  label: string
  lat: number
  lng: number
}

/** Jamshedpur, roughly Bistupur. Used only to frame an empty map. */
export const CITY_CENTRE: Point = [22.8, 86.18]

const valid = (lat: unknown, lng: unknown): boolean =>
  typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180

/**
 * Numbered pins in visit order, numbered as the timeline numbers them (places only). A lunch at a food place
 * is a pin like any stop; the free lunch slot names no place, so it has no pin and is not "missing".
 * Stops at a place without coordinates are listed in `missing` by name.
 */
export function stopPins(stops: Stop[]): { pins: StopPin[]; missing: string[] } {
  const pins: StopPin[] = []
  const missing: string[] = []
  const numbers = pinNumbers(stops)
  for (const s of [...stops].sort((a, b) => a.order - b.order)) {
    if (!isPlaceStop(s)) continue
    const order = numbers.get(s.order) as number
    if (valid(s.lat, s.lng)) pins.push({ id: s.id, order, name: s.name, lat: s.lat as number, lng: s.lng as number })
    else missing.push(s.name)
  }
  return { pins, missing }
}

/** One small pin per place, coloured by its first category. */
export function placePins(places: Place[]): { pins: PlacePin[]; missing: number } {
  const pins: PlacePin[] = []
  let missing = 0
  for (const p of places) {
    if (!valid(p.lat, p.lng)) {
      missing++
      continue
    }
    pins.push({
      id: p.id,
      name: p.name,
      area: p.area,
      category: p.category?.[0] ?? null,
      verification: p.verification,
      lastVerified: p.last_verified,
      lat: p.lat as number,
      lng: p.lng as number,
    })
  }
  return { pins, missing }
}

export const zoneLabel = (zone: string) => `approx. centre of ${zone}`

/** Start and end markers from the zones' derived centres. Same zone gives one combined marker; unknown centre gives none. */
export function zonePins(zones: Zone[] | null | undefined, startZone: string, endZone: string): ZonePin[] {
  const centre = (name: string): LatLng | null => {
    const c = zones?.find((z) => z.name === name)?.centre
    return c && valid(c.lat, c.lng) ? c : null
  }
  const pin = (kind: ZonePin['kind'], zone: string): ZonePin[] => {
    const c = centre(zone)
    return c ? [{ kind, zone, label: zoneLabel(zone), lat: c.lat, lng: c.lng }] : []
  }
  if (startZone === endZone) return pin('start-end', startZone)
  return [...pin('start', startZone), ...pin('end', endZone)]
}

/** The straight-line route: start, stops in visit order, end. Not a road route. */
export function routePoints(pins: StopPin[], zones: ZonePin[] = []): Point[] {
  const start = zones.find((z) => z.kind === 'start' || z.kind === 'start-end')
  const end = zones.find((z) => z.kind === 'end' || z.kind === 'start-end')
  const pts: Point[] = pins.map((p) => [p.lat, p.lng])
  if (!pts.length) return []
  if (start) pts.unshift([start.lat, start.lng])
  if (end) pts.push([end.lat, end.lng])
  return pts
}

/** South-west and north-east corners around the points, or null for none. */
export function boundsOf(points: Point[]): Bounds | null {
  if (!points.length) return null
  let [s, w] = points[0]
  let [n, e] = points[0]
  for (const [lat, lng] of points) {
    s = Math.min(s, lat)
    n = Math.max(n, lat)
    w = Math.min(w, lng)
    e = Math.max(e, lng)
  }
  return [
    [s, w],
    [n, e],
  ]
}

/** The first `t` (0..1) of a polyline by length, for the draw-on. Planar distance is fine at city scale. */
export function partialPath(points: Point[], t: number): Point[] {
  if (points.length < 2 || t >= 1) return points
  if (t <= 0) return points.slice(0, 1)
  const seg = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]))
  let left = seg.reduce((a, b) => a + b, 0) * t
  const out: Point[] = [points[0]]
  for (let i = 0; i < seg.length; i++) {
    const [a, b] = [points[i], points[i + 1]]
    if (left >= seg[i]) {
      out.push(b)
      left -= seg[i]
      continue
    }
    const k = seg[i] ? left / seg[i] : 0
    out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k])
    break
  }
  return out
}

/** Text for marker HTML. Leaflet divIcons take strings, so names are escaped here. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

/** Great-circle distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

export const NEAREST_ZONE_MAX_KM = 25

/**
 * The zone whose derived centre is closest to the position, or null when every centre is further than `maxKm`
 * (the visitor is outside Jamshedpur) or no zone has a centre. Exactly `maxKm` still counts as near.
 */
export function nearestZone(position: LatLng, zones: Zone[] | null | undefined, maxKm = NEAREST_ZONE_MAX_KM): { zone: string; km: number } | null {
  if (!valid(position.lat, position.lng)) return null
  let best: { zone: string; km: number } | null = null
  for (const z of zones ?? []) {
    if (!z.centre || !valid(z.centre.lat, z.centre.lng)) continue
    const km = distanceKm(position, z.centre)
    if (km <= maxKm && (!best || km < best.km)) best = { zone: z.name, km }
  }
  return best
}

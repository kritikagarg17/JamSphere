/**
 * Typed client for core-api. In dev, Vite proxies /api and /health to core-api on port 5000.
 * Every failure becomes an ApiError with the server's {error:{code,message}} shape.
 * If core-api cannot be reached, reachability flips to false so the shell can show a banner.
 */

export type Verification = 'unverified' | 'spot-checked' | 'visited'
export type Access = 'regular' | 'exterior_only' | 'event_based'
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export type Month = 'jan' | 'feb' | 'mar' | 'apr' | 'may' | 'jun' | 'jul' | 'aug' | 'sep' | 'oct' | 'nov' | 'dec'
export type Group = 'kids' | 'seniors' | 'couple' | 'friends' | 'solo'
export type Range = { low: number | null; high: number | null }

export type ApiErrorBody = { error: { code: string; message: string } }

/** A photo row from place_media.csv. credit and license are always present. */
export interface Photo {
  file: string
  caption: string | null
  credit: string
  license: string
  source_url: string | null
}

/** A site-level photo (not tied to a place) from place_media.csv, served by GET /api/site-photos. */
export interface SitePhoto extends Photo {
  id: string
}

/** A story row from place_stories.csv. Text fields are null when the source says nothing about them. */
export interface Story {
  history: string | null
  culture: string | null
  food_notes: string | null
  source_url: string
  source_note: string
}

/** A chapter's picture from story_chapter_media.csv; photo comes from place_media.csv and is null when that row is missing. */
export interface ChapterPhoto {
  place_id: string
  order: number
  photo: Photo | null
}

/** A row from story_chapters.csv. Text fields are null when the CSV cell is empty. No year exists. */
export interface Chapter {
  chapter_id: string
  title: string
  history: string | null
  culture: string | null
  food_notes: string | null
  source_url: string
  source_note: string
  /** In story_chapter_media.csv order. Missing in old responses. */
  photos?: ChapterPhoto[]
}

/** Fields are null when the data does not know them; null fee means unknown, not free. */
export interface Place {
  id: string
  source_id?: string | null
  name: string
  category: string[] | null
  tags: string[] | null
  description: string | null
  lat: number | null
  lng: number | null
  altitude_m?: number | null
  area: string | null
  opening_hours: Partial<Record<Weekday, string[]>> | null
  access?: Access | null
  closed_days: Weekday[] | null
  avg_visit_minutes: number | null
  entry_fee_inr: number | null
  best_season: Month[] | null
  avoid_season: Month[] | null
  kid_friendly: boolean | null
  senior_friendly: boolean | null
  walking_effort: string | null
  needs_cab: boolean | null
  local_favorite: boolean | null
  hidden_gem: boolean | null
  iconic: boolean | null
  visitor_tip: string | null
  notes?: string | null
  last_verified: string | null
  verified_source: string | null
  verification: Verification | null
  aliases?: string[] | null
  /** From place_media.csv; empty when there are none. Older servers may omit it. */
  photos?: Photo[]
  /** From place_stories.csv; null when there is no sourced story. */
  story?: Story | null
}

export interface PlaceList {
  count: number
  total: number
  limit: number
  offset: number
  places: Place[]
}

export interface PlaceFilters {
  q?: string
  category?: string
  area?: string
  open_at?: string
  kid_friendly?: boolean
  senior_friendly?: boolean
  max_fee?: number
  verification?: Verification
  limit?: number
  offset?: number
}

export type LatLng = { lat: number; lng: number }

export interface Zone {
  name: string
  areas: string[]
  /** Average position of the zone's places (derived, approximate). null when the zone has no places. */
  centre?: LatLng | null
}

export interface Travel {
  from_zone: string
  to_zone: string
  distance_km: number | null
  minutes: Range
  cab_recommended: boolean
  fares_inr: Record<string, Range & { note?: string | null }>
  fare_source?: string | null
  fare_source_published?: string | null
  distance_time_source?: string | null
  practical_notes?: string | null
  note: string
}

export interface ItineraryRequest {
  date: string
  start_time: string
  end_time: string
  start_zone: string
  group: Group[]
  interests: string[]
  exclude_ids?: string[]
  max_stops?: number
}

/** Ranking scores exist in the response but are never displayed, so they are not typed here. */
export interface Stop {
  order: number
  id: string
  name: string
  area: string | null
  zone: string
  arrive: string
  visit_start: string
  depart: string
  wait_minutes: number
  visit_minutes: number
  open_window: string | null
  entry_fee_inr: number | null
  access: Access | null
  verification: Verification | null
  last_verified: string | null
  verified_source: string | null
  /** Copied from the place for the map. Older servers omit them. */
  lat?: number | null
  lng?: number | null
}

export interface Leg {
  from: string
  to: string
  mode: string
  mode_reason: string | null
  minutes: Range
  fare_inr: Range
  fare_note: string | null
  same_zone: boolean
  verification: string | null
}

export interface ItineraryResponse {
  itinerary: {
    date: string
    weekday: Weekday
    start: string
    end: string
    start_zone: string
    end_zone: string
    group: Group[]
    stops: Stop[]
    legs: Leg[]
    suggested_departure: string | null
    finish: string | null
    total_fare_inr: Range
    travel_minutes_high: number
  }
  dropped: { id: string; name: string; reason: string; detail: string }[]
  filtered_counts: Record<string, number>
  source: 'recommender' | 'baseline'
  fallback_reason: string | null
  note: string
  notes: string[]
  verification_mix: Record<Verification, number>
}

export const UNREACHABLE = 'core_api_unreachable'

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  constructor(code: string, message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

/* Reachability store, read by the shell banner through useSyncExternalStore. */
let reachable = true
const listeners = new Set<() => void>()
function setReachable(value: boolean) {
  if (value === reachable) return
  reachable = value
  listeners.forEach((l) => l())
}
export const reachability = {
  get: () => reachable,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  /** For tests. */
  reset: () => setReachable(true),
}

function isErrorBody(body: unknown): body is ApiErrorBody {
  const e = (body as ApiErrorBody | null)?.error
  return typeof e?.code === 'string' && typeof e?.message === 'string'
}

type Query = Record<string, string | number | boolean | undefined>

function withQuery(path: string, query?: Query) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') params.set(k, String(v))
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

export function createApiClient(options: { baseUrl?: string; fetch?: typeof fetch } = {}) {
  const base = options.baseUrl ?? ''
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response
    try {
      res = await doFetch(base + path, { headers: { Accept: 'application/json', ...init?.headers }, ...init })
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err
      setReachable(false)
      throw new ApiError(UNREACHABLE, 'JamSphere cannot reach its server right now.', 0)
    }
    const body: unknown = await res.json().catch(() => null)
    if (res.ok && body !== null) {
      setReachable(true)
      return body as T
    }
    if (isErrorBody(body)) {
      setReachable(true)
      throw new ApiError(body.error.code, body.error.message, res.status)
    }
    // No JSON error body: a gateway or the dev proxy answered because core-api is down.
    if (res.status >= 500 || res.status === 0) {
      setReachable(false)
      throw new ApiError(UNREACHABLE, 'JamSphere cannot reach its server right now.', res.status)
    }
    throw new ApiError('bad_response', `Unexpected response (${res.status})`, res.status)
  }

  return {
    health: (signal?: AbortSignal) => request<{ status: string; service: string }>('/health', { signal }),
    places: (filters: PlaceFilters = {}, signal?: AbortSignal) =>
      request<PlaceList>(withQuery('/api/places', filters as Query), { signal }),
    /** Every matching place, fetched page by page (the API caps a page at 100). */
    async allPlaces(filters: Omit<PlaceFilters, 'limit' | 'offset'> = {}, signal?: AbortSignal): Promise<Place[]> {
      const out: Place[] = []
      for (;;) {
        const page = await request<PlaceList>(withQuery('/api/places', { ...filters, limit: 100, offset: out.length } as Query), { signal })
        out.push(...page.places)
        if (page.count === 0 || out.length >= page.total) return out
      }
    },
    place: (id: string, signal?: AbortSignal) => request<Place>(`/api/places/${encodeURIComponent(id)}`, { signal }),
    zones: (signal?: AbortSignal) => request<{ count: number; zones: Zone[] }>('/api/zones', { signal }),
    travel: (fromZone: string, toZone: string, signal?: AbortSignal) =>
      request<Travel>(withQuery('/api/travel', { from_zone: fromZone, to_zone: toZone }), { signal }),
    sitePhotos: (signal?: AbortSignal) => request<{ count: number; photos: SitePhoto[] }>('/api/site-photos', { signal }),
    story: (signal?: AbortSignal) => request<{ count: number; chapters: Chapter[] }>('/api/story', { signal }),
    chapter: (id: string, signal?: AbortSignal) => request<Chapter>(`/api/story/${encodeURIComponent(id)}`, { signal }),
    itinerary: (body: ItineraryRequest, signal?: AbortSignal) =>
      request<ItineraryResponse>('/api/itinerary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal,
      }),
  }
}

export type ApiClient = ReturnType<typeof createApiClient>

export const api = createApiClient({ baseUrl: import.meta.env.VITE_API_BASE ?? '' })

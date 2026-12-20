/**
 * Typed client for core-api. In dev, Vite proxies /api and /health to core-api on port 5000.
 * Every failure becomes an ApiError with the server's {error:{code,message}} shape.
 * If core-api cannot be reached, reachability flips to false so the shell can show a banner.
 * With wake options (the deployed client), a slow or sleeping server shows a waking note and is retried
 * with backoff on network errors and 502/503/504 only, for up to budgetMs, before the normal error.
 */

/** The browser says it has no connection (same rule as lib/online.ts; kept here so this file imports nothing). */
const isOffline = () => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine === false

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
  /** A shared plan: time exactly these places, in this order (unknown ids are left out by the server). */
  place_ids?: string[]
}

/** POST /api/parse-query: what the rule-based parser understood from a visitor's sentence (docs/query-parser.md). */
export type ParseField = 'interest' | 'category' | 'group' | 'time' | 'start_time' | 'end_time' | 'hours' | 'days' | 'date' | 'fee'
export interface ParseChip {
  field: ParseField
  value: string | number | { window: string; start: string; end: string }
  label: string
  /** The visitor's own words (normalised), shown beside the label. */
  source: string
  /** hi for Devanagari, hi-Latn for Hindi in Roman letters, en, or null when unknown. */
  lang: string | null
  /** form: fills a planner field. noted: understood, but the planner cannot use it yet. */
  use: 'form' | 'noted'
}
export interface ParseResult {
  chips: ParseChip[]
  declined: { field: string; value: string; label: string; source: string; lang: string | null }[]
  ignored: { word: string; lang: string | null }[]
  truncated: boolean
  nothing_understood: boolean
  prompt: string | null
}

/** Ranking scores exist in the response but are never displayed, so they are not typed here. */
export interface Stop {
  order: number
  /** visit, or lunch on days longer than six hours. Older servers and saved plans omit it: read it as visit. */
  kind?: 'visit' | 'lunch'
  /** null only for the free "Lunch break" slot, which names no place. */
  id: string | null
  name: string
  area: string | null
  zone: string | null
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
  /** Why this stop. null for the free lunch slot; older servers, saved plans and old links omit it. */
  why?: Why | null
}

/** template: written from our place data. ai: AI-assisted wording, checked against the same data. */
export interface Why {
  text: string
  source: 'template' | 'ai'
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
  source: 'recommender' | 'baseline' | 'shared'
  fallback_reason: string | null
  note: string
  notes: string[]
  verification_mix: Record<Verification, number>
  /** Why the AI wording was not used: disabled, cap, timeout, error or rejected. Older servers omit it. */
  why_fallback?: string | null
}

/** One planner interest word from GET /api/interests. places: how many places it matches. */
export interface Interest {
  id: string
  label: string
  places: number
}

/** GET /api/interests gives up after this long; the planner then keeps its built-in chips. */
/** One note from data/local_notes.csv, exactly as written, with its sources and the day it was checked. */
export interface AskNote {
  id: string
  topic: string
  /** The whole note, as written. */
  text: string
  /** Its 1 or 2 sentences that best match the question, verbatim (the short answer). */
  excerpt: string
  /** Distinct links, in order. */
  sources: string[]
  /** The same links, each with a label no other source of this note has ("tatazoo.in · Plan your visit"). */
  source_links: { url: string; label: string }[]
  date_checked: string
  /** For example "checked 19 Dec 2026". */
  checked: string
  can_change: boolean
  /** "This can change, please confirm before you go." when can_change, else null. */
  caution: string | null
  score: number
}

/** A note that came close to a question it could not answer: its short label and its own verbatim short answer. */
export interface AskNearNote extends AskNote {
  /** For example "Railway station", "Zoo", "Dalma". */
  label: string
}

export interface AskResponse {
  status: 'answered' | 'no_note'
  /** The top note's excerpt as written, its checked AI wording when ai.used, or "I don't have a note on that." */
  answer: string
  notes: AskNote[]
  ai: { used: boolean; fallback: string | null }
  /** no_note only: up to 3 "Closest topics we have notes on". Not an answer to the question. */
  near?: AskNearNote[]
  /** no_note for a browsing or listing question only: Discover and Plan my day. The page shows only /discover and
   *  /plan, matched by exact path (pages/Ask.tsx, askLinks); anything else here is ignored. */
  links?: { label: string; to: string }[]
  /** words: word matching; hybrid: word matching, then meaning (embeddings). fallback says why hybrid was not used. */
  retrieval?: { mode: 'words' | 'hybrid'; fallback: string | null }
}

export const INTERESTS_TIMEOUT_MS = 4_000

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

/*
 * Waking store. Free hosting puts core-api to sleep after 15 idle minutes; waking takes about a minute.
 * While any request is slow (over slowMs) or retrying, waking is true and the shell shows a calm note.
 */
let wakingCount = 0
const wakingListeners = new Set<() => void>()
function changeWaking(delta: 1 | -1) {
  const before = wakingCount > 0
  wakingCount = Math.max(0, wakingCount + delta)
  if (before !== wakingCount > 0) wakingListeners.forEach((l) => l())
}
export const waking = {
  get: () => wakingCount > 0,
  subscribe(listener: () => void) {
    wakingListeners.add(listener)
    return () => wakingListeners.delete(listener)
  },
  /** For tests. */
  reset() {
    wakingCount = 1
    changeWaking(-1)
  },
}

export interface WakeOptions {
  /** A request slower than this shows the waking note. */
  slowMs: number
  /** Retries stop, and the normal error shows, once this much time has passed since the first attempt. */
  budgetMs: number
  /** Waits between attempts; the last one repeats. */
  backoffMs: number[]
}

/** For the deployed app on free hosting. Tests build clients without retries unless they pass these. */
export const WAKE_DEFAULTS: WakeOptions = { slowMs: 3_000, budgetMs: 90_000, backoffMs: [1_000, 2_000, 4_000, 8_000, 15_000] }

/** Time a final try gets before the budget runs out. */
const LAST_TRY_MS = 2_000

/** Only these mean the server is asleep or not up yet. 4xx and other 5xx are real answers: never retried. */
const RETRY_STATUSES = new Set([502, 503, 504])

type Query = Record<string, string | number | boolean | undefined>

function withQuery(path: string, query?: Query) {
  const params = new URLSearchParams()
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') params.set(k, String(v))
  const qs = params.toString()
  return qs ? `${path}?${qs}` : path
}

const unreachable = (status: number) => new ApiError(UNREACHABLE, 'JamSphere cannot reach its server right now.', status)

function abortError() {
  return new DOMException('The operation was aborted.', 'AbortError')
}

/** Resolves after ms, or rejects with an AbortError as soon as signal aborts. */
function pause(ms: number, signal?: AbortSignal | null) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError())
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      done()
      reject(abortError())
    }
    const timer = setTimeout(() => {
      done()
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

type Attempt<T> = { ok: true; value: T } | { ok: false; error: ApiError; retry: boolean }

export function createApiClient(options: { baseUrl?: string; fetch?: typeof fetch; wake?: WakeOptions } = {}) {
  const base = options.baseUrl ?? ''
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const wake = options.wake

  /** One try. Aborts are rethrown; everything else becomes an Attempt. Does not touch the stores. */
  async function attempt<T>(path: string, init: RequestInit | undefined, signal: AbortSignal | undefined): Promise<Attempt<T>> {
    let res: Response
    try {
      res = await doFetch(base + path, { headers: { Accept: 'application/json', ...init?.headers }, ...init, signal })
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err
      return { ok: false, error: unreachable(0), retry: true }
    }
    const body: unknown = await res.json().catch(() => null)
    if (res.ok && body !== null) return { ok: true, value: body as T }
    const retry = RETRY_STATUSES.has(res.status)
    if (isErrorBody(body)) return { ok: false, error: new ApiError(body.error.code, body.error.message, res.status), retry }
    // No JSON error body: a gateway or the dev proxy answered because core-api is down or asleep.
    if (res.status >= 500 || res.status === 0) return { ok: false, error: unreachable(res.status), retry }
    return { ok: false, error: new ApiError('bad_response', `Unexpected response (${res.status})`, res.status), retry: false }
  }

  function settle<T>(result: Attempt<T>): T {
    if (result.ok) {
      setReachable(true)
      return result.value
    }
    // Offline, the browser has no connection: the server is not the one away, so no "not answering" banner.
    setReachable(result.error.code !== UNREACHABLE || isOffline())
    throw result.error
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const outer = init?.signal ?? undefined
    if (!wake) return settle(await attempt<T>(path, init, outer))

    // Retrying: one controller for the whole budget, so a request that hangs past it is cut off too.
    const ctl = new AbortController()
    const forward = () => ctl.abort()
    outer?.addEventListener('abort', forward, { once: true })
    if (outer?.aborted) ctl.abort()
    let isWaking = false
    const startWaking = () => {
      if (!isWaking) {
        isWaking = true
        changeWaking(1)
      }
    }
    const started = Date.now()
    const slowTimer = setTimeout(() => {
      if (!isOffline()) startWaking()
    }, wake.slowMs)
    let outOfTime = false
    const budgetTimer = setTimeout(() => {
      outOfTime = true
      ctl.abort()
    }, wake.budgetMs)
    try {
      for (let n = 0; ; n++) {
        let result: Attempt<T>
        try {
          result = await attempt<T>(path, init, ctl.signal)
        } catch (err) {
          if (outOfTime && !outer?.aborted) return settle<T>({ ok: false, error: unreachable(0), retry: false })
          throw err
        }
        // Offline, retrying cannot help and the waking note would be wrong: fail at once with the normal error.
        if (result.ok || !result.retry || isOffline()) return settle(result)
        // The last wait is shortened so a final try still gets about 2 s before the budget runs out.
        const left = wake.budgetMs - (Date.now() - started) - LAST_TRY_MS
        const delay = Math.min(wake.backoffMs[Math.min(n, wake.backoffMs.length - 1)], left)
        if (delay <= 0) return settle(result)
        startWaking()
        try {
          await pause(delay, ctl.signal)
        } catch (err) {
          if (outOfTime && !outer?.aborted) return settle(result)
          throw err
        }
      }
    } finally {
      clearTimeout(slowTimer)
      clearTimeout(budgetTimer)
      outer?.removeEventListener('abort', forward)
      if (isWaking) changeWaking(-1)
    }
  }

  /**
   * One try with its own timeout that never touches the reachability or waking stores, so it can never
   * show a banner. For optional data the page works without.
   */
  async function quiet<T>(path: string, timeoutMs: number, outer?: AbortSignal): Promise<T> {
    const ctl = new AbortController()
    const forward = () => ctl.abort()
    outer?.addEventListener('abort', forward, { once: true })
    if (outer?.aborted) ctl.abort()
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      ctl.abort()
    }, timeoutMs)
    try {
      const result = await attempt<T>(path, undefined, ctl.signal)
      if (result.ok) return result.value
      throw result.error
    } catch (err) {
      if (timedOut && !outer?.aborted) throw unreachable(0)
      throw err
    } finally {
      clearTimeout(timer)
      outer?.removeEventListener('abort', forward)
    }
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
    /** Quiet: no retries, no waking note, no unreachable banner. Rejects after timeoutMs. */
    interests: (signal?: AbortSignal, timeoutMs = INTERESTS_TIMEOUT_MS) =>
      quiet<{ count: number; interests: Interest[] }>('/api/interests', timeoutMs, signal),
    sitePhotos: (signal?: AbortSignal) => request<{ count: number; photos: SitePhoto[] }>('/api/site-photos', { signal }),
    story: (signal?: AbortSignal) => request<{ count: number; chapters: Chapter[] }>('/api/story', { signal }),
    chapter: (id: string, signal?: AbortSignal) => request<Chapter>(`/api/story/${encodeURIComponent(id)}`, { signal }),
    parseQuery: (text: string, signal?: AbortSignal) =>
      request<ParseResult>('/api/parse-query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ text }),
        signal,
      }),
    /** The question is sent once per tap and never stored (see /privacy). */
    ask: (question: string, signal?: AbortSignal) =>
      request<AskResponse>('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ question }),
        signal,
      }),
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

const API_BASE = import.meta.env.VITE_API_BASE ?? ''

export const api = createApiClient({ baseUrl: API_BASE, wake: WAKE_DEFAULTS })

/**
 * Fire-and-forget GET /health on app start, so a sleeping core-api (and, through it, ai-service) starts
 * waking while the visitor reads the first screen. Never shows anything and never throws.
 */
export function wakeServer(doFetch: typeof fetch = (...args) => fetch(...args), baseUrl = API_BASE) {
  try {
    void doFetch(baseUrl + '/health', { headers: { Accept: 'application/json' } }).catch(() => {})
  } catch {
    // A fetch that throws synchronously changes nothing: the first real request will wake the server.
  }
}

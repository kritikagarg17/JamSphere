import type { ItineraryRequest, ItineraryResponse } from './api'
import { formatDate } from './format'
import { cleanRequest, cleanResponse } from './planSchema'
import { isObj, parseJson, str } from './safeJson'

/**
 * Plans the visitor saved, in localStorage on this device only (no accounts). Versioned key; v1 entries
 * (the old auto-saved list) are moved over once by migrateStorage(). Every read is schema-checked, so a
 * corrupt, oversized or tampered entry is skipped, never rendered.
 */
export const SAVED_KEY = 'jamsphere.savedPlans.v2'
export const LEGACY_SAVED_KEY = 'jamsphere.savedPlans.v1'
export const SAVED_LIMIT = 20
/** One plan, serialised. A normal plan is 5-10 KB. */
export const MAX_PLAN_CHARS = 64 * 1024
/** The whole list, about 1 MB; browsers allow about 5 MB per site. */
export const MAX_TOTAL_CHARS = 1024 * 1024
export const NAME_MAX = 60

export interface SavedPlan {
  id: string
  name: string
  savedAt: string
  request: ItineraryRequest
  response: ItineraryResponse
}

export type SaveResult = { ok: true; plan: SavedPlan } | { ok: false; reason: 'full' | 'too_large' | 'storage' }

export function storage(): Storage | null {
  try {
    const s = window.localStorage
    // Some browsers expose localStorage but throw on use (private mode, blocked cookies).
    s.getItem(SAVED_KEY)
    return s
  } catch {
    return null
  }
}

export function storageAvailable(): boolean {
  return storage() !== null
}

/** Trims, collapses spaces, drops control characters, caps the length. Empty becomes null. */
export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const name = raw.slice(0, 500).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
  return name || null
}

export function defaultName(request: ItineraryRequest): string {
  return `${formatDate(request.date) ?? request.date}, from ${request.start_zone}`
}

const ID = /^[a-z0-9-]{1,40}$/

export function cleanSaved(x: unknown): SavedPlan | null {
  if (!isObj(x)) return null
  const id = str(x.id, 40)
  const savedAt = str(x.savedAt, 40)
  const request = cleanRequest(x.request)
  const response = cleanResponse(x.response)
  if (!id || !ID.test(id) || !savedAt || Number.isNaN(Date.parse(savedAt)) || !request || !response) return null
  return { id, name: cleanName(x.name) ?? defaultName(request), savedAt, request, response }
}

function readList(store: Storage, key: string): SavedPlan[] {
  try {
    const raw = store.getItem(key)
    if (!raw) return []
    const parsed = parseJson(raw, MAX_TOTAL_CHARS * 2)
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const out: SavedPlan[] = []
    for (const item of parsed.slice(0, SAVED_LIMIT * 2)) {
      if (JSON.stringify(item ?? null).length > MAX_PLAN_CHARS) continue
      const plan = cleanSaved(item)
      if (plan && !seen.has(plan.id)) {
        seen.add(plan.id)
        out.push(plan)
      }
    }
    return out
  } catch {
    return []
  }
}

function writeList(store: Storage, plans: SavedPlan[]): boolean {
  const text = JSON.stringify(plans)
  if (text.length > MAX_TOTAL_CHARS) return false
  try {
    store.setItem(SAVED_KEY, text)
    return true
  } catch {
    return false
  }
}

/** Newest first. Any storage problem reads as an empty list. */
export function listSaved(): SavedPlan[] {
  const store = storage()
  return store ? readList(store, SAVED_KEY) : []
}

export function getSaved(id: string): SavedPlan | null {
  return listSaved().find((p) => p.id === id) ?? null
}

function newId(now: Date): string {
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${now.getTime().toString(36)}-${rand}`
}

/** Saves a new plan at the top. Refuses, rather than drops an older plan, when the list is full. */
export function savePlan(request: ItineraryRequest, response: ItineraryResponse, name?: string, now: Date = new Date()): SaveResult {
  const store = storage()
  if (!store) return { ok: false, reason: 'storage' }
  const plan = cleanSaved({ id: newId(now), name: name ?? defaultName(request), savedAt: now.toISOString(), request, response })
  if (!plan) return { ok: false, reason: 'too_large' }
  if (JSON.stringify(plan).length > MAX_PLAN_CHARS) return { ok: false, reason: 'too_large' }
  const plans = readList(store, SAVED_KEY)
  if (plans.length >= SAVED_LIMIT) return { ok: false, reason: 'full' }
  if (!writeList(store, [plan, ...plans])) return { ok: false, reason: 'too_large' }
  return { ok: true, plan }
}

export function renamePlan(id: string, name: string): boolean {
  const store = storage()
  const clean = cleanName(name)
  if (!store || !clean) return false
  const plans = readList(store, SAVED_KEY)
  if (!plans.some((p) => p.id === id)) return false
  return writeList(store, plans.map((p) => (p.id === id ? { ...p, name: clean } : p)))
}

export function deletePlan(id: string): boolean {
  const store = storage()
  if (!store) return false
  const plans = readList(store, SAVED_KEY)
  return writeList(store, plans.filter((p) => p.id !== id))
}

/** Moves v1 entries into the v2 list once, then removes the v1 key. Returns how many moved. */
export function migrateSavedV1(store: Storage): number {
  try {
    if (store.getItem(LEGACY_SAVED_KEY) === null) return 0
    const current = readList(store, SAVED_KEY)
    const ids = new Set(current.map((p) => p.id))
    const moved = readList(store, LEGACY_SAVED_KEY).filter((p) => !ids.has(p.id))
    const merged = [...current, ...moved].sort((a, b) => b.savedAt.localeCompare(a.savedAt)).slice(0, SAVED_LIMIT)
    while (merged.length && !writeList(store, merged)) merged.pop()
    store.removeItem(LEGACY_SAVED_KEY)
    return moved.length
  } catch {
    return 0
  }
}

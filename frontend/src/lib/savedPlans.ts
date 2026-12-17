import type { ItineraryRequest, ItineraryResponse } from './api'

export const SAVED_KEY = 'jamsphere.savedPlans.v1'
export const SAVED_LIMIT = 5

export interface SavedPlan {
  id: string
  savedAt: string
  request: ItineraryRequest
  response: ItineraryResponse
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function isSaved(x: unknown): x is SavedPlan {
  const p = x as SavedPlan | null
  return typeof p?.id === 'string' && typeof p.savedAt === 'string' && !!p.request && Array.isArray(p.response?.itinerary?.stops)
}

/** Newest first. Any storage problem reads as an empty list. */
export function listSaved(): SavedPlan[] {
  try {
    const raw = storage()?.getItem(SAVED_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(isSaved) : []
  } catch {
    return []
  }
}

export function getSaved(id: string): SavedPlan | null {
  return listSaved().find((p) => p.id === id) ?? null
}

/** Keeps the newest SAVED_LIMIT plans. Returns the saved entry, or null if storage is unavailable. */
export function savePlan(request: ItineraryRequest, response: ItineraryResponse, now: Date = new Date()): SavedPlan | null {
  const entry: SavedPlan = { id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, savedAt: now.toISOString(), request, response }
  try {
    const store = storage()
    if (!store) return null
    store.setItem(SAVED_KEY, JSON.stringify([entry, ...listSaved()].slice(0, SAVED_LIMIT)))
    return entry
  } catch {
    return null
  }
}

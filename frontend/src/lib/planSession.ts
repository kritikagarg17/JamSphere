import type { ItineraryRequest, ItineraryResponse } from './api'
import { FIELDS, TRIP_IDEAS, type PlanForm } from './planForm'
import { cleanRequest, cleanResponse } from './planSchema'
import { LEGACY_SAVED_KEY, migrateSavedV1, SAVED_KEY, storage as local } from './savedPlans'
import { parseJson, str } from './safeJson'

/**
 * The /plan form and its latest plan on this device (localStorage, versioned key), so leaving the page,
 * closing the tab or going offline and coming back shows the same day.
 * Only the form fields are kept (the chosen start zone included), never a shared position.
 */
export const SESSION_KEY = 'jamsphere.planDraft.v2'
/** Where v1 kept it, per tab: moved over once by migrateStorage(). */
export const LEGACY_SESSION_KEY = 'jamsphere.planSession'
const MAX_DRAFT_CHARS = 96 * 1024

/** Router state on links from a plan stop, so the place page can offer the way back. */
export const FROM_PLAN = { fromPlan: true } as const

export function cameFromPlan(state: unknown): boolean {
  return (state as { fromPlan?: unknown } | null)?.fromPlan === true
}

export interface PlanSession {
  form: PlanForm
  result: ItineraryResponse | null
  /** The request that made result. */
  request: ItineraryRequest | null
  /** The My plans entry for result, once the visitor saved it. */
  savedId: string | null
  /** The trip idea the form was filled from, if not edited since. */
  idea?: string | null
}

const storage = local

/** Copies only the known form fields, so nothing else can ride along into storage. */
function pickForm(x: unknown): PlanForm | null {
  const f = x as Record<string, unknown> | null
  if (!f || typeof f !== 'object') return null
  const out: Record<string, unknown> = {}
  for (const k of FIELDS) {
    const v = f[k]
    const list = k === 'group' || k === 'interests'
    if (list ? !(Array.isArray(v) && v.length <= 20 && v.every((s) => typeof s === 'string' && s.length <= 40)) : typeof v !== 'string' || v.length > 80)
      return null
    out[k] = list ? [...(v as string[])] : v
  }
  return out as unknown as PlanForm
}

function parseDraft(raw: string | null | undefined): PlanSession | null {
  if (!raw) return null
  const parsed = parseJson(raw, MAX_DRAFT_CHARS) as { v?: unknown; form?: unknown; result?: unknown; request?: unknown; savedId?: unknown; idea?: unknown } | null
  if (parsed?.v !== 1) return null
  const form = pickForm(parsed.form)
  if (!form) return null
  const result = parsed.result == null ? null : cleanResponse(parsed.result)
  const request = result && parsed.request != null ? cleanRequest(parsed.request) : null
  const savedId = result ? str(parsed.savedId, 40) : null
  const idea = TRIP_IDEAS.some((t) => t.id === parsed.idea) ? (parsed.idea as string) : null
  return { form, result, request, savedId: savedId && /^[a-z0-9-]+$/.test(savedId) ? savedId : null, idea }
}

/** Any storage problem, or a stored value of the wrong shape or size, reads as nothing stored. */
export function readPlanSession(): PlanSession | null {
  try {
    return parseDraft(storage()?.getItem(SESSION_KEY))
  } catch {
    return null
  }
}

/**
 * One-time move of v1 storage: the per-tab draft in sessionStorage and the v1 saved list.
 * Safe to call on every start; does nothing once the old keys are gone. Never throws.
 */
export function migrateStorage(): void {
  const store = storage()
  if (!store) return
  migrateSavedV1(store)
  try {
    const old = window.sessionStorage
    const raw = old.getItem(LEGACY_SESSION_KEY)
    if (raw === null) return
    old.removeItem(LEGACY_SESSION_KEY)
    if (store.getItem(SESSION_KEY)) return // a newer draft already exists here
    const draft = parseDraft(raw)
    if (draft) writePlanSession(draft)
  } catch {
    // sessionStorage blocked: nothing to move.
  }
}

export function writePlanSession(s: PlanSession): void {
  try {
    const form = pickForm(s.form)
    if (!form) return
    storage()?.setItem(SESSION_KEY, JSON.stringify({ v: 1, form, result: s.result, request: s.request, savedId: s.savedId, idea: s.idea ?? null }))
  } catch {
    // Blocked or full storage: the planner keeps working without it.
  }
}

export function clearPlanSession(): void {
  try {
    storage()?.removeItem(SESSION_KEY)
  } catch {
    // Nothing to clear.
  }
}

/** Every key that holds a plan: the saved list (all versions) and the planner's latest plan (all versions). */
const PLAN_KEY = /^jamsphere\.(savedPlans|planDraft|planSession)(\.|$)/

/**
 * "Delete all my saved plans": removes every JamSphere plan key from localStorage, including the latest plan
 * the planner kept, and the v1 per-tab draft in sessionStorage. Other settings (the map hint) stay.
 * Returns false if storage could not be cleared.
 */
export function deleteAllPlans(): boolean {
  let ok = true
  for (const get of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      const store = get()
      const keys: string[] = []
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i)
        if (k && PLAN_KEY.test(k)) keys.push(k)
      }
      for (const k of [...keys, SAVED_KEY, LEGACY_SAVED_KEY, SESSION_KEY, LEGACY_SESSION_KEY]) store.removeItem(k)
    } catch {
      ok = false
    }
  }
  return ok
}

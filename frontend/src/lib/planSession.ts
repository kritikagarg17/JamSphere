import type { ItineraryResponse } from './api'
import { FIELDS, TRIP_IDEAS, type PlanForm } from './planForm'

/**
 * The /plan form and its latest plan for this browser tab (sessionStorage), so leaving
 * the page and coming back shows the same day. Closing the tab ends it.
 * Only the form fields are kept (the chosen start zone included), never a shared position.
 */
export const SESSION_KEY = 'jamsphere.planSession'

/** Router state on links from a plan stop, so the place page can offer the way back. */
export const FROM_PLAN = { fromPlan: true } as const

export function cameFromPlan(state: unknown): boolean {
  return (state as { fromPlan?: unknown } | null)?.fromPlan === true
}

export interface PlanSession {
  form: PlanForm
  result: ItineraryResponse | null
  saved: boolean
  /** The trip idea the form was filled from, if not edited since. */
  idea?: string | null
}

function storage(): Storage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

/** Copies only the known form fields, so nothing else can ride along into storage. */
function pickForm(x: unknown): PlanForm | null {
  const f = x as Record<string, unknown> | null
  if (!f || typeof f !== 'object') return null
  const out: Record<string, unknown> = {}
  for (const k of FIELDS) {
    const v = f[k]
    const list = k === 'group' || k === 'interests'
    if (list ? !(Array.isArray(v) && v.every((s) => typeof s === 'string')) : typeof v !== 'string') return null
    out[k] = list ? [...(v as string[])] : v
  }
  return out as unknown as PlanForm
}

function isResult(x: unknown): x is ItineraryResponse {
  const r = x as ItineraryResponse | null
  return Array.isArray(r?.itinerary?.stops) && Array.isArray(r?.itinerary?.legs)
}

/** Any storage problem, or a stored value of the wrong shape, reads as nothing stored. */
export function readPlanSession(): PlanSession | null {
  try {
    const raw = storage()?.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { v?: unknown; form?: unknown; result?: unknown; saved?: unknown; idea?: unknown }
    if (parsed?.v !== 1) return null
    const form = pickForm(parsed.form)
    if (!form) return null
    const result = isResult(parsed.result) ? parsed.result : null
    const idea = TRIP_IDEAS.some((t) => t.id === parsed.idea) ? (parsed.idea as string) : null
    return { form, result, saved: result !== null && parsed.saved === true, idea }
  } catch {
    return null
  }
}

export function writePlanSession(s: PlanSession): void {
  try {
    const form = pickForm(s.form)
    if (!form) return
    storage()?.setItem(SESSION_KEY, JSON.stringify({ v: 1, form, result: s.result, saved: s.saved, idea: s.idea ?? null }))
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

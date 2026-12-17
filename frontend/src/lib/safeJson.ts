/**
 * Parsing for data JamSphere did not just make itself: localStorage, share links and imported files.
 * Nothing read here is trusted. Every reader caps the size first, parses without prototype keys, then
 * rebuilds each object from an explicit field list, so unknown fields never ride along. Text is only ever
 * rendered by React as text, never as HTML.
 */

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype'])

/** JSON.parse that drops __proto__, constructor and prototype keys at every depth. Throws on bad JSON. */
export function parseJson(raw: string, maxChars: number): unknown {
  if (typeof raw !== 'string' || raw.length > maxChars) throw new Error('too large')
  return JSON.parse(raw, (key, value: unknown) => (FORBIDDEN.has(key) ? undefined : value))
}

export type Obj = Record<string, unknown>

export function isObj(x: unknown): x is Obj {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

/** A string of at most max characters, or null. */
export function str(x: unknown, max: number): string | null {
  return typeof x === 'string' && x.length <= max ? x : null
}

export function num(x: unknown, min = -1e9, max = 1e9): number | null {
  return typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : null
}

/** Copies the listed string keys that hold strings (at most max characters each). */
export function pickStrings<K extends string>(o: Obj, keys: readonly K[], max: number): Partial<Record<K, string>> {
  const out: Partial<Record<K, string>> = {}
  for (const k of keys) {
    const v = str(o[k], max)
    if (v !== null) out[k] = v
  }
  return out
}

// Bounded patterns: no nested or overlapping quantifiers, and every input is length-checked first.
export const PLACE_ID = /^[a-z0-9][a-z0-9-]{0,79}$/
export const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/
export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
export const INTEREST = /^[a-z][a-z -]{0,39}$/

export function isDate(x: unknown): x is string {
  if (typeof x !== 'string' || !ISO_DATE.test(x)) return false
  const d = new Date(`${x}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === x
}

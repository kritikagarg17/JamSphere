import type { AskResponse, ParseResult } from './api'
import { isObj } from './safeJson'

/**
 * The last Ask answer and the last "Describe your day" reading, kept in this tab's history entry
 * (window.history.state), so Back, Forward and reload of the same tab show them again without asking the server.
 * Nothing goes to the address, localStorage, sessionStorage, cookies or IndexedDB; the browser drops it with the tab.
 * Only finished answers are kept, never loading, errors or rate-limit replies.
 * React Router keeps its own fields (usr, key, idx) in the same object; they are left untouched.
 */
const NS = 'jamsphere'
/** Anything bigger is not ours, or not worth keeping. */
const MAX_CHARS = 128 * 1024

type Slot = 'ask' | 'describe'

function current(): Record<string, unknown> {
  const s: unknown = typeof window === 'undefined' ? null : window.history.state
  return isObj(s) ? s : {}
}

function read(slot: Slot): unknown {
  const ns = current()[NS]
  return isObj(ns) ? ns[slot] : undefined
}

/** Puts value (or nothing, for null) in this entry's slot. Keeps the address and the router's own fields. */
function write(slot: Slot, value: unknown | null) {
  if (typeof window === 'undefined') return
  try {
    if (value !== null && JSON.stringify(value).length > MAX_CHARS) value = null
    const s = current()
    const ns = isObj(s[NS]) ? { ...s[NS] } : {}
    if (value === null) {
      if (!(slot in ns)) return
      delete ns[slot]
    } else ns[slot] = value
    window.history.replaceState({ ...s, [NS]: ns }, '')
  } catch {
    // A browser that refuses (for example too many replaceState calls): Back just shows an empty page, as before.
  }
}

const strOk = (x: unknown, max: number): x is string => typeof x === 'string' && x.length <= max
const strList = (x: unknown, max: number): x is string[] => Array.isArray(x) && x.length <= 50 && x.every((s) => strOk(s, max))

export interface AskEntry {
  v: 1
  /** The input box as it was when asked. */
  input: string
  /** The question as sent (trimmed, single spaces). */
  question: string
  data: AskResponse
  /** Keys of the "Show full note" panels that are open. */
  full: string[]
  /** The open "Closest topics" button, by note id. */
  near: string | null
}

function askData(x: unknown): x is AskResponse {
  if (!isObj(x)) return false
  if (x.status !== 'answered' && x.status !== 'no_note') return false
  if (!strOk(x.answer, 4000) || !Array.isArray(x.notes) || !isObj(x.ai)) return false
  if (x.status === 'answered' && x.notes.length === 0) return false
  return x.notes.every((n) => isObj(n) && typeof n.id === 'string' && typeof n.text === 'string')
}

export function readAsk(maxQuestion: number): AskEntry | null {
  const e = read('ask')
  if (!isObj(e) || e.v !== 1) return null
  if (!strOk(e.input, maxQuestion) || !strOk(e.question, maxQuestion) || !e.question) return null
  if (!askData(e.data) || !strList(e.full, 200)) return null
  if (e.near !== null && !strOk(e.near, 200)) return null
  return { v: 1, input: e.input, question: e.question, data: e.data, full: e.full, near: e.near as string | null }
}

export function writeAsk(entry: Omit<AskEntry, 'v'> | null) {
  write('ask', entry && { v: 1, ...entry })
}

export interface DescribeEntry {
  v: 1
  /** The words that were read. */
  text: string
  result: ParseResult
  /** Chips the visitor took off. */
  removed: string[]
}

function parseData(x: unknown): x is ParseResult {
  return isObj(x) && Array.isArray(x.chips) && Array.isArray(x.declined) && Array.isArray(x.ignored) && typeof x.truncated === 'boolean'
}

export function readDescribe(maxText: number): DescribeEntry | null {
  const e = read('describe')
  if (!isObj(e) || e.v !== 1 || !strOk(e.text, maxText) || !e.text.trim()) return null
  if (!parseData(e.result) || !strList(e.removed, 200)) return null
  return { v: 1, text: e.text, result: e.result, removed: e.removed }
}

export function writeDescribe(entry: Omit<DescribeEntry, 'v'> | null) {
  write('describe', entry && { v: 1, ...entry })
}

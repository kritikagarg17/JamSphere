import type { Group, ParseChip, ParseResult } from './api'
import type { PlanForm } from './planForm'

/** The longest sentence the box accepts; core-api parses at most the same number of characters. */
export const DESCRIBE_MAX = 300

/**
 * Start and end time from the time-of-day, clock and hours chips the visitor kept. The same rule as
 * core-api query/parser.py resolve_times, so removing a chip changes the times the way the parser would have:
 * explicit clock times win, then hours from the start, then the window(s) from earliest start to latest end.
 */
export function resolveTimes(chips: ParseChip[], defaultStart: string | null = null): [string | null, string | null] {
  const windows = chips.filter((c) => c.field === 'time').map((c) => c.value as { start: string; end: string })
  let start = (chips.find((c) => c.field === 'start_time')?.value as string | undefined) ?? null
  let end = (chips.find((c) => c.field === 'end_time')?.value as string | undefined) ?? null
  const hours = chips.find((c) => c.field === 'hours')?.value as number | undefined
  if (start === null && windows.length) start = windows.map((w) => w.start).sort()[0]
  if (hours !== undefined) {
    if (end === null && (start ?? defaultStart)) end = hhmm(minutes((start ?? defaultStart) as string) + hours * 60)
    else if (start === null && end !== null) start = hhmm(minutes(end) - hours * 60)
  }
  if (end === null && windows.length) end = windows.map((w) => w.end).sort().at(-1) ?? null
  if (start && end && end <= start) end = null
  return [start, end]
}

function minutes(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

function hhmm(total: number) {
  const m = Math.max(0, Math.min(24 * 60, Math.round(total)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/**
 * The form after applying the chips the visitor kept. Only form chips change anything; noted chips (fee,
 * category, days) never do. A field with no chip keeps its value. Interests and groups the visitor said no to
 * are taken out of the form, and are never added.
 */
export function applyChips(form: PlanForm, chips: ParseChip[], declined: ParseResult['declined'] = []): PlanForm {
  const kept = chips.filter((c) => c.use === 'form')
  const no = (field: string) => new Set(declined.filter((d) => d.field === field).map((d) => d.value))
  const noInterest = no('interest')
  const noGroup = no('group')
  const interests = kept.filter((c) => c.field === 'interest').map((c) => String(c.value))
  const groups = kept.filter((c) => c.field === 'group').map((c) => String(c.value) as Group)
  const next: PlanForm = {
    ...form,
    interests: (interests.length ? interests : form.interests).filter((i) => !noInterest.has(i)),
    group: (groups.length ? groups : form.group).filter((g) => !noGroup.has(g)),
  }
  const date = kept.find((c) => c.field === 'date')
  if (date) next.date = String(date.value)
  const [start, end] = resolveTimes(kept, form.start_time)
  if (start) next.start_time = start
  if (end) next.end_time = end
  return next
}

/** A stable key for a chip, so the visitor can remove one. */
export const chipKey = (c: Pick<ParseChip, 'field' | 'value'>) => `${c.field}:${typeof c.value === 'object' ? JSON.stringify(c.value) : c.value}`

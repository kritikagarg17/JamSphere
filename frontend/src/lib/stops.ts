import type { Stop } from './api'

/** The planner's name for the free lunch slot (core-api planner/config.py LUNCH_BREAK_NAME). */
export const FREE_LUNCH_NAME = 'Lunch break'

/** The lunch stop, at a food place or the free slot. */
export const isLunch = (s: Pick<Stop, 'kind'>): boolean => s.kind === 'lunch'

/** A stop at a real place (a visit, or lunch at a food place): it has an id, a pin and a place page. */
export const isPlaceStop = <T extends Pick<Stop, 'id'>>(s: T): s is T & { id: string } => s.id !== null

/** The free "Lunch break" slot: no place, no venue, no pin. */
export const isFreeLunch = (s: Pick<Stop, 'id' | 'kind'>): boolean => isLunch(s) && !isPlaceStop(s)

/** How many visits a plan has. Lunch is not counted, as the planner does not count it toward max stops. */
export const visitCount = (stops: Pick<Stop, 'kind'>[]): number => stops.filter((s) => !isLunch(s)).length

/** "1 stop" / "5 stops", visits only. */
export const visitCountLabel = (stops: Pick<Stop, 'kind'>[]): string => {
  const n = visitCount(stops)
  return `${n} ${n === 1 ? 'stop' : 'stops'}`
}

/**
 * The number shown on a stop's card and its map pin: places are numbered 1, 2, 3 in visit order, and the
 * free lunch slot, which has no pin, gets no number. Keyed by stop order.
 */
export function pinNumbers(stops: Pick<Stop, 'id' | 'order'>[]): Map<number, number> {
  const numbers = new Map<number, number>()
  for (const s of [...stops].sort((a, b) => a.order - b.order)) if (isPlaceStop(s)) numbers.set(s.order, numbers.size + 1)
  return numbers
}

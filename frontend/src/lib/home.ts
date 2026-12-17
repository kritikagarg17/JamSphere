import type { Place } from './api'
import { CATEGORIES } from './categories'

/** Ids of the two site photos in place_media.csv (SITE_PHOTO_IDS in core-api). */
export const HERO_ID = 'jamshedpur-hero'
export const CITY_VIEW_ID = 'jamshedpur-city-view'

/** Place count per category, from the places the API returned. Order: the known categories, then any others. */
export function moodCounts(places: Place[]): { id: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const p of places) for (const c of new Set(p.category ?? [])) counts.set(c, (counts.get(c) ?? 0) + 1)
  const known = CATEGORIES.map((c) => c.id as string).filter((id) => counts.has(id))
  const rest = [...counts.keys()].filter((id) => !known.includes(id)).sort()
  return [...known, ...rest].map((id) => ({ id, count: counts.get(id)! }))
}

/** The query Discover reads for its category filter (see Discover: params.get('category')). */
export const moodLink = (category: string) => `/discover?${new URLSearchParams({ category })}`

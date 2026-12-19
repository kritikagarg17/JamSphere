import type { Chapter, Photo, Place, SitePhoto } from './api'
import { CATEGORIES } from './categories'

/** Site photo ids shown on Home, from place_media.csv (SITE_PHOTO_IDS in core-api). */
export const HERO_ID = 'jamshedpur-hero'
export const CITY_VIEW_ID = 'jamshedpur-city-view'

/** The site photos read from place_media.csv at build time (vite.config, loadSitePhotos), the same rows the API serves. */
export const BUILD_SITE_PHOTOS: SitePhoto[] = typeof __SITE_PHOTOS__ === 'undefined' ? [] : __SITE_PHOTOS__

/**
 * The site photos to show now. The API's answer always wins once it arrives, so a photo it removed or changed (its
 * credit or licence) is never kept. Until then, and if the API fails, the build-time photos. null: nothing known yet.
 */
export function sitePhotosNow(api: { photos: SitePhoto[] } | Error | null, initial: SitePhoto[] | null): SitePhoto[] | null {
  if (api && !(api instanceof Error)) return api.photos
  if (initial) return initial
  return api instanceof Error ? [] : null
}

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

/**
 * The Story teaser's photo: the chapter's first photo (by order) whose file is not already shown elsewhere on Home
 * (hero, polaroid). null when every one is shown or missing; then the teaser shows the chapter's pen sketch.
 */
export function teaserPhoto(chapter: Pick<Chapter, 'photos'>, shownFiles: string[]): Photo | null {
  const shown = new Set(shownFiles)
  const photos = [...(chapter.photos ?? [])].sort((a, b) => a.order - b.order)
  return photos.find((p) => p.photo && !shown.has(p.photo.file))?.photo ?? null
}

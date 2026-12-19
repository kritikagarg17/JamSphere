/**
 * Reads the repo data the API serves (services/core-api/data), with the API's own skip rules, so a static page
 * never shows a place, photo or story the API would not. Fails loudly: a missing file or zero places/chapters
 * stops the build, so an empty page is never written.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Place as ApiPlace } from '../../src/lib/api.ts'
import { parseCsv } from './csv.ts'

export const DATA_DIR = join(import.meta.dirname, '..', '..', '..', 'services', 'core-api', 'data')

export type Verification = 'unverified' | 'spot-checked' | 'visited'

export interface Photo {
  file: string
  caption: string | null
  credit: string
  license: string
  source_url: string | null
}

export interface Story {
  history: string | null
  culture: string | null
  food_notes: string | null
  source_url: string | null
  source_note: string | null
}

/** Hours fields use the app's own types, so hoursSummary reads them exactly as the app does. */
export interface Place extends Pick<ApiPlace, 'access' | 'opening_hours' | 'closed_days'> {
  id: string
  name: string
  category: string[] | null
  description: string | null
  area: string | null
  lat: number | null
  lng: number | null
  avg_visit_minutes: number | null
  entry_fee_inr: number | null
  best_season: string[] | null
  visitor_tip: string | null
  iconic: boolean | null
  local_favorite: boolean | null
  hidden_gem: boolean | null
  last_verified: string | null
  verified_source: string | null
  verification: Verification | null
  photos: Photo[]
  story: Story | null
}

export interface Chapter extends Story {
  chapter_id: string
  title: string
  photos: Photo[]
}

export interface SiteData {
  places: Place[]
  chapters: Chapter[]
  sitePhotos: Record<string, Photo>
}

export class SeoDataError extends Error {}

/** Site-level photos in place_media.csv (services/core-api/places/media.py SITE_PHOTO_IDS). */
const SITE_PHOTO_IDS = new Set(['jamshedpur-hero', 'jamshedpur-city-view', 'jamshedpur-sunset'])
const isUrl = (v: string) => /^https?:\/\//.test(v)
const orNull = (v: string | undefined) => (v ? v : null)

function read(dir: string, name: string): string {
  const path = join(dir, name)
  if (!existsSync(path)) throw new SeoDataError(`SEO prerender: data file missing: ${path}. Pages are built from the repo data; refusing to write empty pages.`)
  return readFileSync(path, 'utf8')
}

/** Same checks as media_row_errors / story_row_errors / chapters.row_errors in core-api. */
const mediaOk = (r: Record<string, string>) =>
  !!r.place_id && !r.place_id.startsWith('example-') && !!r.file && !!r.credit && !!r.license && (!r.source_url || isUrl(r.source_url))
const storyOk = (r: Record<string, string>) =>
  !!r.place_id && !r.place_id.startsWith('example-') && isUrl(r.source_url ?? '') && !!r.source_note && !!(r.history || r.culture || r.food_notes)
const chapterOk = (r: Record<string, string>) => !!r.chapter_id && !!r.title && isUrl(r.source_url ?? '') && !!r.source_note

const toPhoto = (r: Record<string, string>): Photo => ({
  file: r.file,
  caption: orNull(r.caption),
  credit: r.credit,
  license: r.license,
  source_url: orNull(r.source_url),
})
const toStory = (r: Record<string, string>): Story => ({
  history: orNull(r.history),
  culture: orNull(r.culture),
  food_notes: orNull(r.food_notes),
  source_url: orNull(r.source_url),
  source_note: orNull(r.source_note),
})

/**
 * The site photos as GET /api/site-photos returns them (valid SITE_PHOTO_IDS rows in CSV order, each with its id).
 * vite.config builds them into the app, so Home shows its hero and its credit on first render.
 */
export function loadSitePhotos(dir = DATA_DIR): (Photo & { id: string })[] {
  return parseCsv(read(dir, 'place_media.csv'))
    .filter((r) => mediaOk(r) && SITE_PHOTO_IDS.has(r.place_id))
    .map((r) => ({ id: r.place_id, ...toPhoto(r) }))
}

export function loadSiteData(dir = DATA_DIR): SiteData {
  let raw: unknown
  try {
    raw = JSON.parse(read(dir, 'places.json'))
  } catch (e) {
    if (e instanceof SeoDataError) throw e
    throw new SeoDataError(`SEO prerender: places.json is not valid JSON (${(e as Error).message}).`)
  }
  if (!Array.isArray(raw)) throw new SeoDataError('SEO prerender: places.json must be a list of places.')

  const media = parseCsv(read(dir, 'place_media.csv')).filter(mediaOk)
  const photosByPlace = new Map<string, Photo[]>()
  const sitePhotos: Record<string, Photo> = {}
  for (const r of media) {
    if (SITE_PHOTO_IDS.has(r.place_id)) sitePhotos[r.place_id] ??= toPhoto(r)
    else photosByPlace.set(r.place_id, [...(photosByPlace.get(r.place_id) ?? []), toPhoto(r)])
  }
  const stories = new Map<string, Story>()
  for (const r of parseCsv(read(dir, 'place_stories.csv')).filter(storyOk)) if (!stories.has(r.place_id)) stories.set(r.place_id, toStory(r))

  const places: Place[] = (raw as Record<string, unknown>[])
    .filter((p) => typeof p?.id === 'string' && /^[a-z0-9-]+$/.test(p.id as string) && typeof p.name === 'string' && p.name)
    .map((p) => ({
      ...(p as unknown as Place),
      photos: photosByPlace.get(p.id as string) ?? [],
      story: stories.get(p.id as string) ?? null,
    }))
  if (places.length === 0) throw new SeoDataError('SEO prerender: places.json gave zero places; refusing to write empty pages.')

  // A chapter's frames: story_chapter_media.csv ids joined with each id's first valid place_media row.
  const first = new Map<string, Photo>()
  for (const r of media) if (!first.has(r.place_id)) first.set(r.place_id, toPhoto(r))
  const frames = new Map<string, { order: number; id: string }[]>()
  for (const r of parseCsv(read(dir, 'story_chapter_media.csv'))) {
    if (!r.chapter_id || !r.place_id || !/^\d+$/.test(r.order ?? '')) continue
    const list = frames.get(r.chapter_id) ?? []
    if (!list.some((f) => f.id === r.place_id)) list.push({ order: Number(r.order), id: r.place_id })
    frames.set(r.chapter_id, list)
  }
  const seen = new Set<string>()
  const chapters: Chapter[] = []
  for (const r of parseCsv(read(dir, 'story_chapters.csv')).filter(chapterOk)) {
    if (seen.has(r.chapter_id) || !/^[a-z0-9-]+$/.test(r.chapter_id)) continue
    seen.add(r.chapter_id)
    const photos = (frames.get(r.chapter_id) ?? [])
      .sort((a, b) => a.order - b.order)
      .flatMap((f) => (first.has(f.id) ? [first.get(f.id) as Photo] : []))
    chapters.push({ chapter_id: r.chapter_id, title: r.title, ...toStory(r), photos })
  }
  if (chapters.length === 0) throw new SeoDataError('SEO prerender: story_chapters.csv gave zero chapters; refusing to write empty pages.')

  return { places, chapters, sitePhotos }
}

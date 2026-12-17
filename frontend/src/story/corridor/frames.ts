import type { SketchVariant } from '../../components/SketchPlaceholder'
import type { Chapter, Photo } from '../../lib/api'
import { sketchFor } from '../excerpt'

/** One picture for the corridor: a chapter's photo in its CSV order, or that chapter's sketch when the photo is missing. */
export interface FrameItem {
  key: string
  chapterId: string
  chapterNumber: number // 1-based, as shown on the label
  chapterTotal: number
  title: string
  placeId: string | null
  photo: Photo | null
  sketch: SketchVariant
}

/**
 * Chapters in order, each chapter's photos in their `order`. A mapped place with no photo row becomes a sketch
 * frame; a chapter with no mapped photos gets one sketch frame, so every chapter hangs on the wall.
 */
export function frameItems(chapters: Chapter[]): FrameItem[] {
  const total = chapters.length
  return chapters.flatMap((c, i): FrameItem[] => {
    const base = { chapterId: c.chapter_id, chapterNumber: i + 1, chapterTotal: total, title: c.title, sketch: sketchFor(i) }
    const photos = [...(c.photos ?? [])].sort((a, b) => a.order - b.order)
    if (photos.length === 0) return [{ ...base, key: `${c.chapter_id}:sketch`, placeId: null, photo: null }]
    return photos.map((p) => ({ ...base, key: `${c.chapter_id}:${p.place_id}`, placeId: p.place_id, photo: p.photo ?? null }))
  })
}

/** Place ids that were mapped to a chapter but have no photo row: shown as sketches. */
export const missingPhotos = (items: FrameItem[]) => items.filter((f) => f.placeId && !f.photo).map((f) => f.placeId as string)

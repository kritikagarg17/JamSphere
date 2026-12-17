import type { SketchVariant } from '../components/SketchPlaceholder'
import type { Photo, Place } from './api'

/** A photo's file is a full URL or a path under frontend/public/media/. */
export function photoSrc(photo: Pick<Photo, 'file'>): string {
  return /^https?:\/\//.test(photo.file) ? photo.file : `/media/${photo.file.replace(/^\/+/, '')}`
}

/** Which pen sketch stands in for a place with no photo. */
export function sketchFor(place: Pick<Place, 'category'>): SketchVariant {
  const c = place.category ?? []
  if (c.includes('nature') || c.includes('adventure')) return 'dalma'
  if (c.includes('heritage')) return 'steelworks'
  return 'roundabout'
}

/**
 * Frame for a place's main photo or its sketch stand-in: about 4:3 and at most 40vh on phones,
 * about 16:10 and at most 60vh from md up, so the details below stay within reach.
 * Content is cropped to fill (cover) around the centre.
 */
export const PHOTO_FRAME = 'w-full aspect-[4/3] max-h-[40vh] md:aspect-[16/10] md:max-h-[60vh]'
export const PHOTO_FIT = 'object-cover object-center'

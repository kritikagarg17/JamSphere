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

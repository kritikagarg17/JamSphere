import type { CSSProperties } from 'react'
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

/**
 * Pixel size of each file in frontend/public/media, measured from the files (media.test.ts checks them),
 * so <img> gets width and height and the page does not shift while photos load.
 */
export const MEDIA_SIZES: Record<string, readonly [number, number]> = {
  'bistupur-main-market-kamani-centre.jpg': [1280, 960],
  'dalma-wildlife-sanctuary-hilltop-shiva-temple.jpg': [1280, 720],
  'dimna-lake.jpg': [1280, 852],
  'founder-s-statue-jamsetji-tata-statue.jpg': [1280, 853],
  'jamshedpur-city-view.jpg': [960, 960],
  'jamshedpur-hero.jpg': [960, 359],
  'jamshedpur-sunset.jpg': [1280, 720],
  'jrd-tata-sports-complex.jpg': [1280, 631],
  'jubilee-park.jpg': [1280, 622],
  'keenan-stadium.jpg': [1280, 858],
  'p-m-hi-tech-city-centre-mall-2.png': [619, 451],
  'p-m-hi-tech-city-centre-mall.jpg': [1280, 960],
  'russi-modi-centre-for-excellence-rmce.jpg': [960, 720],
  'sakchi-market.jpg': [1280, 961],
  'tata-steel-zoological-park.jpg': [1280, 960],
}

/** width and height attributes for a local photo; empty for a remote or unknown file. */
export function mediaSize(photo: Pick<Photo, 'file'>): { width?: number; height?: number } {
  const size = MEDIA_SIZES[photo.file.replace(/^\/+/, '')]
  return size ? { width: size[0], height: size[1] } : {}
}

/**
 * Photos with text printed into the file (a title burnt into the lower edge). The value is the fraction of the
 * image height, from the top, that is shown; the rest is cropped on display only, the file is never edited.
 * jamshedpur-hero.jpg: "JAMSHEDPUR STEELCITY" starts about 80 % down, so the upper 78 % is kept.
 */
export const PRINTED_TEXT_CROP: Record<string, number> = {
  'jamshedpur-hero.jpg': 0.78,
}

/** Fraction of the photo's height to show (1 for most photos). */
export function visibleHeight(photo: Pick<Photo, 'file'>): number {
  return PRINTED_TEXT_CROP[photo.file.replace(/^\/+/, '')] ?? 1
}

/**
 * Style for an <img> that fills an overflow-hidden box with object-cover: for a photo with printed text the
 * image is made taller than the box and anchored to the top, so the printed band falls below the box edge.
 */
export function printedTextCropStyle(photo: Pick<Photo, 'file'>): CSSProperties | undefined {
  const keep = visibleHeight(photo)
  return keep < 1 ? { height: `${(100 / keep).toFixed(2)}%`, objectPosition: 'center top' } : undefined
}

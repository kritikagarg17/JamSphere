import type { Place } from '../lib/api'
import { PHOTO_FIT, sketchFor } from '../lib/media'
import { MediaImg } from './MediaImg'
import { SketchPlaceholder } from './SketchPlaceholder'

/** Circular thumbnail: the place's first credited photo, else a pen sketch. Decorative; the name sits beside it. */
export function PlaceThumb({ place, className = '' }: { place: Pick<Place, 'category' | 'photos'>; className?: string }) {
  const photo = place.photos?.[0]
  return (
    <span className={`block overflow-hidden rounded-full border-4 border-white bg-card shadow-soft ${className}`}>
      {photo ? (
        <MediaImg photo={photo} alt="" loading="lazy" className={`h-full w-full ${PHOTO_FIT}`} />
      ) : (
        <SketchPlaceholder variant={sketchFor(place)} className="h-full w-full scale-[1.9]" />
      )}
    </span>
  )
}

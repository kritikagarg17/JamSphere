import { ExternalLink } from 'lucide-react'
import type { Place } from '../lib/api'
import { PHOTO_FIT, PHOTO_FRAME, photoSrc, sketchFor } from '../lib/media'
import { ICON } from './icons'
import { SketchPlaceholder } from './SketchPlaceholder'

/** Photos with a credit line under each. With none, a pen sketch and a plain note; never a stock or guessed photo. */
export function PhotoGallery({ place }: { place: Pick<Place, 'name' | 'category' | 'photos'> }) {
  const photos = place.photos ?? []
  if (photos.length === 0) {
    return (
      <figure className="flex flex-col gap-2">
        <div data-photo-frame className={`${PHOTO_FRAME} overflow-hidden rounded-3xl border-8 border-white bg-card shadow-soft`}>
          <SketchPlaceholder variant={sketchFor(place)} fit="cover" label={`Pen sketch standing in for a photo of ${place.name}`} className="h-full w-full" />
        </div>
        <figcaption className="font-mono text-xs text-sepia">
          No photo yet. We add one only when we know who took it and its licence.
        </figcaption>
      </figure>
    )
  }
  return (
    <ul aria-label={`Photos of ${place.name}`} className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
      {photos.map((ph, i) => (
        <li key={`${ph.file}-${i}`} className={`shrink-0 snap-start ${photos.length === 1 ? 'w-full' : 'w-[85%] md:w-[70%]'}`}>
          <figure className="flex flex-col gap-2">
            <img
              src={photoSrc(ph)}
              alt={ph.caption ?? `Photo of ${place.name}`}
              loading={i === 0 ? 'eager' : 'lazy'}
              data-photo-frame
              className={`${PHOTO_FRAME} ${PHOTO_FIT} rounded-3xl border-8 border-white bg-card shadow-soft`}
            />
            <figcaption className="flex flex-col gap-0.5 font-mono text-xs text-sepia">
              {ph.caption && <span className="text-ink">{ph.caption}</span>}
              <span>
                Photo: {ph.credit} · {ph.license}
                {ph.source_url && (
                  <>
                    {' · '}
                    <a href={ph.source_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline decoration-sepia/40 underline-offset-2 hover:text-leaf-deep">
                      source
                      <ExternalLink {...ICON} size={12} />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </>
                )}
              </span>
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  )
}

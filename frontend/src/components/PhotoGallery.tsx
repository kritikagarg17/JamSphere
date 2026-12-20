import { useState } from 'react'
import type { Place } from '../lib/api'
import { PHOTO_FIT, PHOTO_FRAME, photoSrc, printedTextCropStyle, sketchFor } from '../lib/media'
import { PhotoCredit } from './PhotoCredit'
import { SketchPlaceholder } from './SketchPlaceholder'

/** Columns for `grid` from md up: as many as photos, at most 3. */
const GRID_COLS = ['', 'md:grid-cols-1', 'md:grid-cols-2', 'md:grid-cols-3']

/** Marks a photo as failed when it errors, also when it errored before React attached its handler. */
const watchLoad = (onFail: () => void) => ({
  onError: onFail,
  ref: (img: HTMLImageElement | null) => {
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) onFail()
  },
})

/**
 * Photos with a credit line under each. A photo that does not load (offline and never seen before) becomes the pen
 * sketch with no credit: credits are only for photos shown, and a broken image is never shown. With none, a pen sketch and a plain note; never a stock or guessed photo.
 * A sideways strip by default; with `grid`, phones keep the strip and md up shows every photo whole, side by side.
 */
export function PhotoGallery({ place, grid = false }: { place: Pick<Place, 'name' | 'category' | 'photos'>; grid?: boolean }) {
  const photos = place.photos ?? []
  const [failed, setFailed] = useState<ReadonlySet<number>>(() => new Set())
  const fail = (i: number) => () => setFailed((prev) => (prev.has(i) ? prev : new Set(prev).add(i)))
  const sketch = sketchFor(place)
  if (photos.length === 0) {
    return (
      <figure className="flex flex-col gap-2">
        <div data-photo-frame className={`${PHOTO_FRAME} overflow-hidden rounded-3xl border-8 border-white bg-card shadow-soft`}>
          <SketchPlaceholder variant={sketch} fit="cover" label={`Pen sketch standing in for a photo of ${place.name}`} className="h-full w-full" />
        </div>
        <figcaption className="on-picture -ml-2 font-mono text-xs text-sepia">
          No photo yet. We add one only when we know who took it and its licence.
        </figcaption>
      </figure>
    )
  }
  return (
    <ul
      aria-label={`Photos of ${place.name}`}
      className={`-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0 ${grid ? `md:grid md:overflow-visible ${GRID_COLS[Math.min(photos.length, 3)]}` : ''}`}
    >
      {photos.map((ph, i) => (
        <li
          key={`${ph.file}-${i}`}
          className={`shrink-0 snap-start ${photos.length === 1 ? 'w-full' : grid ? 'w-[85%] md:w-full' : 'w-[85%] md:w-[70%]'}`}
        >
          <figure className="flex flex-col gap-2">
            {failed.has(i) ? (
              <div data-photo-frame data-photo-missing className={`${PHOTO_FRAME} overflow-hidden rounded-3xl border-8 border-white bg-card shadow-soft`}>
                <SketchPlaceholder variant={sketch} fit="cover" label={`Pen sketch standing in for a photo of ${place.name}`} className="h-full w-full" />
              </div>
            ) : printedTextCropStyle(ph) ? (
              // Printed text in the file: the frame clips the lower band (display only).
              <div data-photo-frame className={`${PHOTO_FRAME} overflow-hidden rounded-3xl border-8 border-white bg-card shadow-soft`}>
                <img
                  src={photoSrc(ph)}
                  alt={ph.caption ?? `Photo of ${place.name}`}
                  loading={i === 0 ? 'eager' : 'lazy'}
                  data-printed-text-crop
                  {...watchLoad(fail(i))}
                  style={printedTextCropStyle(ph)}
                  className="w-full max-w-none object-cover"
                />
              </div>
            ) : (
              <img
                src={photoSrc(ph)}
                alt={ph.caption ?? `Photo of ${place.name}`}
                loading={i === 0 ? 'eager' : 'lazy'}
                data-photo-frame
                {...watchLoad(fail(i))}
                className={`${PHOTO_FRAME} ${PHOTO_FIT} rounded-3xl border-8 border-white bg-card shadow-soft`}
              />
            )}
            <figcaption className="on-picture -ml-2 flex flex-col gap-0.5 font-mono text-xs text-sepia">
              {failed.has(i) ? (
                'This photo did not load. It shows once you are back online.'
              ) : (
                <>
                  {ph.caption && <span className="text-ink">{ph.caption}</span>}
                  <PhotoCredit photo={ph} />
                </>
              )}
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  )
}

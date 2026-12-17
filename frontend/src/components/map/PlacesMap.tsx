import type { Marker as LeafletMarker } from 'leaflet'
import { ArrowRight } from 'lucide-react'
import { useMemo } from 'react'
import { Marker, Popup } from 'react-leaflet'
import { Link } from 'react-router'
import type { Place } from '../../lib/api'
import { categoryLabel } from '../../lib/categories'
import { boundsOf, placePins } from '../../lib/mapData'
import { ICON } from '../icons'
import { VerificationBadge } from '../VerificationBadge'
import { BaseMap } from './BaseMap'
import { CATEGORY_FILL, OTHER_FILL, nameMarker, placeIcon } from './pins'

/** Every place as a small category pin; the popup carries name, area, verification and a link. */
export function PlacesMap({ places, className = '' }: { places: Place[]; className?: string }) {
  const { pins, missing } = useMemo(() => placePins(places), [places])
  const bounds = useMemo(() => boundsOf(pins.map((p) => [p.lat, p.lng])), [pins])
  const legend = useMemo(() => {
    const seen = new Set(pins.map((p) => p.category ?? ''))
    return [...Object.keys(CATEGORY_FILL).filter((c) => seen.has(c)), ...(seen.has('') ? [''] : [])]
  }, [pins])

  return (
    <div className="flex flex-col gap-2">
      <BaseMap
        label="Map of places"
        bounds={bounds}
        maxZoom={14}
        className={className}
        failHint="Switch to List to browse every place."
      >
        {pins.map((p) => {
          const name = `${p.name}${p.area ? `, ${p.area}` : ''}`
          return (
            <Marker
              key={p.id}
              position={[p.lat, p.lng]}
              icon={placeIcon(p.category)}
              title={name}
              eventHandlers={{ add: (e) => nameMarker(e.target as LeafletMarker, name) }}
            >
              <Popup className="js-popup" maxWidth={260} autoPanPaddingTopLeft={[16, 88]}>
                <div className="flex flex-col items-start gap-2 font-sans">
                  <div>
                    <p className="font-display text-base font-bold leading-tight tracking-[-0.02em] text-leaf-deep">{p.name}</p>
                    {p.area && <p className="text-sm text-sepia">{p.area}</p>}
                  </div>
                  <VerificationBadge status={p.verification} lastVerified={p.lastVerified} />
                  <Link to={`/places/${p.id}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-leaf hover:underline">
                    Open place <ArrowRight {...ICON} size={16} />
                  </Link>
                </div>
              </Popup>
            </Marker>
          )
        })}
      </BaseMap>
      <ul aria-label="Pin colours" className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-ink">
        {legend.map((c) => (
          <li key={c || 'other'} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3 rounded-full border border-ink/70" style={{ background: CATEGORY_FILL[c] ?? OTHER_FILL }} />
            {c ? categoryLabel(c) : 'Other'}
          </li>
        ))}
        {missing > 0 && <li className="text-sepia">{missing} without a recorded location, not shown</li>}
      </ul>
    </div>
  )
}

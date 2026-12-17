import 'leaflet/dist/leaflet.css'
import type { Map as LeafletMap } from 'leaflet'
import { MapPinOff } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import { CITY_CENTRE, type Bounds } from '../../lib/mapData'
import { ICON } from '../icons'

/**
 * OpenStreetMap's public tile server. Fine for development and a portfolio demo; its usage policy rules out
 * heavy traffic, so a keyed provider is needed before a public launch (docs/map.md).
 */
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

/** Fits the view to the bounds whenever they change. Skips a map with no size yet (hidden, or in tests). */
function FitBounds({ bounds, maxZoom, padRight }: { bounds: Bounds | null; maxZoom: number; padRight: number }) {
  const map = useMap()
  // Keyed by value, so a new array with the same corners does not refit.
  const key = JSON.stringify(bounds)
  useEffect(() => {
    const b = JSON.parse(key) as Bounds | null
    const size = map.getSize()
    if (!b || !size.x || !size.y) return
    // On a narrow map the names give way to the pins: at most a quarter of the width.
    map.fitBounds(b, { paddingTopLeft: [40, 56], paddingBottomRight: [Math.min(padRight, size.x / 4), 56], maxZoom, animate: false })
  }, [map, key, maxZoom, padRight])
  return null
}

/** Leaflet measures its box once; a map that grows later (grid settles, sheet closes) needs a nudge. */
function KeepSized() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => map.invalidateSize({ animate: false }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [map])
  return null
}

type Props = {
  /** Accessible name of the map region. */
  label: string
  bounds: Bounds | null
  maxZoom?: number
  /** Room on the right when fitting, for pin names that sit beside their pins. */
  padRight?: number
  /** Static thumbnail: no dragging, zooming or keyboard panning. */
  still?: boolean
  className?: string
  /** Shown under the tile-failure line, e.g. where the list is. */
  failHint?: string
  /** Overlays inside the frame, outside Leaflet (labels, legends). */
  overlay?: ReactNode
  onMap?: (map: LeafletMap) => void
  children?: ReactNode
}

/** The shared map frame: OSM tiles with attribution, a muted volt tint, and a plain message if tiles fail. */
export function BaseMap({ label, bounds, maxZoom = 15, padRight = 40, still = false, className = '', failHint, overlay, onMap, children }: Props) {
  const loaded = useRef(0)
  const [failed, setFailed] = useState(false)

  return (
    <div role="region" aria-label={label} className={`js-map relative isolate overflow-hidden rounded-[1.5rem] border border-sepia/15 bg-steel-soft ${className}`}>
      <MapContainer
        center={CITY_CENTRE}
        zoom={12}
        className="h-full w-full"
        zoomControl={!still}
        dragging={!still}
        touchZoom={!still}
        doubleClickZoom={!still}
        scrollWheelZoom={false}
        boxZoom={!still}
        keyboard={!still}
        attributionControl
        ref={(m) => {
          if (m) onMap?.(m)
        }}
      >
        <TileLayer
          url={OSM_TILES}
          attribution={OSM_ATTRIBUTION}
          maxZoom={19}
          eventHandlers={{
            tileload: () => {
              loaded.current++
              setFailed(false)
            },
            // Some tiles can fail on a flaky line; only a map with no tiles at all counts as failed.
            tileerror: () => {
              if (!loaded.current) setFailed(true)
            },
          }}
        />
        <FitBounds bounds={bounds} maxZoom={maxZoom} padRight={padRight} />
        <KeepSized />
        {children}
      </MapContainer>
      {overlay}
      {failed && (
        <p role="status" className={`absolute right-3 top-3 z-[500] ${still ? 'left-3' : 'left-14'} flex gap-2 rounded-2xl border border-sepia/20 bg-card px-3 py-2 text-sm text-ink shadow-soft`}>
          <MapPinOff {...ICON} size={18} className="mt-0.5 shrink-0 text-sepia" />
          <span>
            The map background did not load, so the pins sit on a blank sheet.
            {failHint ? ` ${failHint}` : ''}
          </span>
        </p>
      )}
    </div>
  )
}

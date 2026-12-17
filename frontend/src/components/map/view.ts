import type { Map as LeafletMap } from 'leaflet'
import type { Bounds } from '../../lib/mapData'

export type Fit = { maxZoom: number; padRight: number; padBottom?: number }

/** Fits the map to the bounds. Skips a map with no size yet (hidden, or in tests). */
export function fitTo(map: LeafletMap, bounds: Bounds | null, { maxZoom, padRight, padBottom = 56 }: Fit, animate = false) {
  const size = map.getSize()
  if (!bounds || !size.x || !size.y) return
  // On a narrow map the names give way to the pins: at most a quarter of the width.
  map.fitBounds(bounds, { paddingTopLeft: [40, 56], paddingBottomRight: [Math.min(padRight, size.x / 4), Math.min(padBottom, size.y / 3)], maxZoom, animate })
}

export const WHEEL_HINT_KEY = 'jamsphere.mapWheelHintSeen'
export const seenHint = () => {
  try {
    return localStorage.getItem(WHEEL_HINT_KEY) === '1'
  } catch {
    return false
  }
}


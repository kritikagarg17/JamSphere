import 'leaflet/dist/leaflet.css'
import type { Map as LeafletMap } from 'leaflet'
import { Fullscreen, MapPinOff } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { MapContainer, TileLayer, useMap } from 'react-leaflet'
import { CITY_CENTRE, type Bounds } from '../../lib/mapData'
import { TILE_REFERRER_POLICY, TILES, type TileConfig } from '../../lib/mapTiles'
import { fitTo, seenHint, WHEEL_HINT_KEY, type Fit } from './view'
import { ICON } from '../icons'

/** Fits the view to the bounds whenever they change. */
function FitBounds({ bounds, maxZoom, padRight, padBottom }: { bounds: Bounds | null } & Fit) {
  const map = useMap()
  // Keyed by value, so a new array with the same corners does not refit.
  const key = JSON.stringify(bounds)
  useEffect(() => fitTo(map, JSON.parse(key) as Bounds | null, { maxZoom, padRight, padBottom }), [map, key, maxZoom, padRight, padBottom])
  return null
}

/**
 * Normal web-map behaviour without trapping the page:
 * - the mouse wheel zooms only after the map is clicked or focused, and stops when focus leaves it;
 * - on touch screens one finger scrolls the page and two fingers pan and pinch (Leaflet's touch zoom moves the
 *   map with the fingers), so one-finger dragging is switched off there.
 */
function Gestures({ touch, onUsed, onOneFinger }: { touch: boolean; onUsed: () => void; onOneFinger: () => void }) {
  const map = useMap()
  useEffect(() => {
    if (touch) map.dragging.disable()
    else map.dragging.enable()
  }, [map, touch])

  useEffect(() => {
    const el = map.getContainer()
    const on = () => {
      map.scrollWheelZoom.enable()
      onUsed()
    }
    const off = (e: FocusEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) map.scrollWheelZoom.disable()
    }
    let fingers = 0
    const start = (e: TouchEvent) => (fingers = e.touches.length)
    const move = () => {
      if (fingers === 1) onOneFinger()
    }
    el.addEventListener('mousedown', on)
    el.addEventListener('focusin', on)
    el.addEventListener('focusout', off)
    if (touch) {
      el.addEventListener('touchstart', start, { passive: true })
      el.addEventListener('touchmove', move, { passive: true })
    }
    return () => {
      el.removeEventListener('mousedown', on)
      el.removeEventListener('focusin', on)
      el.removeEventListener('focusout', off)
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
    }
  }, [map, touch, onUsed, onOneFinger])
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
  /** Room at the bottom when fitting, for legends that sit over the map. */
  padBottom?: number
  /** Static thumbnail: no dragging, zooming or keyboard panning. */
  still?: boolean
  className?: string
  /** Shown under the tile-failure line, e.g. where the list is. */
  failHint?: string
  /** Overlays inside the frame, outside Leaflet (labels, legends). */
  overlay?: ReactNode
  onMap?: (map: LeafletMap) => void
  children?: ReactNode
  /** Which tiles to draw; the build's env config by default (lib/mapTiles.ts). */
  tiles?: TileConfig
}

/** The shared map frame: tiles with attribution, a muted volt tint, and a plain message if tiles fail. */
export function BaseMap({ label, bounds, maxZoom = 15, padRight = 40, padBottom = 56, still = false, className = '', failHint, overlay, onMap, children, tiles = TILES }: Props) {
  const loaded = useRef(0)
  const [failed, setFailed] = useState(false)
  const touch = useMediaQuery('(pointer: coarse)')
  const [hintSeen, setHintSeen] = useState(seenHint)
  const [twoFingers, setTwoFingers] = useState(false)
  const map = useRef<LeafletMap | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const used = useCallback(() => {
    setHintSeen(true)
    try {
      localStorage.setItem(WHEEL_HINT_KEY, '1')
    } catch {
      /* storage blocked: the hint just comes back next visit */
    }
  }, [])
  const oneFinger = useCallback(() => {
    setTwoFingers(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setTwoFingers(false), 1600)
  }, [])
  const pill = 'pointer-events-none absolute z-[500] rounded-full border border-sepia/20 bg-card/95 px-3 py-1.5 font-mono text-xs text-ink shadow-soft'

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
          map.current = m
          if (m) onMap?.(m)
        }}
      >
        <TileLayer
          // A new provider means a new layer, not a patched one.
          key={tiles.url}
          url={tiles.url}
          attribution={tiles.attribution}
          tileSize={tiles.tileSize}
          zoomOffset={tiles.zoomOffset}
          referrerPolicy={TILE_REFERRER_POLICY}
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
        <FitBounds bounds={bounds} maxZoom={maxZoom} padRight={padRight} padBottom={padBottom} />
        <KeepSized />
        {!still && <Gestures touch={touch} onUsed={used} onOneFinger={oneFinger} />}
        {children}
      </MapContainer>
      {overlay}
      {!still && (
        <button
          type="button"
          aria-label="Reset view"
          title="Reset view"
          disabled={!bounds}
          onClick={() => map.current && fitTo(map.current, bounds, { maxZoom, padRight, padBottom }, true)}
          className="absolute left-[0.6rem] top-[5.5rem] z-[500] grid size-11 place-items-center rounded-xl border border-sepia/25 bg-card text-ink shadow-soft hover:bg-white disabled:opacity-50"
        >
          <Fullscreen {...ICON} size={18} />
        </button>
      )}
      {!still && !touch && !hintSeen && !failed && <p className={`${pill} right-3 top-3 max-w-[calc(100%-5rem)]`}>Click the map, then scroll to zoom</p>}
      {!still && touch && twoFingers && (
        <p role="status" className={`${pill} left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap`}>
          Use two fingers to move the map
        </p>
      )}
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

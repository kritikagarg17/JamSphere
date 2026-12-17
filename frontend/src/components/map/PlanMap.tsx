import { Flag, LocateOff } from 'lucide-react'
import type { Map as LeafletMap, Marker as LeafletMarker } from 'leaflet'
import { animate } from 'motion'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Marker, Polyline, useMap, useMapEvents } from 'react-leaflet'
import type { LatLng, Stop, Zone } from '../../lib/api'
import { boundsOf, partialPath, routePoints, stopPins, zonePins, type Point } from '../../lib/mapData'
import { useReducedMotion } from '../../lib/motion'
import { ICON } from '../icons'
import { BaseMap } from './BaseMap'
import { hereIcon, nameMarker, stopIcon, ZONE_WORDS, zoneIcon, zoneTitle } from './pins'

// noClip: a handful of points, and the line must reach pins near the edge while it draws on.
const ROUTE = { color: '#1D4ED8', weight: 3.5, opacity: 0.9, dashArray: '0.5 8', lineCap: 'round' as const, interactive: false, noClip: true }

type Props = {
  stops: Stop[]
  zones: Zone[] | null
  startZone: string
  endZone: string
  activeId: string | null
  onSelect: (id: string) => void
  /** The visitor's position, only while they share it. Never sent anywhere. */
  here?: LatLng | null
  onRemoveHere?: () => void
  className?: string
}

/** Draw-on: the line grows along its length once per mount (keyed per route). Reduced motion shows it whole at once. */
function RouteLine({ route, reduce }: { route: Point[]; reduce: boolean }) {
  const [progress, setProgress] = useState(reduce ? 1 : 0)
  useEffect(() => {
    if (reduce) return
    const controls = animate(0, 1, { duration: 1.4, ease: [0.65, 0, 0.35, 1], delay: 0.15, onUpdate: setProgress })
    return () => controls.stop()
  }, [route, reduce])
  const drawn = useMemo(() => partialPath(route, reduce ? 1 : progress), [route, reduce, progress])
  return <Polyline positions={drawn} pathOptions={ROUTE} />
}

/** Pin names stay hidden at city zoom, where the stops crowd together, and show from zoom 14. */
function LabelsByZoom() {
  const map = useMap()
  const sync = () => {
    map.getContainer().classList.toggle('labels-on', map.getZoom() >= 14)
  }
  useMapEvents({ zoomend: sync })
  useEffect(sync)
  return null
}

/** The plan on a map: numbered pins, a straight dotted line in visit order, start and end at zone centres. */
export function PlanMap({ stops, zones, startZone, endZone, activeId, onSelect, here = null, onRemoveHere, className = '' }: Props) {
  const reduce = useReducedMotion()
  const { pins, missing } = useMemo(() => stopPins(stops), [stops])
  const ends = useMemo(() => zonePins(zones, startZone, endZone), [zones, startZone, endZone])
  const route = useMemo(() => routePoints(pins, ends), [pins, ends])
  const bounds = useMemo(() => {
    const pts: Point[] = route.length ? [...route] : pins.map((p) => [p.lat, p.lng])
    if (here) pts.push([here.lat, here.lng])
    return boundsOf(pts)
  }, [route, pins, here])

  // Icons are rebuilt only when the plan or the highlighted stop changes.
  const icons = useMemo(() => new Map(pins.map((p) => [p.id, stopIcon(p.order, p.name, p.id === activeId)])), [pins, activeId])

  const markers = useRef(new Map<string, LeafletMarker>())
  const map = useRef<LeafletMap | null>(null)
  useEffect(() => {
    for (const p of pins) nameMarker(markers.current.get(p.id), `Stop ${p.order}: ${p.name}`, p.id === activeId)
    const active = pins.find((p) => p.id === activeId)
    const m = map.current
    if (active && m && m.getSize().x && !m.getBounds().pad(-0.1).contains([active.lat, active.lng]))
      m.panTo([active.lat, active.lng], { animate: !reduce })
  }, [pins, activeId, reduce])

  const empty = pins.length === 0
  return (
    <BaseMap
      label="Map of your plan"
      bounds={bounds}
      padRight={150}
      // The legend stack: route, start/end area and, while shared, You are here.
      padBottom={40 + 44 * ((pins.length ? 2 : 0) + (here ? 1 : 0))}
      onMap={(m) => (map.current = m)}
      className={className}
      failHint="The timeline lists every stop in order."
      overlay={
        <div className="pointer-events-none absolute bottom-7 left-3 z-[500] flex flex-col items-start gap-1">
          {!empty && (
            <span className="rounded-full border border-sepia/20 bg-card/95 px-2.5 py-1 font-mono text-[0.72rem] text-ink shadow-soft">
              <span aria-hidden="true" className="mr-1.5 inline-block w-5 border-t-[3px] border-dotted border-volt align-middle" />
              approximate route
            </span>
          )}
          {ends.map((z) => (
            <span key={z.kind} className="inline-flex items-center gap-1.5 rounded-full border border-sepia/20 bg-card/95 px-2.5 py-1 font-mono text-[0.72rem] text-ink shadow-soft">
              <Flag {...ICON} size={14} className="shrink-0 text-ink" />
              <span>
                <b className="font-semibold">{ZONE_WORDS[z.kind]}</b> · {z.label}
              </span>
            </span>
          ))}
          {here && (
            <span className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-sepia/20 bg-card/95 py-0.5 pl-2.5 pr-1 font-mono text-[0.72rem] text-ink shadow-soft">
              <span aria-hidden="true" className="size-2.5 rounded-full border-2 border-white bg-volt ring-1 ring-ink/30" />
              You are here
              {onRemoveHere && (
                <button type="button" onClick={onRemoveHere} className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 font-sans text-xs font-semibold text-leaf hover:underline">
                  <LocateOff {...ICON} size={14} />
                  Remove my location
                </button>
              )}
            </span>
          )}
          {missing.length > 0 && (
            <span className="rounded-full border border-sepia/20 bg-card/95 px-2.5 py-1 font-mono text-[0.72rem] text-ink shadow-soft">
              Not on the map (no location recorded): {missing.join(', ')}
            </span>
          )}
        </div>
      }
    >
      <LabelsByZoom />
      {route.length > 1 && <RouteLine key={JSON.stringify(route)} route={route} reduce={reduce} />}
      {ends.map((z) => (
        <Marker
          key={z.kind}
          position={[z.lat, z.lng]}
          icon={zoneIcon()}
          keyboard={false}
          zIndexOffset={-100}
          title={zoneTitle(z)}
        />
      ))}
      {here && <Marker position={[here.lat, here.lng]} icon={hereIcon()} keyboard={false} zIndexOffset={-50} title="You are here" />}
      {pins.map((p) => (
        <Marker
          key={p.id}
          position={[p.lat, p.lng]}
          icon={icons.get(p.id)}
          zIndexOffset={p.id === activeId ? 1000 : 0}
          ref={(m) => {
            if (m) markers.current.set(p.id, m)
            else markers.current.delete(p.id)
          }}
          eventHandlers={{
            add: (e) => nameMarker(e.target as LeafletMarker, `Stop ${p.order}: ${p.name}`, p.id === activeId),
            click: () => onSelect(p.id),
            // Leaflet makes the pin focusable (role=button) but does not activate it from the keyboard.
            keydown: (e) => {
              const k = (e as unknown as { originalEvent: KeyboardEvent }).originalEvent
              if (k.key !== 'Enter' && k.key !== ' ') return
              k.preventDefault()
              onSelect(p.id)
            },
          }}
        />
      ))}
    </BaseMap>
  )
}

import { ExternalLink } from 'lucide-react'
import { Marker } from 'react-leaflet'
import type { Place } from '../../lib/api'
import { placePins } from '../../lib/mapData'
import { ICON } from '../icons'
import { BaseMap } from './BaseMap'
import { placeIcon } from './pins'

/** A small still map for the place page. No recorded location means no map, said plainly. */
export function PlaceMap({ place }: { place: Place }) {
  const pin = placePins([place]).pins[0]
  if (!pin) return <p className="font-mono text-xs text-sepia">Location not recorded yet, so there is no map.</p>
  const at: [number, number] = [pin.lat, pin.lng]
  return (
    <div className="flex w-full flex-col gap-2">
      <BaseMap label={`Where ${place.name} is`} bounds={[at, at]} maxZoom={14} still className="h-44 w-full">
        <Marker position={at} icon={placeIcon(pin.category)} keyboard={false} interactive={false} />
      </BaseMap>
      <a
        href={`https://www.openstreetmap.org/?mlat=${pin.lat}&mlon=${pin.lng}#map=16/${pin.lat}/${pin.lng}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex min-h-11 items-center gap-1.5 self-center text-sm font-medium text-leaf hover:underline"
      >
        Open in OpenStreetMap <ExternalLink {...ICON} size={14} />
      </a>
    </div>
  )
}

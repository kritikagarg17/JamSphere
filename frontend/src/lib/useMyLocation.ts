import { useCallback, useEffect, useRef, useState } from 'react'
import type { LatLng, Zone } from './api'
import { nearestZone } from './mapData'

/**
 * "Use my location", privacy first:
 * - the browser is asked once per click (getCurrentPosition), never automatically and never watched;
 * - the position lives only in this hook's state: it is not sent to core-api, not stored, not logged;
 * - only the nearest zone's name leaves this hook, as the start zone the visitor could have picked by hand.
 */
export type LocateState =
  | { kind: 'idle' }
  | { kind: 'locating' }
  | { kind: 'found'; zone: string }
  | { kind: 'outside' }
  | { kind: 'error'; message: string }

export const LOCATE_MESSAGES = {
  found: (zone: string) => `Nearest area: ${zone}. Your location stays on your device.`,
  outside: 'You seem to be outside Jamshedpur. Pick a start area from the list.',
  denied: 'Location permission was refused. Pick a start area from the list.',
  unavailable: 'Your position could not be found right now. Pick a start area from the list.',
  timeout: 'Finding your position took too long. Try again, or pick a start area from the list.',
  unsupported: 'This browser cannot share a location here. Pick a start area from the list.',
  noZones: 'Start areas have not loaded yet, so there is nothing to match. Try again in a moment.',
} as const

export const SECURE_NOTE = 'Location works only on secure pages (HTTPS or localhost).'

const OPTIONS: PositionOptions = { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 }

function errorMessage(e: GeolocationPositionError): string {
  if (e.code === 1) return LOCATE_MESSAGES.denied
  if (e.code === 3) return LOCATE_MESSAGES.timeout
  return LOCATE_MESSAGES.unavailable
}

export function useMyLocation(zones: Zone[] | null, onZone: (zone: string) => void) {
  const [state, setState] = useState<LocateState>({ kind: 'idle' })
  const [position, setPosition] = useState<LatLng | null>(null)
  // Ignores an answer that arrives after a newer click or after the page is left.
  const ticket = useRef(0)
  useEffect(() => () => void ticket.current++, [])

  const locate = useCallback(() => {
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined
    if (!geo || (typeof window !== 'undefined' && window.isSecureContext === false)) {
      setState({ kind: 'error', message: LOCATE_MESSAGES.unsupported })
      return
    }
    if (!zones?.some((z) => z.centre)) {
      setState({ kind: 'error', message: LOCATE_MESSAGES.noZones })
      return
    }
    const mine = ++ticket.current
    setState({ kind: 'locating' })
    geo.getCurrentPosition(
      (pos) => {
        if (mine !== ticket.current) return
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        const near = nearestZone(here, zones)
        if (!near) {
          // Outside Jamshedpur: change nothing, keep nothing.
          setPosition(null)
          setState({ kind: 'outside' })
          return
        }
        setPosition(here)
        onZone(near.zone)
        setState({ kind: 'found', zone: near.zone })
      },
      (err) => {
        if (mine !== ticket.current) return
        setState({ kind: 'error', message: errorMessage(err) })
      },
      OPTIONS,
    )
  }, [zones, onZone])

  /** Forgets the position and hides the dot. The start zone it picked stays, like any hand-picked zone. */
  const clear = useCallback(() => {
    ticket.current++
    setPosition(null)
    setState({ kind: 'idle' })
  }, [])

  return { state, position, locate, clear }
}

import { describe, expect, it } from 'vitest'
import { makePlace } from '../test/fixtures'
import type { Stop, Zone } from './api'
import { formatDateLong } from './format'
import { boundsOf, distanceKm, escapeHtml, nearestZone, partialPath, placePins, routePoints, stopPins, zonePins, type Point } from './mapData'

/* Fictional coordinates; these are fixtures, not real places. */
const stop = (id: string, order: number, lat: number | null, lng: number | null) =>
  ({ id, order, name: `Stop ${id}`, lat, lng }) as unknown as Stop

const ZONES: Zone[] = [
  { name: 'North', areas: ['N'], centre: { lat: 22.9, lng: 86.1 } },
  { name: 'South', areas: ['S'], centre: { lat: 22.7, lng: 86.3 } },
  { name: 'Empty', areas: [], centre: null },
]

describe('stopPins', () => {
  it('keeps visit order and skips stops without coordinates, naming them', () => {
    const { pins, missing } = stopPins([stop('b', 2, 22.81, 86.2), stop('a', 1, 22.8, 86.19), stop('c', 3, null, null)])
    expect(pins.map((p) => [p.order, p.id])).toEqual([
      [1, 'a'],
      [2, 'b'],
    ])
    expect(missing).toEqual(['Stop c'])
  })

  it('treats a missing field, NaN or an out-of-range value as no location', () => {
    const odd = [{ id: 'x', order: 1, name: 'X' }, stop('y', 2, Number.NaN, 86), stop('z', 3, 95, 86)] as Stop[]
    expect(stopPins(odd)).toEqual({ pins: [], missing: ['X', 'Stop y', 'Stop z'] })
  })

  it('gives nothing for an empty plan', () => {
    expect(stopPins([])).toEqual({ pins: [], missing: [] })
  })
})

describe('placePins', () => {
  it('uses the first category, carries verification, and counts places with no location', () => {
    const { pins, missing } = placePins([
      makePlace({ id: 'lake', category: ['nature', 'family'], verification: 'visited', last_verified: '2026-12-01' }),
      makePlace({ id: 'nowhere', lat: null, lng: null }),
      makePlace({ id: 'plain', category: null }),
    ])
    expect(pins.map((p) => [p.id, p.category, p.verification])).toEqual([
      ['lake', 'nature', 'visited'],
      ['plain', null, 'unverified'],
    ])
    expect(pins[0].lastVerified).toBe('2026-12-01')
    expect(missing).toBe(1)
  })

  it('handles 131 places', () => {
    const many = Array.from({ length: 131 }, (_, i) => makePlace({ id: `p${i}`, lat: 22.7 + i / 1000, lng: 86.1 }))
    expect(placePins(many).pins).toHaveLength(131)
  })
})

describe('zonePins', () => {
  it('one combined marker when the day starts and ends in the same zone, labelled approximate', () => {
    expect(zonePins(ZONES, 'North', 'North')).toEqual([{ kind: 'start-end', zone: 'North', label: 'approx. centre of North', lat: 22.9, lng: 86.1 }])
  })

  it('separate start and end markers for different zones', () => {
    expect(zonePins(ZONES, 'North', 'South').map((z) => [z.kind, z.zone])).toEqual([
      ['start', 'North'],
      ['end', 'South'],
    ])
  })

  it('no marker for a zone with no centre, an unknown zone, or no zone list', () => {
    expect(zonePins(ZONES, 'Empty', 'Empty')).toEqual([])
    expect(zonePins(ZONES, 'Atlantis', 'South').map((z) => z.kind)).toEqual(['end'])
    expect(zonePins(null, 'North', 'North')).toEqual([])
  })
})

describe('routePoints', () => {
  const pins = stopPins([stop('a', 1, 22.8, 86.2), stop('b', 2, 22.85, 86.25)]).pins

  it('runs start, stops in order, end', () => {
    expect(routePoints(pins, zonePins(ZONES, 'North', 'South'))).toEqual([
      [22.9, 86.1],
      [22.8, 86.2],
      [22.85, 86.25],
      [22.7, 86.3],
    ])
  })

  it('a round trip starts and ends at the same centre', () => {
    const r = routePoints(pins, zonePins(ZONES, 'North', 'North'))
    expect(r[0]).toEqual(r[r.length - 1])
    expect(r).toHaveLength(4)
  })

  it('stops only when the zone has no centre, and nothing without stops', () => {
    expect(routePoints(pins, [])).toHaveLength(2)
    expect(routePoints([], zonePins(ZONES, 'North', 'North'))).toEqual([])
  })
})

describe('boundsOf', () => {
  it('wraps every point, or is null for none', () => {
    expect(
      boundsOf([
        [22.8, 86.3],
        [22.7, 86.1],
        [22.9, 86.2],
      ]),
    ).toEqual([
      [22.7, 86.1],
      [22.9, 86.3],
    ])
    expect(boundsOf([])).toBeNull()
    expect(boundsOf([[22.8, 86.2]])).toEqual([
      [22.8, 86.2],
      [22.8, 86.2],
    ])
  })
})

describe('partialPath (route draw-on)', () => {
  const line: Point[] = [
    [0, 0],
    [0, 1],
    [0, 3],
  ]
  it('starts at the first point and ends as the whole line', () => {
    expect(partialPath(line, 0)).toEqual([[0, 0]])
    expect(partialPath(line, 1)).toBe(line)
  })
  it('cuts by length, not by point count', () => {
    expect(partialPath(line, 0.5)).toEqual([
      [0, 0],
      [0, 1],
      [0, 1.5],
    ])
    expect(partialPath(line, 1 / 6)).toEqual([
      [0, 0],
      [0, 0.5],
    ])
  })
  it('survives a zero-length segment and a one-point line', () => {
    expect(partialPath([[1, 1], [1, 1], [1, 2]], 0.5)).toEqual([
      [1, 1],
      [1, 1],
      [1, 1.5],
    ])
    expect(partialPath([[1, 1]], 0.5)).toEqual([[1, 1]])
  })
})

describe('escapeHtml', () => {
  it('escapes names for marker HTML', () => {
    expect(escapeHtml(`P&M <Mall> "Hi" it's`)).toBe('P&amp;M &lt;Mall&gt; &quot;Hi&quot; it&#39;s')
  })
})

describe('formatDateLong', () => {
  it('adds the weekday so the date is never month-first ambiguous', () => {
    expect(formatDateLong('2026-12-19')).toBe('Sat 19 Dec 2026')
    expect(formatDateLong('2027-01-04')).toBe('Mon 4 Jan 2027')
    expect(formatDateLong('2028-02-29')).toBe('Tue 29 Feb 2028')
  })
  it('is null for empty or impossible dates', () => {
    expect(formatDateLong('')).toBeNull()
    expect(formatDateLong('2026-02-31')).toBeNull()
    expect(formatDateLong('19/12/2026')).toBeNull()
  })
  it('does not shift with the browser time zone', () => {
    const tz = process.env.TZ
    process.env.TZ = 'America/Los_Angeles'
    expect(formatDateLong('2026-12-19')).toBe('Sat 19 Dec 2026')
    process.env.TZ = tz
  })
})

describe('nearestZone (Use my location)', () => {
  // North (22.9, 86.1) and South (22.7, 86.3) are about 30 km apart; Empty has no centre.
  it('picks the closest zone centre when the visitor is inside town', () => {
    expect(nearestZone({ lat: 22.89, lng: 86.11 }, ZONES)?.zone).toBe('North')
    expect(nearestZone({ lat: 22.72, lng: 86.27 }, ZONES)?.zone).toBe('South')
  })

  it('counts exactly the limit as near, and just past it as outside', () => {
    const north = ZONES[0].centre!
    const step = (km: number) => ({ lat: north.lat + (km / 6371) * (180 / Math.PI), lng: north.lng }) // due north of North
    expect(distanceKm(step(25), north)).toBeCloseTo(25, 6)
    const exact = step(25)
    expect(nearestZone(exact, ZONES, distanceKm(exact, north))?.zone).toBe('North')
    expect(nearestZone(step(24.9), ZONES)?.zone).toBe('North')
    expect(nearestZone(step(25.1), ZONES)).toBeNull()
  })

  it('is null outside Jamshedpur, without zones, or for a bad position', () => {
    expect(nearestZone({ lat: 23.34, lng: 85.31 }, ZONES)).toBeNull() // about 100 km away
    expect(nearestZone({ lat: 22.9, lng: 86.1 }, [ZONES[2]])).toBeNull()
    expect(nearestZone({ lat: 22.9, lng: 86.1 }, null)).toBeNull()
    expect(nearestZone({ lat: Number.NaN, lng: 86.1 }, ZONES)).toBeNull()
  })

  it('reports the distance in km', () => {
    expect(nearestZone({ lat: 22.9, lng: 86.1 }, ZONES)).toEqual({ zone: 'North', km: 0 })
  })
})

describe('stopPins with lunch', () => {
  it('pins a lunch at a food place, skips the free lunch slot and numbers places 1, 2, 3', () => {
    const free = { id: null, kind: 'lunch', order: 2, name: 'Lunch break', lat: null, lng: null } as unknown as Stop
    const food = { ...stop('dosa', 4, 22.82, 86.21), kind: 'lunch' } as Stop
    const { pins, missing } = stopPins([stop('a', 1, 22.8, 86.19), free, stop('b', 3, 22.81, 86.2), food])
    expect(pins.map((p) => [p.order, p.id])).toEqual([
      [1, 'a'],
      [2, 'b'],
      [3, 'dosa'],
    ])
    expect(missing).toEqual([])
  })
})

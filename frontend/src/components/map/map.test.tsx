import { act, render, screen } from '@testing-library/react'
import type { Map as LeafletMap, TileLayer } from 'leaflet'
import { describe, expect, it } from 'vitest'
import { BaseMap, OSM_TILES } from './BaseMap'

function tiles(map: LeafletMap): TileLayer {
  let found: TileLayer | null = null
  map.eachLayer((l) => {
    if ('getTileUrl' in l) found = l as TileLayer
  })
  if (!found) throw new Error('no tile layer')
  return found
}

describe('BaseMap', () => {
  it('uses keyless OpenStreetMap tiles with visible attribution', () => {
    let map: LeafletMap | null = null
    render(<BaseMap label="Test map" bounds={null} onMap={(m) => (map = m)} />)
    expect(OSM_TILES).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png')
    expect(tiles(map!).options.attribution).toContain('OpenStreetMap')
    expect(screen.getByRole('region', { name: 'Test map' }).querySelector('.leaflet-control-attribution')).toHaveTextContent('OpenStreetMap contributors')
  })

  it('says plainly when tiles fail, and drops the message once a tile loads', () => {
    let map: LeafletMap | null = null
    render(<BaseMap label="Test map" bounds={null} failHint="The list still works." onMap={(m) => (map = m)} />)
    expect(screen.queryByRole('status')).toBeNull()
    act(() => {
      tiles(map!).fire('tileerror')
    })
    expect(screen.getByRole('status')).toHaveTextContent('The map background did not load, so the pins sit on a blank sheet. The list still works.')
    act(() => {
      tiles(map!).fire('tileload')
    })
    expect(screen.queryByRole('status')).toBeNull()
  })
})

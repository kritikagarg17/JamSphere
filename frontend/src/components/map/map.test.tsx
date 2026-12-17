import { act, fireEvent, render, screen } from '@testing-library/react'
import { point, type Map as LeafletMap, type TileLayer } from 'leaflet'
import { describe, expect, it, vi } from 'vitest'
import type { Bounds } from '../../lib/mapData'
import { media } from '../../test/setup'
import { BaseMap } from './BaseMap'
import { OSM_TILES, tileConfig } from '../../lib/mapTiles'
import { WHEEL_HINT_KEY } from './view'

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

  it('asks for tiles with the referrer policy OSM requires', () => {
    let map: LeafletMap | null = null
    render(<BaseMap label="Test map" bounds={null} onMap={(m) => (map = m)} />)
    expect(tiles(map!).options.referrerPolicy).toBe('strict-origin-when-cross-origin')
    const img = screen.getByRole('region', { name: 'Test map' }).querySelector<HTMLImageElement>('img.leaflet-tile')
    expect(img?.referrerPolicy).toBe('strict-origin-when-cross-origin')
    expect(screen.getByRole('region', { name: 'Test map' }).querySelector('.js-tile-logo')).toBeNull()
  })

  it('a keyed provider gets its own credit and logo next to the OSM credit, and 512 px tiles keep the zoom right', () => {
    const keyed = tileConfig({
      VITE_MAP_TILE_URL: 'https://tiles.example.test/{z}/{x}/{y}.png?key=placeholder',
      VITE_MAP_ATTRIBUTION: '&copy; <a href="https://example.test/copyright">Example Tiles</a>',
      VITE_MAP_TILE_SIZE: '512',
      VITE_MAP_LOGO_URL: 'https://example.test/logo.svg',
      VITE_MAP_LOGO_LINK: 'https://example.test/',
    })
    let map: LeafletMap | null = null
    render(<BaseMap label="Test map" bounds={null} tiles={keyed} onMap={(m) => (map = m)} />)
    const layer = tiles(map!)
    expect(layer.options).toMatchObject({ tileSize: 512, zoomOffset: -1, referrerPolicy: 'strict-origin-when-cross-origin' })
    const region = screen.getByRole('region', { name: 'Test map' })
    expect(region.querySelector('.leaflet-control-attribution')).toHaveTextContent('© Example Tiles © OpenStreetMap contributors')
    const logo = region.querySelector('.leaflet-control-attribution img.js-tile-logo')
    expect(logo).toHaveAttribute('src', 'https://example.test/logo.svg')
    expect(logo?.closest('a')).toHaveAttribute('href', 'https://example.test/')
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

/* ---------- interaction (feat/map-interaction) ---------- */

describe('BaseMap interaction', () => {
  const B: Bounds = [
    [22.7, 86.1],
    [22.9, 86.3],
  ]
  function mount(props: Partial<Parameters<typeof BaseMap>[0]> = {}) {
    let map: LeafletMap | null = null
    const view = render(<BaseMap label="Test map" bounds={B} onMap={(m) => (map = m)} {...props} />)
    return { ...view, map: map! }
  }

  it('drags, double-click zooms, pinches and keeps keyboard and zoom buttons', () => {
    const { map } = mount()
    expect(map.dragging.enabled()).toBe(true)
    expect(map.doubleClickZoom.enabled()).toBe(true)
    expect(map.touchZoom.enabled()).toBe(true)
    expect(map.keyboard.enabled()).toBe(true)
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeInTheDocument()
  })

  it('wheel zoom starts only after the map is clicked or focused, and stops when focus leaves', () => {
    const { map } = mount()
    const el = map.getContainer()
    expect(map.scrollWheelZoom.enabled()).toBe(false)
    fireEvent.mouseDown(el)
    expect(map.scrollWheelZoom.enabled()).toBe(true)
    fireEvent.focusOut(el, { relatedTarget: document.body })
    expect(map.scrollWheelZoom.enabled()).toBe(false)
    fireEvent.focusIn(el)
    expect(map.scrollWheelZoom.enabled()).toBe(true)
    // Moving focus to a pin inside the map keeps it on.
    const inside = document.createElement('button')
    el.appendChild(inside)
    fireEvent.focusOut(el, { relatedTarget: inside })
    expect(map.scrollWheelZoom.enabled()).toBe(true)
  })

  it('shows the wheel hint until first use, then never again', () => {
    const { map, unmount } = mount()
    expect(screen.getByText('Click the map, then scroll to zoom')).toBeInTheDocument()
    fireEvent.mouseDown(map.getContainer())
    expect(screen.queryByText('Click the map, then scroll to zoom')).toBeNull()
    expect(localStorage.getItem(WHEEL_HINT_KEY)).toBe('1')
    unmount()
    mount()
    expect(screen.queryByText('Click the map, then scroll to zoom')).toBeNull()
  })

  it('Reset view refits the bounds', () => {
    const { map } = mount({ maxZoom: 14 })
    vi.spyOn(map, 'getSize').mockReturnValue(point(600, 400))
    const fit = vi.spyOn(map, 'fitBounds').mockReturnValue(map)
    fireEvent.click(screen.getByRole('button', { name: 'Reset view' }))
    expect(fit).toHaveBeenCalledWith(B, expect.objectContaining({ maxZoom: 14, animate: true }))
  })

  it('on touch screens one finger scrolls the page and two fingers move the map', () => {
    media.coarse = true
    const { map } = mount()
    const el = map.getContainer()
    expect(map.dragging.enabled()).toBe(false)
    expect(map.touchZoom.enabled()).toBe(true)
    // Leaflet's CSS gives this class touch-action: pan-x pan-y, so the browser scrolls on one finger.
    expect(el).toHaveClass('leaflet-touch-zoom')
    expect(el).not.toHaveClass('leaflet-touch-drag')
    expect(screen.queryByText('Click the map, then scroll to zoom')).toBeNull()
    fireEvent.touchStart(el, { touches: [{ clientX: 1, clientY: 1 }] })
    fireEvent.touchMove(el, { touches: [{ clientX: 1, clientY: 9 }] })
    expect(screen.getByRole('status')).toHaveTextContent('Use two fingers to move the map')
  })

  it('the still map (place page) stays non-interactive', () => {
    const { map } = mount({ still: true })
    expect(map.dragging.enabled()).toBe(false)
    expect(map.touchZoom.enabled()).toBe(false)
    expect(map.doubleClickZoom.enabled()).toBe(false)
    expect(map.keyboard.enabled()).toBe(false)
    fireEvent.mouseDown(map.getContainer())
    expect(map.scrollWheelZoom.enabled()).toBe(false)
    expect(screen.queryByRole('button', { name: 'Reset view' })).toBeNull()
    expect(screen.queryByText('Click the map, then scroll to zoom')).toBeNull()
  })
})

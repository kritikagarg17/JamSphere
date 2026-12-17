/// <reference types="node" />
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { cleanAttribution, OSM_ATTRIBUTION, OSM_TILES, tileConfig } from './mapTiles'

describe('tileConfig', () => {
  it('uses OpenStreetMap tiles and credit when nothing is set', () => {
    for (const env of [{}, { VITE_MAP_TILE_URL: '' }, { VITE_MAP_TILE_URL: '   ', VITE_MAP_ATTRIBUTION: 'Ignored' }]) {
      expect(tileConfig(env)).toEqual({ url: OSM_TILES, attribution: OSM_ATTRIBUTION, tileSize: 256, zoomOffset: 0, keyed: false, logo: null })
    }
  })

  it('uses a keyed provider at 256 px by default and keeps the OSM credit after its own', () => {
    const c = tileConfig({ VITE_MAP_TILE_URL: 'https://tiles.example.test/{z}/{x}/{y}.png?key=abc', VITE_MAP_ATTRIBUTION: '&copy; Example' })
    expect(c).toMatchObject({ url: 'https://tiles.example.test/{z}/{x}/{y}.png?key=abc', tileSize: 256, zoomOffset: 0, keyed: true, logo: null })
    expect(c.attribution).toBe(`© Example ${OSM_ATTRIBUTION}`)
  })

  it('still credits OSM when the provider credit is missing', () => {
    expect(tileConfig({ VITE_MAP_TILE_URL: 'https://t.example.test/{z}/{x}/{y}.png' }).attribution).toBe(OSM_ATTRIBUTION)
  })

  it('falls back to OSM, with one warning, for a URL that is not https or lacks {z}/{x}/{y}', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const bad of ['http://t.example.test/{z}/{x}/{y}.png', 'https://t.example.test/tiles.png', 'not a url']) {
      expect(tileConfig({ VITE_MAP_TILE_URL: bad }).url).toBe(OSM_TILES)
    }
    expect(warn.mock.calls.length).toBeLessThanOrEqual(1)
  })

  it('ignores a logo that is not https', () => {
    expect(tileConfig({ VITE_MAP_TILE_URL: 'https://t.example.test/{z}/{x}/{y}.png', VITE_MAP_LOGO_URL: 'javascript:alert(1)' }).logo).toBeNull()
  })
})

describe('cleanAttribution', () => {
  it('keeps text and https links, and drops anything else', () => {
    expect(cleanAttribution('&copy; <a href="https://example.test/c">Ex</a>')).toBe('© <a href="https://example.test/c">Ex</a>')
    expect(cleanAttribution('<img src=x onerror="alert(1)">Ex <a href="javascript:alert(1)">bad</a><script>x</script>')).toBe('Ex badx')
  })
})

describe('no tile key in the repo', () => {
  it('.env.example leaves every value empty and .env.local is ignored', () => {
    const example = readFileSync('.env.example', 'utf8')
    const values = example.split('\n').filter((l) => /^\s*VITE_/.test(l)).map((l) => l.split('=').slice(1).join('=').trim())
    expect(values.length).toBeGreaterThanOrEqual(4)
    expect(values.every((v) => v === '')).toBe(true)
    expect(execFileSync('git', ['check-ignore', '-q', '--no-index', '.env.local'], { stdio: 'pipe' })).toBeDefined()
  })

  it('no tracked file holds a real-looking key= value', () => {
    // The whole repo, not only frontend/.
    const files = execFileSync('git', ['-C', '..', 'ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => /\.(ts|tsx|js|json|md|env|example|yml|yaml|html|py|toml)$/.test(f))
    const hits = files.filter((f) => /[?&]key=[A-Za-z0-9]{12,}/.test(readFileSync(`../${f}`, 'utf8')))
    expect(hits).toEqual([])
  })
})

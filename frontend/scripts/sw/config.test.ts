import { describe, expect, it } from 'vitest'
import { apiOriginOf, PRECACHED_PAGES, SHELL, swConfig, swSource } from './config.ts'

const pageFiles = ['index.html', 'discover.html', 'plan.html', 'ask.html', 'story.html', 'about.html', 'privacy.html', 'saved.html', 'share.html', 'app-shell.html']
const build = (over: Partial<Parameters<typeof swConfig>[0]> = {}) =>
  swConfig({
    assets: ['assets/index-a1.js', 'assets/Ask-b2.js', 'assets/font-c3.woff2', 'assets/font-c3.woff', 'assets/index-d4.css'],
    topFiles: [...pageFiles, 'favicon.svg', 'logo-emblem.svg', 'apple-touch-icon.png', 'manifest.webmanifest', 'og-card.png', '404.html'],
    apiBase: 'https://jamsphere-core-api.onrender.com',
    read: (f) => `contents of ${f}`,
    ...over,
  })

describe('service worker build config', () => {
  it('precaches the main pages, the app shell, the hashed assets (not woff fallbacks), the header emblem and the manifest', () => {
    const c = build()
    expect(PRECACHED_PAGES).toEqual(['/', '/discover', '/plan', '/ask', '/story', '/about', '/privacy', '/saved', '/share'])
    expect(c.precache).toEqual([
      ...PRECACHED_PAGES,
      SHELL,
      '/assets/Ask-b2.js',
      '/assets/font-c3.woff2',
      '/assets/index-a1.js',
      '/assets/index-d4.css',
      '/favicon.svg',
      '/logo-emblem.svg',
      '/apple-touch-icon.png',
      '/manifest.webmanifest',
    ])
    expect(c.shell).toBe('/app-shell')
  })

  it('lists the PNG icons once they are in the build', () => {
    expect(build({ topFiles: [...pageFiles, 'icon-192.png', 'icon-512.png'] }).precache.slice(-2)).toEqual(['/icon-192.png', '/icon-512.png'])
  })

  it('fails when a page to precache is missing', () => {
    expect(() => build({ topFiles: pageFiles.filter((f) => f !== 'app-shell.html') })).toThrow(/app-shell.html is missing/)
  })

  it('the version changes when any precached file changes, and only then', () => {
    expect(build().version).toBe(build().version)
    expect(build({ read: (f) => (f === 'assets/Ask-b2.js' ? 'changed' : `contents of ${f}`) }).version).not.toBe(build().version)
    expect(build({ read: (f) => (f === 'og-card.png' ? 'changed' : `contents of ${f}`) }).version).toBe(build().version)
  })

  it('takes the exact API origin from VITE_API_BASE, and none for a same-site API', () => {
    expect(apiOriginOf('https://jamsphere-core-api.onrender.com')).toBe('https://jamsphere-core-api.onrender.com')
    expect(apiOriginOf('https://api.example.test:8443/base/')).toBe('https://api.example.test:8443')
    expect(apiOriginOf('')).toBe('')
    expect(apiOriginOf('/api-root')).toBe('')
  })

  it('writes the config into the template, and refuses a template without the placeholder', () => {
    const out = swSource('const CONFIG = __SW_CONFIG__\nrest', build())
    expect(out).toContain('"apiOrigin":"https://jamsphere-core-api.onrender.com"')
    expect(out).not.toContain('__SW_CONFIG__')
    expect(() => swSource('const CONFIG = {}', build())).toThrow(/placeholder/)
  })
})

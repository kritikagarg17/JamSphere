/**
 * What dist/sw.js precaches, and how its config is written into the template. Pure, so it is unit-tested
 * (src/lib/sw.test.ts); scripts/build-sw.ts does the file reading and writing.
 */
import { createHash } from 'node:crypto'

/** Prerendered pages for the main routes, plus My plans and Share (they open offline from this device). */
export const PRECACHED_PAGES = ['/', '/discover', '/plan', '/ask', '/story', '/about', '/privacy', '/saved', '/share'] as const
/** The bare app shell (no prerendered content) for navigations to pages that are not precached. */
export const SHELL = '/app-shell'
/** Unhashed files worth having offline. The icons are listed only when they exist. */
const EXTRA = ['favicon.svg', 'logo-emblem.svg', 'apple-touch-icon.png', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png']

export interface SwConfig {
  version: string
  precache: string[]
  shell: string
  apiOrigin: string
}

/** The exact origin of VITE_API_BASE ('' when the API is on this site: empty or a path). */
export function apiOriginOf(base: string): string {
  if (!/^https?:\/\//i.test(base.trim())) return ''
  return new URL(base.trim()).origin
}

const fileOf = (page: string) => (page === '/' ? 'index.html' : `${page.slice(1)}.html`)

export function swConfig(opts: { assets: string[]; topFiles: string[]; apiBase: string; read: (rel: string) => Buffer | string }): SwConfig {
  const { assets, topFiles, apiBase, read } = opts
  const pages = [...PRECACHED_PAGES, SHELL]
  for (const p of pages) if (!topFiles.includes(fileOf(p))) throw new Error(`sw: ${fileOf(p)} is missing from the build; run prerender first.`)
  // Browsers that run a service worker all read woff2, so the woff fallbacks are left to the network.
  const hashed = assets.filter((a) => !a.endsWith('.woff') && !a.endsWith('.map')).sort()
  const extra = EXTRA.filter((f) => topFiles.includes(f))
  const files = [...pages.map(fileOf), ...hashed, ...extra]
  const hash = createHash('sha256')
  for (const f of files) hash.update(f).update(read(f))
  return {
    version: hash.digest('hex').slice(0, 12),
    precache: [...pages, ...[...hashed, ...extra].map((f) => `/${f}`)],
    shell: SHELL,
    apiOrigin: apiOriginOf(apiBase),
  }
}

/** The template with its one placeholder replaced. Throws if the template has lost the placeholder. */
export function swSource(template: string, config: SwConfig): string {
  if (!template.includes('const CONFIG = __SW_CONFIG__')) throw new Error('sw: scripts/sw/sw.js has no __SW_CONFIG__ placeholder.')
  return template.replace('const CONFIG = __SW_CONFIG__', `const CONFIG = ${JSON.stringify(config)}`)
}

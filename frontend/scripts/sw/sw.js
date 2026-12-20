/*
 * JamSphere service worker, written by hand (no library). See docs/offline.md.
 * This is a template: scripts/build-sw.ts replaces __SW_CONFIG__ at build time and writes dist/sw.js.
 *   version     hash of every precached file and of this template: names the caches.
 *   precache    paths fetched on install: the prerendered pages, the app shell and the hashed assets.
 *   shell       the app shell, for navigations to pages that are not precached.
 *   apiOrigin   the exact origin of VITE_API_BASE at build time ('' means the API is on this site).
 * Rules: only GET is ever cached. Only a 200 the browser can read is stored (never opaque, never a redirect).
 * Cross-origin requests are never touched, except GETs to six read-only API paths on the API origin.
 * A new version waits until the visitor presses Reload (the page posts SKIP_WAITING).
 */
const CONFIG = __SW_CONFIG__

const PREFIX = 'jamsphere-'
const SHELL_CACHE = `${PREFIX}shell-${CONFIG.version}`
const API_CACHE = `${PREFIX}api-${CONFIG.version}`
const IMAGE_CACHE = `${PREFIX}images-${CONFIG.version}`
const CURRENT = [SHELL_CACHE, API_CACHE, IMAGE_CACHE]
const NETWORK_TIMEOUT_MS = 3000
const API_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
const IMAGE_MAX_ENTRIES = 60
const STORED_AT = 'x-jamsphere-stored-at'
const PRECACHED = new Set(CONFIG.precache)

/** The six read-only API paths that may be cached: the place list, one place, interests, site photos, the Story chapters and one chapter. */
function isCachedApiPath(pathname) {
  return (
    pathname === '/api/places' ||
    /^\/api\/places\/[^/]+$/.test(pathname) ||
    pathname === '/api/interests' ||
    pathname === '/api/site-photos' ||
    pathname === '/api/story' ||
    /^\/api\/story\/[^/]+$/.test(pathname)
  )
}

/**
 * What to do with a request: 'none' (the browser handles it), 'navigate', 'precache', 'api' or 'image'.
 * A Discover search (?q=) is the visitor's own words, so it is never cached.
 */
function strategyFor(request, ownOrigin) {
  if (request.method !== 'GET') return 'none'
  const url = new URL(request.url)
  const apiOrigin = CONFIG.apiOrigin || ownOrigin
  if (url.origin === apiOrigin && isCachedApiPath(url.pathname)) return url.searchParams.has('q') ? 'none' : 'api'
  if (url.origin !== ownOrigin) return 'none'
  if (request.mode === 'navigate') return 'navigate'
  if (url.search === '' && PRECACHED.has(url.pathname)) return 'precache'
  // The page background picture is decoration: never cached, so offline the paper colour shows instead.
  if (url.pathname.startsWith('/textures/')) return 'none'
  if (request.destination === 'image' || url.pathname.startsWith('/media/')) return 'image'
  return 'none'
}

/** Only a full 200 the page could read itself. Opaque, redirected, partial and error responses are never stored. */
function storable(response) {
  return !!response && response.status === 200 && !response.redirected && (response.type === 'basic' || response.type === 'cors' || response.type === 'default')
}

/** A copy of an API response with the time it was stored, so copies older than 7 days are never used. */
async function stamped(response, now) {
  const headers = new Headers(response.headers)
  headers.set(STORED_AT, String(now))
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers })
}

function isFresh(response, now) {
  const at = Number(response?.headers.get(STORED_AT))
  return Number.isFinite(at) && at > 0 && now - at <= API_MAX_AGE_MS
}

async function freshApiCopy(request) {
  const cache = await caches.open(API_CACHE)
  const hit = await cache.match(request)
  return hit && isFresh(hit, Date.now()) ? hit : null
}

/**
 * Network first. The network always goes out; if it has not answered in 3 seconds, or fails, or answers with a
 * server error, the last copy (at most 7 days old) is used. With no copy, the page waits for the network.
 */
function networkFirst(event) {
  const { request } = event
  const network = fetch(request).then(async (response) => {
    if (storable(response)) {
      const copy = await stamped(response.clone(), Date.now())
      await (await caches.open(API_CACHE)).put(request, copy)
    }
    return response
  })
  event.waitUntil(network.catch(() => {}))
  return new Promise((resolve, reject) => {
    let done = false
    const finish = (response) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(response)
    }
    const timer = setTimeout(() => {
      freshApiCopy(request).then((copy) => copy && finish(copy), () => {})
    }, NETWORK_TIMEOUT_MS)
    network.then(
      async (response) => {
        if (response.status >= 500 && !done) {
          const copy = await freshApiCopy(request).catch(() => null)
          return finish(copy ?? response)
        }
        finish(response)
      },
      async (error) => {
        const copy = await freshApiCopy(request).catch(() => null)
        if (copy) return finish(copy)
        if (!done) {
          done = true
          clearTimeout(timer)
          reject(error)
        }
      },
    )
  })
}

/** Keeps the newest entries: Cache Storage lists keys in the order they were added. */
async function trim(cache, max) {
  const keys = await cache.keys()
  for (const key of keys.slice(0, Math.max(0, keys.length - max))) await cache.delete(key)
}

/** Images already shown: the cached copy at once, refreshed in the background; at most 60 kept. */
async function staleWhileRevalidate(event) {
  const { request } = event
  const cache = await caches.open(IMAGE_CACHE)
  const hit = await cache.match(request)
  const update = fetch(request).then(async (response) => {
    if (storable(response)) {
      await cache.delete(request)
      await cache.put(request, response.clone())
      await trim(cache, IMAGE_MAX_ENTRIES)
    }
    return response
  })
  if (hit) {
    event.waitUntil(update.catch(() => {}))
    return hit
  }
  return update
}

async function precached(request) {
  const hit = await caches.match(new URL(request.url).pathname, { cacheName: SHELL_CACHE })
  return hit ?? fetch(request)
}

/** Pages: a precached page at once; any other page from the network, or the app shell when offline or slow. */
async function navigate(event) {
  const { request } = event
  const path = new URL(request.url).pathname.replace(/(.)\/$/, '$1')
  const cache = await caches.open(SHELL_CACHE)
  const page = await cache.match(path)
  if (page) return page
  const shell = await cache.match(CONFIG.shell)
  const network = fetch(request)
  if (!shell) return network
  return new Promise((resolve) => {
    let done = false
    const finish = (response) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(response)
    }
    const timer = setTimeout(() => finish(shell), NETWORK_TIMEOUT_MS)
    network.then(finish, () => finish(shell))
  })
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE)
      await Promise.all(
        CONFIG.precache.map(async (path) => {
          // Hashed assets never change, so the HTTP cache may answer; everything else is revalidated.
          const response = await fetch(new Request(new URL(path, self.location.href), { cache: path.startsWith('/assets/') ? 'default' : 'no-cache' }))
          if (!storable(response)) throw new Error(`precache failed for ${path}: ${response.status}`)
          await cache.put(path, response)
        }),
      )
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith(PREFIX) && !CURRENT.includes(name)) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const strategy = strategyFor(event.request, self.location.origin)
  if (strategy === 'navigate') event.respondWith(navigate(event))
  else if (strategy === 'precache') event.respondWith(precached(event.request))
  else if (strategy === 'api') event.respondWith(networkFirst(event))
  else if (strategy === 'image') event.respondWith(staleWhileRevalidate(event))
})

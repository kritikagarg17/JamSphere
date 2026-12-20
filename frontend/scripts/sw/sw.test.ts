/// <reference types="node" />
/**
 * The service worker template (scripts/sw/sw.js), run against a fake Cache Storage and fetch.
 * Covers the caching rules in docs/offline.md: what is intercepted, what is stored, timeouts and clean-up.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { swSource, type SwConfig } from './config.ts'

const ORIGIN = 'https://jamsphere.test'
const API = 'https://core-api.test'
const template = readFileSync(join(__dirname, 'sw.js'), 'utf8')

class FakeCache {
  entries = new Map<string, Response>()
  key = (r: Request | string) => new URL(typeof r === 'string' ? r : r.url, ORIGIN).href
  async match(r: Request | string) {
    return this.entries.get(this.key(r))?.clone()
  }
  async put(r: Request | string, res: Response) {
    this.entries.set(this.key(r), res)
  }
  async delete(r: Request | string) {
    return this.entries.delete(this.key(r))
  }
  async keys() {
    return [...this.entries.keys()].map((u) => new Request(u))
  }
}

class FakeCaches {
  stores = new Map<string, FakeCache>()
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache())
    return this.stores.get(name)!
  }
  async keys() {
    return [...this.stores.keys()]
  }
  async delete(name: string) {
    return this.stores.delete(name)
  }
  async match(r: Request | string, opts?: { cacheName?: string }) {
    const names = opts?.cacheName ? [opts.cacheName] : [...this.stores.keys()]
    for (const n of names) {
      const hit = await this.stores.get(n)?.match(r)
      if (hit) return hit
    }
    return undefined
  }
}

interface Worker {
  strategyFor: (r: Request, origin: string) => string
  storable: (r: unknown) => boolean
  handlers: Record<string, (e: unknown) => void>
  CURRENT: string[]
  API_CACHE: string
  IMAGE_CACHE: string
  SHELL_CACHE: string
  skipped: () => boolean
}

const CONFIG: SwConfig = { version: 'v2', precache: ['/', '/discover', '/app-shell', '/assets/app-abc.js'], shell: '/app-shell', apiOrigin: API }

function load(caches: FakeCaches, fetch: (r: Request) => Promise<Response>, config = CONFIG): Worker {
  const handlers: Record<string, (e: unknown) => void> = {}
  let skipped = false
  const self = {
    location: { origin: ORIGIN, href: `${ORIGIN}/sw.js` },
    addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
    skipWaiting: () => {
      skipped = true
    },
    clients: { claim: async () => {} },
  }
  const code = swSource(template, config)
  const run = new Function(
    'self',
    'caches',
    'fetch',
    `${code}\nreturn { strategyFor, storable, CURRENT, API_CACHE, IMAGE_CACHE, SHELL_CACHE }`,
  ) as (...a: unknown[]) => Omit<Worker, 'handlers' | 'skipped'>
  const w = run(self, caches, (r: Request | string) => fetch(typeof r === 'string' ? new Request(new URL(r, ORIGIN)) : r))
  return { ...w, handlers, skipped: () => skipped }
}

/** Runs the fetch handler like a browser: the response it gives, or null when it leaves the request alone. */
async function respond(w: Worker, request: Request): Promise<Response | null> {
  let answer: Promise<Response> | null = null
  const waits: Promise<unknown>[] = []
  w.handlers.fetch({ request, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => waits.push(p) })
  const res = answer ? await answer : null
  await Promise.all(waits)
  return res
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
/** Node's Request refuses mode navigate, so it is set on the object, as a browser's page request has it. */
const nav = (path: string) => Object.defineProperty(new Request(ORIGIN + path), 'mode', { value: 'navigate' })

describe('service worker: what it touches', () => {
  const w = load(new FakeCaches(), async () => json({}))
  const s = (url: string, init?: RequestInit) => w.strategyFor(new Request(url, init), ORIGIN)

  it('caches only GETs to the six read-only API paths on the build-time API origin', () => {
    expect(s(`${API}/api/places?limit=100&offset=0`)).toBe('api')
    expect(s(`${API}/api/places/jubilee-park`)).toBe('api')
    expect(s(`${API}/api/interests`)).toBe('api')
    expect(s(`${API}/api/site-photos`)).toBe('api')
    expect(s(`${API}/api/story`)).toBe('api')
    expect(s(`${API}/api/story/jubilee`)).toBe('api')
    expect(s(`${ORIGIN}/api/story/jubilee`)).toBe('none')
    expect(s(`${ORIGIN}/api/story`)).toBe('none')
    for (const path of ['/api/ask', '/api/itinerary', '/api/parse-query', '/api/zones', '/api/travel', '/api/story/a/b', '/health', '/api/places/a/b'])
      expect(s(`${API}${path}`), path).toBe('none')
  })

  it('never intercepts POST, the Ask endpoint, the plan request or a Discover search', () => {
    expect(s(`${API}/api/ask`, { method: 'POST', body: '{}' })).toBe('none')
    expect(s(`${API}/api/itinerary`, { method: 'POST', body: '{}' })).toBe('none')
    expect(s(`${API}/api/places`, { method: 'POST', body: '{}' })).toBe('none')
    expect(s(`${API}/api/places?q=lake`)).toBe('none')
  })

  it('leaves every other cross-origin request alone: tiles, Google Forms, source links, another API host', () => {
    expect(s('https://tile.openstreetmap.org/12/1/2.png')).toBe('none')
    expect(s('https://api.maptiler.com/maps/streets-v4/1/2/3.png?key=k')).toBe('none')
    expect(s('https://docs.google.com/forms/d/e/x/viewform')).toBe('none')
    expect(s('https://en.wikipedia.org/wiki/Jamshedpur')).toBe('none')
    expect(s('https://evil.test/api/places')).toBe('none')
    expect(s(`${ORIGIN}/api/places`)).toBe('none') // the API lives on API, not on this site
  })

  it('handles same-origin pages, precached files and images only', () => {
    expect(w.strategyFor(nav('/places/dimna-lake'), ORIGIN)).toBe('navigate')
    expect(s(`${ORIGIN}/assets/app-abc.js`)).toBe('precache')
    expect(s(`${ORIGIN}/media/dimna-lake.jpg`)).toBe('image')
    expect(s(`${ORIGIN}/assets/other-chunk.js`)).toBe('none')
    expect(s(`${ORIGIN}/sw.js`)).toBe('none')
  })

  it('never caches the page background picture, so offline the paper colour shows', () => {
    expect(s(`${ORIGIN}/textures/jubilee-dots-bg.webp`)).toBe('none')
    expect(w.strategyFor(Object.defineProperty(new Request(`${ORIGIN}/textures/jubilee-dots-bg.webp`), 'destination', { value: 'image' }), ORIGIN)).toBe('none')
  })

  it('with the API on the same site, the API paths there are the cached ones', () => {
    const same = load(new FakeCaches(), async () => json({}), { ...CONFIG, apiOrigin: '' })
    expect(same.strategyFor(new Request(`${ORIGIN}/api/places`), ORIGIN)).toBe('api')
    expect(same.strategyFor(new Request(`${API}/api/places`), ORIGIN)).toBe('none')
  })

  it('stores only a readable 200: never opaque, redirected, partial or failed responses', () => {
    expect(w.storable({ status: 200, type: 'basic', redirected: false })).toBe(true)
    expect(w.storable({ status: 200, type: 'cors', redirected: false })).toBe(true)
    expect(w.storable({ status: 0, type: 'opaque', redirected: false })).toBe(false)
    expect(w.storable({ status: 200, type: 'opaqueredirect', redirected: false })).toBe(false)
    expect(w.storable({ status: 200, type: 'basic', redirected: true })).toBe(false)
    for (const status of [204, 206, 301, 404, 429, 500, 503]) expect(w.storable({ status, type: 'basic', redirected: false })).toBe(false)
  })
})

describe('service worker: API, network first', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }))
  afterEach(() => vi.useRealTimers())
  const url = `${API}/api/places?limit=100&offset=0`

  it('stores a 200 with its time and answers from the network', async () => {
    const caches = new FakeCaches()
    const w = load(caches, async () => json({ places: [1] }))
    const res = await respond(w, new Request(url))
    expect(await res!.json()).toEqual({ places: [1] })
    const kept = await (await caches.open(w.API_CACHE)).match(url)
    expect(kept!.headers.get('x-jamsphere-stored-at')).toBe(String(Date.now()))
  })

  it('never stores a non-200, and a server error falls back to the last copy', async () => {
    const caches = new FakeCaches()
    let answer = json({ places: [1] })
    const w = load(caches, async () => answer)
    await respond(w, new Request(url))
    answer = json({ error: { code: 'x', message: 'y' } }, 503)
    const res = await respond(w, new Request(url))
    expect(res!.status).toBe(200)
    expect(await res!.json()).toEqual({ places: [1] })
    answer = json({}, 404)
    await respond(w, new Request(`${API}/api/places/missing`))
    expect(await (await caches.open(w.API_CACHE)).match(`${API}/api/places/missing`)).toBeUndefined()
  })

  it('offline: the last copy; with no copy, the network error', async () => {
    const caches = new FakeCaches()
    let online = true
    const w = load(caches, async () => (online ? json({ places: [1] }) : Promise.reject(new TypeError('Failed to fetch'))))
    await respond(w, new Request(url))
    online = false
    expect(await (await respond(w, new Request(url)))!.json()).toEqual({ places: [1] })
    await expect(respond(w, new Request(`${API}/api/interests`))).rejects.toThrow('Failed to fetch')
  })

  it('a copy older than 7 days is never used', async () => {
    const caches = new FakeCaches()
    let online = true
    const w = load(caches, async () => (online ? json({ places: [1] }) : Promise.reject(new TypeError('Failed to fetch'))))
    await respond(w, new Request(url))
    online = false
    vi.setSystemTime(Date.now() + 7 * 24 * 3600 * 1000 + 1)
    await expect(respond(w, new Request(url))).rejects.toThrow('Failed to fetch')
  })

  it('slow network: the copy after 3 seconds, and the late answer still refreshes the copy', async () => {
    const caches = new FakeCaches()
    let release: (r: Response) => void = () => {}
    let slow = false
    const w = load(caches, (async () => (slow ? new Promise<Response>((r) => (release = r)) : json({ v: 1 }))) as never)
    await respond(w, new Request(url))
    slow = true
    let res: Response | null = null
    const waits: Promise<unknown>[] = []
    w.handlers.fetch({
      request: new Request(url),
      respondWith: (p: Promise<Response>) => p.then((r) => (res = r)),
      waitUntil: (p: Promise<unknown>) => waits.push(p),
    })
    await vi.advanceTimersByTimeAsync(2_900)
    expect(res).toBeNull() // the network gets its 3 seconds first
    await vi.advanceTimersByTimeAsync(200)
    expect(await res!.json()).toEqual({ v: 1 })
    release(json({ v: 2 }))
    await Promise.all(waits)
    expect(await (await (await caches.open(w.API_CACHE)).match(url))!.json()).toEqual({ v: 2 })
  })
})

describe('service worker: pages, images and versions', () => {
  it('install precaches every listed path; a failed file fails the install', async () => {
    const caches = new FakeCaches()
    const w = load(caches, async (r) => new Response(`file ${new URL(r.url).pathname}`))
    const waits: Promise<unknown>[] = []
    w.handlers.install({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect((await (await caches.open(w.SHELL_CACHE)).keys()).map((k) => new URL(k.url).pathname)).toEqual(CONFIG.precache)
    const bad = load(new FakeCaches(), async () => new Response('gone', { status: 404 }))
    const failed: Promise<unknown>[] = []
    bad.handlers.install({ waitUntil: (p: Promise<unknown>) => failed.push(p) })
    await expect(Promise.all(failed)).rejects.toThrow(/precache failed/)
  })

  it('a precached page opens offline; any other page offline gets the app shell', async () => {
    const caches = new FakeCaches()
    const shell = await caches.open('jamsphere-shell-v2')
    await shell.put('/discover', new Response('discover page'))
    await shell.put('/app-shell', new Response('app shell'))
    const w = load(caches, () => Promise.reject(new TypeError('offline')))
    expect(await (await respond(w, nav('/discover?q=lake')))!.text()).toBe('discover page')
    expect(await (await respond(w, nav('/places/dimna-lake')))!.text()).toBe('app shell')
    expect(await (await respond(w, nav('/saved/abc')))!.text()).toBe('app shell')
  })

  it('images: the stored copy at once, at most 60 kept, newest first out last', async () => {
    const caches = new FakeCaches()
    const w = load(caches, async () => new Response('img', { headers: { 'Content-Type': 'image/jpeg' } }))
    for (let i = 0; i < 65; i++) await respond(w, new Request(`${ORIGIN}/media/p${i}.jpg`))
    const keys = (await (await caches.open(w.IMAGE_CACHE)).keys()).map((k) => new URL(k.url).pathname)
    expect(keys).toHaveLength(60)
    expect(keys[0]).toBe('/media/p5.jpg')
    expect(keys.at(-1)).toBe('/media/p64.jpg')
  })

  it('activate deletes every older JamSphere cache and keeps other sites’ caches', async () => {
    const caches = new FakeCaches()
    for (const n of ['jamsphere-shell-v1', 'jamsphere-api-v1', 'jamsphere-images-v1', 'jamsphere-shell-v2', 'someone-else']) await caches.open(n)
    const w = load(caches, async () => json({}))
    const waits: Promise<unknown>[] = []
    w.handlers.activate({ waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    expect((await caches.keys()).sort()).toEqual(['jamsphere-shell-v2', 'someone-else'])
  })

  it('a new version waits: it takes over only on SKIP_WAITING from the page', () => {
    const w = load(new FakeCaches(), async () => json({}))
    w.handlers.message({ data: 'something else' })
    expect(w.skipped()).toBe(false)
    w.handlers.message({ data: 'SKIP_WAITING' })
    expect(w.skipped()).toBe(true)
  })
})

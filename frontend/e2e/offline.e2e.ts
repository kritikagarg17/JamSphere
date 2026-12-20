import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { planADay, WIDTHS } from './helpers'

/**
 * The production build with its service worker (docs/offline.md), the only project that allows service workers.
 * Each test has a fresh browser context, so the worker installs from nothing. The browser is put offline with
 * Playwright's setOffline, which also cuts the service worker's own network.
 */

const SW_FILE = join(import.meta.dirname, '.offline-dist', 'sw.js')
const WAKING = /waking up/i

/** First visit: Home, then wait until the worker controls the page (its install has precached everything). */
async function install(page: Page) {
  await page.context().route('https://tile.openstreetmap.org/**', (r) => r.abort())
  await page.goto('/')
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready) && navigator.serviceWorker.controller !== null, null, { timeout: 30_000 })
}

/** A normal visit: Discover, one place, a plan built and saved, Ask. Returns the place's path and name. */
async function visit(page: Page) {
  await page.goto('/discover')
  const first = page.getByRole('main').locator('a[href^="/places/"]').first()
  await expect(first).toBeVisible()
  const href = (await first.getAttribute('href'))!
  // The prerendered page shows its heading before the place's API answer arrives; wait for that answer (the worker
  // caches it before handing it over), or leaving at once can cancel it and the place then fails offline.
  const placeApi = page.waitForResponse((r) => new URL(r.url()).pathname === `/api${href}` && r.ok())
  await page.goto(href)
  await placeApi
  const name = (await page.getByRole('heading', { level: 1 }).innerText()).replace(/\s+/g, ' ').trim()
  await page.goto('/plan')
  await planADay(page)
  await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
  await page.getByRole('button', { name: 'Save plan' }).click()
  await expect(page.getByRole('link', { name: 'Saved' })).toBeVisible()
  await page.goto('/ask')
  await expect(page.getByLabel('Your question')).toBeVisible()
  return { href, name }
}

const offline = (context: BrowserContext, value = true) => context.setOffline(value)

async function cacheReport(page: Page) {
  return page.evaluate(async () => {
    const out: Record<string, { entries: number; bytes: number; urls: string[] }> = {}
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      const keys = await cache.keys()
      let bytes = 0
      for (const k of keys) bytes += (await (await cache.match(k))!.blob()).size
      out[name] = { entries: keys.length, bytes, urls: keys.map((k) => k.url) }
    }
    return out
  })
}

for (const { name: size, width, height } of WIDTHS) {
  test.describe(`offline at ${size}px`, () => {
    test.use({ viewport: { width, height } })

    test('Home, Discover, a place page and a saved plan open offline', async ({ page, context }) => {
      await install(page)
      const place = await visit(page)
      await offline(context)
      await page.goto('/')
      await expect(page.getByRole('status').filter({ hasText: 'You are offline. Saved places and your last plan still work.' })).toBeVisible()
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.goto('/discover')
      await expect(page.getByRole('main').locator('a[href^="/places/"]').first()).toBeVisible()
      await page.goto(place.href)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(new RegExp(place.name.split(' ')[0]))
      await page.goto('/saved')
      const saved = page.getByRole('main').locator('a[href^="/saved/"]').first()
      await expect(saved).toBeVisible()
      await saved.click()
      await expect(page).toHaveURL(/\/saved\/.+/)
      await expect(page.getByText(/Times are as they were then/)).toBeVisible()
      // The latest plan the planner keeps, without the network.
      await page.goto('/plan')
      await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
      await expect(page.getByText(WAKING)).toHaveCount(0)
    })

    test('Story chapters seen online still show offline', async ({ page, context }) => {
      await install(page)
      // Wait for the chapters answer: the worker stores it before handing it over.
      const storyApi = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/story' && r.ok())
      await page.goto('/story?view=list')
      await storyApi
      const chapters = page.getByRole('main').locator('a[href^="/story/"]')
      await expect(chapters.first()).toBeVisible()
      const online = await chapters.count()
      await offline(context)
      await page.goto('/story?view=list')
      await expect(page.getByRole('status').filter({ hasText: 'You are offline.' })).toBeVisible()
      await expect(chapters.first()).toBeVisible()
      await expect(chapters).toHaveCount(online)
      await expect(page.getByText('The chapters did not load')).toHaveCount(0)
    })

    test('a chapter opens offline from the 3D, gallery and list views, with no broken photo', async ({ page, context }) => {
      await install(page)
      const storyApi = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/story' && r.ok())
      await page.goto('/story?view=list')
      await storyApi
      await expect(page.getByRole('main').locator('a[href^="/story/"]').first()).toBeVisible()
      await offline(context)

      /** Opens a chapter by tapping its link, as a visitor does, and checks the chapter page. */
      const open = async (link: import('@playwright/test').Locator) => {
        const href = (await link.getAttribute('href'))!
        const title = (await link.innerText()).replace(/\s+/g, ' ').trim()
        await link.click()
        await expect(page).toHaveURL(new RegExp(`${href}$`))
        // The link may carry more than the title (the list adds the chapter number); the page's heading is the title.
        await expect.poll(async () => title.includes(((await page.getByRole('heading', { level: 1 }).textContent()) ?? '#').replace(/\s+/g, ' ').trim())).toBe(true)
        await expect(page.getByText('This chapter needs a connection')).toHaveCount(0)
        await expect(page.getByText('That chapter did')).toHaveCount(0)
        // Every photo shown has loaded; one never loaded before is the pen sketch, with no credit.
        const broken = await page
          .getByRole('main')
          .locator('img[data-photo-frame]')
          .evaluateAll((imgs) => (imgs as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth === 0).length)
        expect(broken).toBe(0)
        return href
      }

      const seen: string[] = []
      await page.goto('/story?view=3d')
      const corridor = page.locator('section[aria-labelledby="corridor-h"] a[href^="/story/"]')
      await expect(corridor).toBeVisible({ timeout: 20_000 })
      seen.push(await open(corridor))

      await page.goto('/story?view=gallery')
      const gallery = page.locator('[data-frame] h3 a')
      await expect(gallery.first()).toBeVisible()
      seen.push(await open(gallery.nth(1)))

      await page.goto('/story?view=list')
      const list = page.getByRole('main').locator('a[href^="/story/"]')
      await expect(list.first()).toBeVisible()
      seen.push(await open(list.nth(2)))
      expect(new Set(seen).size).toBe(3)
    })

    test('offline, a chapter with nothing cached says it needs a connection and links back to Story', async ({ page, context }) => {
      await install(page)
      await offline(context)
      await page.goto('/story/chapter-1')
      await expect(page.getByRole('heading', { name: 'This chapter needs a connection' })).toBeVisible()
      await page.getByRole('link', { name: /Back to the story gallery/ }).click()
      await expect(page).toHaveURL(/\/story$/)
    })

    test('Ask, Describe your day, the plan builder and Report say they need a connection; online again works', async ({ page, context }) => {
      await install(page)
      const place = await visit(page)
      await offline(context)
      await page.goto('/ask')
      await expect(page.getByText('Ask needs a connection.')).toBeVisible()
      await expect(page.getByRole('button', { name: 'Ask', exact: true })).toBeDisabled()
      await page.goto('/plan')
      const describeBox = page.getByRole('region', { name: 'Describe your day' })
      await expect(describeBox.getByText('Describe your day needs a connection.')).toBeVisible()
      await expect(describeBox.getByRole('button', { name: 'Read my words' })).toBeDisabled()
      await page.goto(place.href)
      await expect(page.getByRole('main').getByText('Reporting needs a connection')).toBeVisible()
      await expect(page.getByRole('contentinfo').getByText('Reporting needs a connection')).toBeVisible()
      await expect(page.getByText(WAKING)).toHaveCount(0)

      await offline(context, false)
      await expect(page.getByText('You are offline.')).toHaveCount(0)
      await expect(page.getByRole('main').getByRole('link', { name: /Report/ }).first()).toBeVisible()
      await page.goto('/ask')
      await page.getByLabel('Your question').fill('When is the best time to visit?')
      await page.getByRole('button', { name: 'Ask', exact: true }).click()
      await expect(page.getByRole('region', { name: 'Answer' })).not.toHaveText(/needs a connection/)
      await expect(page.getByRole('region', { name: 'Answer' }).getByText(/note|season|winter|October|weather/i).first()).toBeVisible()
    })
  })
}

test('the Ask endpoint, plans and searches are never cached or answered from a cache', async ({ page }) => {
  await install(page)
  const fromCache: string[] = []
  page.on('response', (r) => {
    if (r.fromServiceWorker() && /\/api\/(ask|itinerary|parse-query)/.test(r.url())) fromCache.push(r.url())
  })
  await visit(page)
  for (let i = 0; i < 2; i++) {
    await page.goto('/ask')
    await page.getByLabel('Your question').fill('Where is Jubilee Park?')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(page.getByRole('region', { name: 'Answer' })).toHaveAttribute('aria-busy', 'false')
  }
  await page.goto('/discover?q=lake')
  await expect(page.getByRole('main').locator('a[href^="/places/"]').first()).toBeVisible()
  expect(fromCache).toEqual([])
  const urls = Object.values(await cacheReport(page)).flatMap((c) => c.urls)
  expect(urls.filter((u) => /\/api\/(ask|itinerary|parse-query)|[?&]q=/.test(u))).toEqual([])
  // Only the read-only API paths are stored.
  for (const u of urls.filter((x) => x.includes('/api/'))) expect(new URL(u).pathname).toMatch(/^\/api\/(places(\/[^/]+)?|interests|site-photos|story(\/[^/]+)?)$/)
})

test('a new version waits for Reload, then replaces the old cache and deletes it', async ({ page }) => {
  const original = readFileSync(SW_FILE, 'utf8')
  try {
    await install(page)
    const before = Object.keys(await cacheReport(page))
    const version = /"version":"([^"]+)"/.exec(original)![1]
    expect(before.every((n) => n.endsWith(version))).toBe(true)
    writeFileSync(SW_FILE, original.replace(`"version":"${version}"`, `"version":"${version}next"`))
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update())
    const notice = page.getByRole('status').filter({ hasText: 'New version ready.' })
    await expect(notice).toBeVisible({ timeout: 30_000 })
    // Not taken over in the middle of the visit: the old worker still controls the page and its cache is there.
    expect(Object.keys(await cacheReport(page))).toContain(`jamsphere-shell-${version}`)
    await Promise.all([page.waitForEvent('load'), notice.getByRole('button', { name: 'Reload' }).click()])
    await expect
      .poll(async () => Object.keys(await cacheReport(page)).sort(), { timeout: 20_000 })
      .toEqual(expect.arrayContaining([`jamsphere-shell-${version}next`]))
    const after = Object.keys(await cacheReport(page))
    expect(after.filter((n) => n.includes(version) && !n.endsWith('next'))).toEqual([])
    await expect(notice).toHaveCount(0)
  } finally {
    writeFileSync(SW_FILE, original)
  }
})

test('cache size after a normal visit, and Home with and without the worker', async ({ page, browser }, info) => {
  await install(page)
  await visit(page)
  const report = await cacheReport(page)
  const total = Object.values(report).reduce((n, c) => n + c.bytes, 0)
  const lines = Object.entries(report).map(([n, c]) => `${n}: ${c.entries} entries, ${(c.bytes / 1024).toFixed(0)} KB`)
  lines.push(`total: ${(total / 1024).toFixed(0)} KB`)

  // Home, first visit then a repeat visit, in fresh contexts with no request routing (routing turns the HTTP
  // cache off): what goes over the network and when the page paints, with the worker and without it.
  const home = async (p: Page) => {
    let net = 0
    const count = async (r: import('@playwright/test').Response) => {
      if (!r.fromServiceWorker() && r.url().startsWith('http://127.0.0.1:5183') && r.request().resourceType() !== 'other')
        net += (await r.request().sizes().catch(() => ({ responseBodySize: 0 }))).responseBodySize
    }
    p.on('response', count)
    await p.goto('/')
    await p.waitForLoadState('networkidle')
    const t = await p.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0
      return { loadMs: Math.round(nav.loadEventEnd), fcpMs: Math.round(fcp) }
    })
    p.off('response', count)
    return { ...t, networkKB: Math.round(net / 1024) }
  }
  for (const serviceWorkers of ['allow', 'block'] as const) {
    const ctx = await browser.newContext({ serviceWorkers, baseURL: 'http://127.0.0.1:5183' })
    const p = await ctx.newPage()
    const first = await home(p)
    if (serviceWorkers === 'allow') await p.waitForFunction(async () => (await navigator.serviceWorker.ready) && true)
    const repeat = await home(await ctx.newPage())
    lines.push(`Home, worker ${serviceWorkers}: first ${JSON.stringify(first)}, repeat ${JSON.stringify(repeat)}`)
    await ctx.close()
  }
  await info.attach('offline-sizes', { body: lines.join('\n'), contentType: 'text/plain' })
  console.log(lines.join('\n'))
  expect(total).toBeGreaterThan(0)
})

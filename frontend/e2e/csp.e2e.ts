import { expect, test, type Page } from '@playwright/test'
import { planADay, settle } from './helpers'

/**
 * The production build under the Content-Security-Policy from public/_headers, with MapTiler-style tile
 * settings (fake key). Every MapTiler request is answered here: a request the CSP blocked never reaches the
 * route, so a drawn tile proves the policy allows it. Any CSP violation fails the test.
 */

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="60" height="14"><rect width="60" height="14" fill="#56626B"/></svg>'

type Seen = { violations: string[]; tiles: string[]; osm: string[]; errors: string[] }

async function watch(page: Page): Promise<Seen> {
  const seen: Seen = { violations: [], tiles: [], osm: [], errors: [] }
  await page.exposeFunction('__cspViolation', (v: string) => seen.violations.push(v))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __cspViolation: (v: string) => void }).__cspViolation(`${e.violatedDirective} ${e.blockedURI}`),
    )
  })
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) seen.errors.push(m.text())
  })
  await page.route('https://api.maptiler.com/**', (route) => {
    const url = route.request().url()
    seen.tiles.push(url)
    return url.endsWith('.svg') ? route.fulfill({ contentType: 'image/svg+xml', body: SVG }) : route.fulfill({ contentType: 'image/png', body: PNG })
  })
  await page.route('https://tile.openstreetmap.org/**', (route) => {
    seen.osm.push(route.request().url())
    return route.abort()
  })
  return seen
}

function clean(seen: Seen) {
  expect(seen.violations, 'CSP violations').toEqual([])
  expect(seen.errors, 'console errors').toEqual([])
}

test('every page sends the CSP from _headers', async ({ page }) => {
  for (const path of ['/', '/plan', '/story', '/share']) {
    const r = await page.goto(path)
    const csp = r!.headers()['content-security-policy']
    expect(csp).toContain("script-src 'self'")
    expect(csp).toContain('img-src')
    expect(csp).toContain('https://api.maptiler.com')
    expect(csp).not.toContain('unsafe-inline')
    expect(csp).not.toContain('unsafe-eval')
  }
})

test('the plan map draws MapTiler tiles and the route under the CSP', async ({ page }) => {
  const seen = await watch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/plan')
  await planADay(page)
  await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
  await settle(page)
  const map = page.getByRole('region', { name: 'Map of your plan' })
  await expect(map.locator('img.leaflet-tile-loaded').first()).toBeVisible()
  await expect(map.locator('.leaflet-overlay-pane path').first()).toBeAttached()
  await expect(map.locator('img.js-tile-logo')).toHaveJSProperty('complete', true)
  expect(seen.tiles.some((u) => u.includes('/maps/streets-v4/'))).toBe(true)
  expect(seen.osm, 'OSM is only the fallback when no tile URL is set').toEqual([])
  clean(seen)
})

test('Discover map and a place map work under the CSP', async ({ page }) => {
  const seen = await watch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/discover?view=map')
  await settle(page)
  await expect(page.locator('img.leaflet-tile-loaded').first()).toBeVisible()
  await page.goto('/places/jubilee-park')
  await settle(page)
  await expect(page.locator('.leaflet-container').first()).toBeVisible()
  clean(seen)
})

test('Story 3D starts and loads its photos under the CSP', async ({ page }) => {
  const seen = await watch(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/story')
  await settle(page)
  const webgl = await page.evaluate(() => !!document.createElement('canvas').getContext('webgl2'))
  test.skip(!webgl, 'this browser has no WebGL, so Story shows its gallery instead')
  await expect(page.locator('canvas').first()).toBeVisible()
  await expect(page.getByText('could not start on this device')).toHaveCount(0)
  await page.waitForTimeout(1500)
  clean(seen)
})

test('a shared plan opens, saves and prints under the CSP', async ({ page }) => {
  const seen = await watch(page)
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/plan')
  await planADay(page)
  await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: 'Share' }).click()
  await expect(page.getByText(/Link copied|Copy this link/)).toBeVisible()
  const url = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''))
  const link = url || (await page.getByRole('textbox', { name: 'Share link' }).inputValue())
  expect(link).toMatch(/\/share#p=[A-Za-z0-9_-]+$/)
  await page.goto(new URL(link).pathname + new URL(link).hash)
  await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
  await page.getByRole('button', { name: 'Save plan' }).click()
  await expect(page.getByRole('link', { name: 'Saved' })).toBeVisible()
  await page.emulateMedia({ media: 'print' })
  await expect(page.getByRole('button', { name: 'Share' })).toBeHidden()
  await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
  clean(seen)
})

test('with storage blocked the planner still works and Save explains why it cannot', async ({ page }) => {
  const seen = await watch(page)
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage'])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException('blocked', 'SecurityError')
        },
      })
  })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/plan')
  await planADay(page)
  await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
  await page.getByRole('button', { name: 'Save plan' }).click()
  await expect(page.getByRole('alert')).toHaveText(/not letting JamSphere store anything/)
  await page.goto('/saved')
  await expect(page.getByRole('alert')).toHaveText(/plans cannot be saved here/)
  clean(seen)
})

test('a broken share link shows a plain message', async ({ page }) => {
  const seen = await watch(page)
  await page.goto('/share#p=not*a*plan')
  await expect(page.getByRole('alert')).toHaveText(/broken or incomplete/)
  clean(seen)
})

test('the CSP blocks injected inline script', async ({ page }) => {
  await page.goto('/')
  const ran = await page.evaluate(() => {
    const s = document.createElement('script')
    s.textContent = 'window.__injected = true'
    document.body.append(s)
    return (window as unknown as { __injected?: boolean }).__injected === true
  })
  expect(ran).toBe(false)
})

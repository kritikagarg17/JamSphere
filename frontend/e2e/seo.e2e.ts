import { expect, test } from '@playwright/test'

/**
 * The production build with JavaScript off (seo project), served the way Cloudflare Pages serves it:
 * each page's own text must be there without the app, and unknown URLs must answer 404.
 */

test('Home shows its headline and lead with JavaScript off', async ({ page }) => {
  const res = await page.goto('/')
  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Build your day in Jamshedpur.')
  await expect(page.getByText('Say how long you have and who is with you.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Plan my day' }).first()).toBeVisible()
})

test('a Story chapter shows its title, text and sources with JavaScript off', async ({ page }) => {
  const res = await page.goto('/story/chapter-1')
  expect(res?.status()).toBe(200)
  expect(res?.url()).toMatch(/\/story\/chapter-1$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Steel City That Planned Itself')
  await expect(page.getByText(/A survey party of Shapurji Saklatvala/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Sources' })).toBeVisible()
})

test('a place page shows name, area, description, hours and verification with JavaScript off', async ({ page }) => {
  const res = await page.goto('/places/jubilee-park')
  expect(res?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jubilee Park')
  await expect(page.getByText('Sakchi / Northern Town', { exact: true })).toBeVisible()
  await expect(page.getByText(/green heart of Jamshedpur/).first()).toBeVisible()
  await expect(page.getByText('Daily 05:00–21:00')).toBeVisible()
  await expect(page.getByRole('note')).toContainText('Unverified')
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://jamsphere-jamshedpur.pages.dev/places/jubilee-park')
})

test('About and Privacy show their text, FAQ, footer and JSON-LD with JavaScript off', async ({ page }) => {
  let res = await page.goto('/about')
  expect(res?.status()).toBe(200)
  await expect(page).toHaveTitle('About | JamSphere, Jamshedpur trip planner')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('About JamSphere')
  await expect(page.getByText(/^You have a day in Jamshedpur and a long list of places/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Do I need to log in?' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'open an issue on GitHub', exact: true })).toHaveAttribute('href', 'https://github.com/kritikagarg17/JamSphere/issues')
  await expect(page.getByRole('link', { name: 'Report it', exact: true })).toHaveAttribute('href', /^https:\/\/docs\.google\.com\/forms\/.*entry\.2106870180=%2Fabout$/)
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents()
  expect(ld.map((t) => JSON.parse(t)['@type'])).toEqual(['FAQPage'])

  res = await page.goto('/privacy')
  expect(res?.status()).toBe(200)
  await expect(page).toHaveTitle('Privacy | JamSphere, Jamshedpur trip planner')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privacy')
  await expect(page.getByText(/tiles from MapTiler/)).toBeVisible()
  const footer = page.getByRole('navigation', { name: 'Footer' })
  await expect(footer.getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about')
  await expect(footer.getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
})

test('a place page shows breadcrumbs matching its BreadcrumbList with JavaScript off', async ({ page }) => {
  await page.goto('/places/jubilee-park')
  const nav = page.getByRole('navigation', { name: 'Breadcrumb' })
  await expect(nav).toBeVisible()
  await expect(nav).toContainText('Home')
  await expect(nav).toContainText('Discover')
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Jubilee Park')
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t))
  expect(ld.map((b) => b['@type'])).toEqual(['TouristAttraction', 'BreadcrumbList'])
})

test('unknown URLs answer 404 with the roundabout page; personal views are noindex', async ({ page, request }) => {
  for (const url of ['/no-such-page', '/places/no-such-place', '/story/no-such-chapter']) {
    const res = await page.goto(url)
    expect(res?.status(), url).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('This road ends at a roundabout.')
  }
  for (const url of ['/saved', '/saved/abc', '/share']) {
    const res = await request.get(url)
    expect(res.status(), url).toBe(200)
    expect(res.headers()['x-robots-tag'], url).toBe('noindex, nofollow')
    expect(await res.text(), url).toContain('<meta name="robots" content="noindex, nofollow" />')
  }
  const sitemap = await request.get('/sitemap.xml')
  expect(sitemap.status()).toBe(200)
  const robots = await request.get('/robots.txt')
  expect(await robots.text()).toContain('Sitemap: https://jamsphere-jamshedpur.pages.dev/sitemap.xml')
})

test('every sitemap URL answers 200 here with no redirect', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text()
  const paths = [...xml.matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/')
  expect(paths.length).toBeGreaterThan(100)
  for (const p of paths) {
    const res = await request.get(p, { maxRedirects: 0 })
    expect(res.status(), p).toBe(200)
  }
})

test.describe('with JavaScript on', () => {
  test.use({ javaScriptEnabled: true })

  test('the app replaces the snapshot on every kind of page, with no console errors', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    for (const url of ['/', '/discover', '/story/chapter-1', '/places/jubilee-park', '/about', '/privacy', '/no-such-page']) {
      await page.goto(url)
      await expect(page.locator('.ssg')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    }
    await expect(page.getByRole('heading', { level: 1 })).toContainText('This road ends')
    expect(errors).toEqual([])
  })

  test('every page has one visible h1, no skipped heading levels and the footer links', async ({ page }) => {
    for (const url of ['/', '/discover', '/plan', '/story', '/story/chapter-1', '/places/jubilee-park', '/saved', '/about', '/privacy', '/no-such-page']) {
      await page.goto(url)
      await expect(page.locator('.ssg')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      const levels = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((els) => els.map((e) => Number(e.tagName[1])))
      expect(levels[0], url).toBe(1)
      for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `${url}: h${levels[i - 1]} then h${levels[i]}`).toBeLessThanOrEqual(1)
      await expect(page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: 'About' })).toBeVisible()
    }
  })
})

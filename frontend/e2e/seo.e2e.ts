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
    for (const url of ['/', '/discover', '/story/chapter-1', '/places/jubilee-park', '/no-such-page']) {
      await page.goto(url)
      await expect(page.locator('.ssg')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    }
    await expect(page.getByRole('heading', { level: 1 })).toContainText('This road ends')
    expect(errors).toEqual([])
  })
})

import { expect, test } from '@playwright/test'
import { planADay } from './helpers'

/**
 * The latest plan is kept in localStorage: closing the page (a tab) or the whole browser and opening
 * /plan again shows the same stops, without the visitor pressing Save plan.
 */

async function buildPlan(page: import('@playwright/test').Page) {
  await page.goto('/plan')
  const reply = page.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
  await planADay(page)
  const body = await (await reply).json()
  await expect(page.getByRole('region', { name: 'Your plan', exact: true })).toBeVisible()
  await expect(page.getByText('Your latest plan is kept on this device. Press Save plan to keep a named copy.')).toBeVisible()
  return body.itinerary.stops.filter((s: { id: string | null }) => s.id !== null).map((s: { name: string }) => s.name) as string[]
}

test('closing and reopening the page restores the latest plan', async ({ context }) => {
  const page = await context.newPage()
  await page.setViewportSize({ width: 375, height: 812 })
  const names = await buildPlan(page)
  expect(names.length).toBeGreaterThan(0)
  await page.close()

  const again = await context.newPage()
  await again.setViewportSize({ width: 375, height: 812 })
  await again.goto('/plan')
  await expect(again.getByRole('region', { name: 'Your plan', exact: true })).toBeVisible()
  for (const n of names) await expect(again.getByRole('link', { name: n, exact: true }).first()).toBeVisible()
  // Kept automatically, but not added to My plans until Save plan is pressed.
  await expect(again.getByRole('button', { name: 'Save plan' })).toBeVisible()
})

test('closing and reopening the browser restores the latest plan', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } })
  const names = await buildPlan(await first.newPage())
  const stored = await first.storageState() // what the browser keeps on disk for this site
  await first.close()

  const second = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, storageState: stored })
  const page = await second.newPage()
  await page.goto('/plan')
  await expect(page.getByRole('region', { name: 'Your plan', exact: true })).toBeVisible()
  for (const n of names) await expect(page.getByRole('link', { name: n, exact: true }).first()).toBeVisible()
  await page.goto('/saved')
  await expect(page.getByText('Nothing saved yet')).toBeVisible()
  await second.close()
})

import { expect, test } from '@playwright/test'
import { planADay } from './helpers'

test('with ai-service stopped, every place stop still gets a reason written from our data', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/plan')
  const reply = page.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
  await planADay(page)
  const body = await (await reply).json()
  const places = body.itinerary.stops.filter((s: { id: string | null }) => s.id !== null)
  expect(places.length).toBeGreaterThan(0)
  expect(places.every((s: { why: { source: string } }) => s.why.source === 'template')).toBe(true)
  await expect(page.locator('[data-slot="why-this-stop"]')).toHaveCount(places.length)
  await expect(page.getByText('Written from our place data').first()).toBeVisible()
})

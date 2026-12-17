import { expect, test } from '@playwright/test'
import { planADay } from './helpers'

test('with ai-service stopped, the planner still plans a day and says basic ranking was used', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/plan')
  const reply = page.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
  await planADay(page)
  const res = await reply
  expect(res.status()).toBe(200)
  const body = await res.json()
  expect(body.source).not.toBe('recommender')
  expect(body.itinerary.stops.length).toBeGreaterThan(0)
  await expect(page.getByText('Basic ranking used (AI service unavailable)')).toBeVisible()
})

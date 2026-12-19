import { expect, test } from '@playwright/test'
import { planADay } from './helpers'

test('a visitor plans a day through the UI against core-api and ai-service', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await page.getByRole('link', { name: /plan/i }).first().click()
  await expect(page).toHaveURL(/\/plan/)
  const reply = page.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
  await planADay(page)
  const body = await (await reply).json()
  expect((await reply).status()).toBe(200)
  expect(body.source).toBe('recommender')
  expect(body.itinerary.stops.length).toBeGreaterThan(0)
  await expect(page.getByText('Ranked with the AI recommender')).toBeVisible()
  // Every place the API returned is on the timeline, by name (the free lunch slot names no place).
  for (const s of body.itinerary.stops.filter((x: { id: string | null }) => x.id !== null)) await expect(page.getByRole('link', { name: s.name, exact: true }).first()).toBeVisible()
})

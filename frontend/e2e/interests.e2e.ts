import { expect, test, type Page } from '@playwright/test'

const FALLBACK = ['Heritage', 'Food', 'Nature', 'Family', 'Adventure', 'Temples', 'Parks', 'Lakes', 'Hills', 'Museums', 'Cafes', 'Picnic', 'Sunrise', 'Sunset']

const chips = (page: Page) => page.getByRole('group', { name: 'What you enjoy' }).getByRole('button')

/**
 * The planner's interest chips come from GET /api/interests: the real answer keeps all 14 chips in their fixed order,
 * a word with no places is dropped without reordering, and a failed call keeps the built-in chips with no banner.
 */
test('interest chips follow GET /api/interests and fall back quietly', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })

  const real = page.waitForResponse((r) => r.url().endsWith('/api/interests'))
  await page.goto('/plan')
  const body = await (await real).json()
  expect(body.interests.length).toBe(14)
  expect(body.interests.every((i: { places: number }) => i.places >= 1)).toBe(true)
  await expect(chips(page)).toHaveText(FALLBACK)

  // A word with no places is dropped; the rest keep the fallback order, though the answer is sorted by count.
  await page.route('**/api/interests', (route) =>
    route.fulfill({
      json: { count: 3, interests: [{ id: 'food', label: 'Food', places: 51 }, { id: 'lake', label: 'Lakes', places: 13 }, { id: 'heritage', label: 'Heritage', places: 37 }, { id: 'museum', label: 'Museums', places: 0 }] },
    }),
  )
  await page.reload()
  await expect(chips(page)).toHaveText(['Heritage', 'Food', 'Lakes'])

  // Unreachable: the built-in chips stay and no banner of any kind shows.
  await page.unroute('**/api/interests')
  await page.route('**/api/interests', (route) => route.abort('connectionfailed'))
  const failed = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/api/interests'))
  await page.reload()
  await failed
  await page.waitForTimeout(500)
  await expect(chips(page)).toHaveText(FALLBACK)
  await expect(page.getByText(/server is not answering|waking up/)).toHaveCount(0)
})

import { expect, test } from '@playwright/test'
import { planADay } from './helpers'

type Stop = { id: string | null; kind?: string; name: string; visit_start: string; depart: string }

/**
 * A day longer than six hours gets one lunch stop starting 12:30-14:00, shown on the timeline, in the printed
 * plan, on the map only when it is a real place, and again when the share link is opened.
 */
test('a long day shows its lunch stop on screen, in print and through a share link', async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/plan')
  const reply = page.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
  await planADay(page)
  const body = await (await reply).json()
  const it = body.itinerary
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  expect(minutes(it.end) - minutes(it.start), 'the default day is longer than six hours').toBeGreaterThan(360)
  const lunches = (it.stops as Stop[]).filter((s) => s.kind === 'lunch')
  expect(lunches).toHaveLength(1)
  const [lunch] = lunches
  expect(minutes(lunch.visit_start)).toBeGreaterThanOrEqual(minutes('12:30'))
  expect(minutes(lunch.visit_start)).toBeLessThanOrEqual(minutes('14:00'))
  expect((it.stops as Stop[]).filter((s) => s.kind !== 'lunch').length).toBeLessThanOrEqual(6)

  const plan = page.getByRole('region', { name: 'Your plan', exact: true })
  const card = lunch.id === null
    ? plan.getByRole('heading', { name: 'Lunch break' })
    : plan.getByRole('link', { name: lunch.name, exact: true })
  await expect(card).toBeVisible()
  if (lunch.id !== null) await expect(plan.getByText('Lunch stop')).toBeVisible()
  await expect(plan.getByText(`${lunch.visit_start} – ${lunch.depart}`).first()).toBeVisible()

  // Printed plan: the timeline prints with the lunch in it.
  await page.emulateMedia({ media: 'print' })
  await expect(card).toBeVisible()
  await page.emulateMedia({ media: 'screen' })

  // Share link: the server re-times it and adds lunch again.
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByRole('button', { name: /share/i }).first().click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  expect(link).toContain('/share#p=')
  const shared = await context.newPage()
  await shared.setViewportSize({ width: 375, height: 812 })
  const again = shared.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
  await shared.goto(link.replace(/^https?:\/\/[^/]+/, ''))
  const sharedBody = await (await again).json()
  expect((sharedBody.itinerary.stops as Stop[]).filter((s) => s.kind === 'lunch')).toHaveLength(1)
  await expect(shared.getByRole('region', { name: 'Your plan', exact: true })).toBeVisible()
})

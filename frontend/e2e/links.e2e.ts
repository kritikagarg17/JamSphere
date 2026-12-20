import { expect, test, type Browser, type Page } from '@playwright/test'
import { planADay, WIDTHS } from './helpers'

/**
 * Plan links opened somewhere the plan is not: a saved plan's /saved/<id> on another device (a fresh browser
 * context, so empty storage), and a share link while the server cannot be reached. Neither may end on a blank
 * page or a crash.
 */

/** Builds a plan on a first "device"; returns its page with the plan on screen. */
async function planOn(browser: Browser, baseURL: string | undefined, width: number, height: number) {
  const context = await browser.newContext({ baseURL, viewport: { width, height } })
  // The share button copies to the clipboard; keep what it copies so the test can open it.
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void ((window as unknown as { __copied: string }).__copied = text) },
    })
  })
  const page = await context.newPage()
  await page.goto('/plan')
  await planADay(page)
  await expect(page.getByRole('region', { name: 'Your plan', exact: true })).toBeVisible()
  return page
}

const errors = (page: Page) => {
  const out: string[] = []
  page.on('pageerror', (e) => out.push(e.message))
  return out
}

for (const { name: size, width, height } of WIDTHS) {
  test.describe(`plan links at ${size}px`, () => {
    test('a saved plan link on a device that does not have the plan says so and offers a new plan', async ({ browser, baseURL }) => {
      const first = await planOn(browser, baseURL, width, height)
      await first.getByRole('button', { name: 'Save plan' }).click()
      await first.getByRole('link', { name: 'Saved' }).click()
      await expect(first).toHaveURL(/\/saved\/[^/]+$/)
      const path = new URL(first.url()).pathname
      await first.context().close()

      const other = await browser.newContext({ baseURL, viewport: { width, height } })
      const page = await other.newPage()
      const crashes = errors(page)
      await page.goto(path)
      const main = page.getByRole('main')
      await expect(main.getByText('This plan is not on this device')).toBeVisible()
      await expect(main.getByText(/saved on another device/)).toBeVisible()
      const make = main.getByRole('link', { name: 'Plan my day' })
      await expect(make).toBeVisible()
      await make.click()
      await expect(page).toHaveURL(/\/plan$/)
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Plan my day')
      expect(crashes).toEqual([])
      await other.close()
    })

    test('a share link with the server unreachable says so and offers Try again', async ({ browser, baseURL }) => {
      // The deployed client retries an unreachable server for up to 90 s (a sleeping free host), under the
      // waking note, before it gives up; this test waits that out for real.
      test.setTimeout(180_000)
      const first = await planOn(browser, baseURL, width, height)
      await first.getByRole('button', { name: 'Share' }).click()
      await expect(first.getByText('Link copied.', { exact: false })).toBeVisible()
      const link = await first.evaluate(() => (window as unknown as { __copied: string }).__copied)
      expect(link).toContain('/share#p=')
      await first.context().close()

      const other = await browser.newContext({ baseURL, viewport: { width, height } })
      let blocked = true
      await other.route(/\/api\//, (r) => (blocked ? r.abort('connectionrefused') : r.fallback()))
      const page = await other.newPage()
      const crashes = errors(page)
      await page.goto(new URL(link).pathname + new URL(link).hash)
      const main = page.getByRole('main')
      // Never blank while it retries: the page heading and the waking note.
      await expect(page.getByRole('heading', { level: 1 })).toContainText('A shared plan')
      await expect(page.getByText(/waking up/i)).toBeVisible()
      await expect(main.getByRole('alert')).toContainText('cannot reach its server', { timeout: 110_000 })
      const retry = main.getByRole('button', { name: 'Try again' })
      await expect(retry).toBeVisible()
      expect(crashes).toEqual([])

      // Back online: Try again opens the plan.
      blocked = false
      await retry.click()
      await expect(main.getByRole('button', { name: 'Save plan' })).toBeVisible()
      await expect(main.getByRole('alert')).toHaveCount(0)
      await other.close()
    })
  })
}

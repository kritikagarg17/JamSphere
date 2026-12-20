import path from 'node:path'
import { expect, test } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoSeriousA11y, expectTapTargets, planADay, settle, shot, WIDTHS } from './helpers'

/** Every main screen at 375px and 1280px: screenshot to docs/screenshots, axe, no sideways scroll, tap targets. */
const SCREENS: { name: string; path: string; ready: (p: import('@playwright/test').Page) => Promise<unknown> }[] = [
  { name: 'home', path: '/', ready: (p) => p.getByRole('heading', { level: 1 }).waitFor() },
  { name: 'discover', path: '/discover', ready: (p) => p.getByRole('heading', { level: 1 }).waitFor() },
  { name: 'place', path: '/places/jubilee-park', ready: (p) => p.getByRole('heading', { level: 1, name: /Jubilee Park/ }).waitFor() },
  { name: 'story-3d', path: '/story?view=3d', ready: (p) => p.locator('canvas').first().waitFor() },
  { name: 'story-gallery', path: '/story?view=gallery', ready: (p) => p.locator('[data-frame-photo]').first().waitFor() },
  { name: 'story-list', path: '/story?view=list', ready: (p) => p.getByRole('heading', { level: 1 }).waitFor() },
  { name: 'story-chapter', path: '/story/chapter-1', ready: (p) => p.getByRole('heading', { level: 1 }).waitFor() },
]

for (const vp of WIDTHS) {
  test.describe(`${vp.name}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    for (const s of SCREENS) {
      test(s.name, async ({ page }, info) => {
        const errors: string[] = []
        page.on('pageerror', (e) => errors.push(e.message))
        page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
        await page.goto(s.path)
        await s.ready(page)
        await settle(page)
        await shot(page, s.name, vp.width)
        await expectNoHorizontalScroll(page)
        await expectTapTargets(page)
        await expectNoSeriousA11y(page, info)
        expect(errors.filter((e) => !/tile\.openstreetmap|ERR_|net::/.test(e)), 'console errors').toEqual([])
      })
    }

    test('footer', async ({ page }) => {
      await page.goto('/')
      await page.getByRole('heading', { level: 1 }).waitFor()
      await settle(page)
      const footer = page.locator('footer')
      await footer.scrollIntoViewIfNeeded()
      await expect(footer.getByRole('navigation', { name: 'Footer' })).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      // The footer alone, without the phone tab bar fixed over it.
      await footer.screenshot({
        path: path.join(import.meta.dirname, '..', '..', 'docs', 'screenshots', `footer-${vp.width}.png`),
        style: '.fixed.bottom-0 { visibility: hidden !important; }',
      })
    })

    test('plan with a generated plan', async ({ page }, info) => {
      await page.goto('/plan')
      await planADay(page)
      await expect(page.getByText('Ranked with the AI recommender')).toBeVisible()
      await settle(page)
      await shot(page, 'plan', vp.width)
      await expectNoHorizontalScroll(page)
      await expectTapTargets(page)
      await expectNoSeriousA11y(page, info)
    })

    test('ask with an answer', async ({ page }, info) => {
      const errors: string[] = []
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto('/ask')
      await page.getByRole('button', { name: 'What are the zoo timings?' }).click()
      await expect(page.getByText('checked 19 Dec 2026').first()).toBeVisible()
      await settle(page)
      await shot(page, 'ask', vp.width)
      await expectNoHorizontalScroll(page)
      await expectTapTargets(page)
      await expectNoSeriousA11y(page, info)
      expect(errors, 'console errors').toEqual([])
    })

    test('my plans and a shared plan', async ({ page }, info) => {
      await page.goto('/plan')
      await planADay(page)
      await expect(page.getByText('Ranked with the AI recommender')).toBeVisible()
      await page.getByRole('button', { name: 'Save plan' }).click()
      await expect(page.getByRole('link', { name: 'Saved' })).toBeVisible()
      await page.goto('/saved')
      await page.getByRole('heading', { level: 1, name: 'My plans' }).waitFor()
      await settle(page)
      await shot(page, 'my-plans', vp.width)
      await expectNoHorizontalScroll(page)
      await expectTapTargets(page)
      await expectNoSeriousA11y(page, info)

      await page.getByRole('link', { name: 'Open' }).first().click()
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.getByRole('button', { name: 'Share' }).click()
      const link = await page.evaluate(() => navigator.clipboard.readText())
      await page.goto(new URL(link).pathname + new URL(link).hash)
      await expect(page.getByRole('region', { name: 'Your plan' })).toBeVisible()
      await settle(page)
      await shot(page, 'shared-plan', vp.width)
      await expectNoHorizontalScroll(page)
      await expectTapTargets(page)
      await expectNoSeriousA11y(page, info)
    })
  })
}

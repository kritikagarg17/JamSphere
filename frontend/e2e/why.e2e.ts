import { expect, test } from '@playwright/test'
import { expectNoSeriousA11y, planADay, WIDTHS } from './helpers'

for (const w of WIDTHS) {
  test(`why this stop at ${w.name}px: every place stop has a labelled reason, no layout shift, in print`, async ({ page }, info) => {
    await page.setViewportSize({ width: w.width, height: w.height })
    await page.goto('/plan')
    const reply = page.waitForResponse((r) => r.url().includes('/api/itinerary') && r.request().method() === 'POST')
    await planADay(page)
    const body = await (await reply).json()
    // LLM_ENABLED is off on the test stack: template reasons, fallback code only.
    expect(body.why_fallback).toBe('disabled')
    const places = body.itinerary.stops.filter((s: { id: string | null }) => s.id !== null)
    expect(places.length).toBeGreaterThan(0)

    const plan = page.getByRole('region', { name: 'Your plan' })
    const whys = plan.locator('[data-slot="why-this-stop"]')
    await expect(whys).toHaveCount(places.length)
    for (const [i, s] of places.entries()) {
      const why = whys.nth(i)
      await expect(why).toContainText('Why this stop')
      expect((await why.textContent())!.replace(/\u2060/g, '')).toContain(s.why.text)
      await expect(why).toContainText('Written from our place data')
      // Two short sentences; an unchecked place is never called open.
      expect(s.why.text.length).toBeLessThanOrEqual(110)
      if (s.verification === 'unverified' || s.access !== 'regular') expect(s.why.text).not.toContain('open for your visit')
      if (s.verification === 'unverified' && s.access === 'regular') expect(s.why.text).toContain('confirm')
    }

    // No layout shift: the reason keeps its place and size inside its card (the page itself may scroll to the plan).
    const inCard = () =>
      whys.first().evaluate((el) => {
        const card = el.closest('article')!.getBoundingClientRect()
        const r = el.getBoundingClientRect()
        return { top: r.top - card.top, height: r.height, cardHeight: card.height, right: r.right }
      })
    const before = await inCard()
    await page.waitForTimeout(600)
    // Within 0.05px: sub-pixel rounding can move a box by a few hundred-thousandths of a pixel (seen: 184.18756 vs
    // 184.1875), which is not a shift anyone can see. Any real shift is at least a whole pixel.
    const after = await inCard()
    for (const key of Object.keys(before) as (keyof typeof before)[]) expect(after[key], key).toBeCloseTo(before[key], 1)
    expect(before.right).toBeLessThanOrEqual(w.width)

    await expectNoSeriousA11y(page, info)

    await page.emulateMedia({ media: 'print' })
    await expect(whys.first()).toBeVisible()
    await expect(whys.first()).toContainText('Written from our place data')
  })
}

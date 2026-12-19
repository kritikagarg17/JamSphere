import { expect, test, type Page } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoSeriousA11y, expectTapTargets, shot, WIDTHS } from './helpers'

const MIXED = 'रविवार सुबह बच्चों के साथ झील और park, mandir nahi, बिना टिकट'
const VAGUE = 'यार मुझे चाहिए कि तुम ये काम करके दो बट यार वो भी बात है ना कि मुझे ट्राई नहीं करना है तो तुम देख लो आई डोंट वांट टू डू दिस'

const box = (page: Page) => page.getByRole('region', { name: 'Describe your day' })

async function read(page: Page, text: string) {
  await box(page).getByRole('textbox').fill(text)
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/parse-query'))
  await box(page).getByRole('button', { name: 'Read my words' }).click()
  return (await reply).json()
}

/** The font the browser really drew an element's text with (Chromium's platform font, not the CSS stack). */
async function platformFonts(page: Page, selector: string) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  return fonts.map((f) => f.familyName)
}

for (const w of WIDTHS) {
  test(`describe your day: Hindi, Hinglish and English chips at ${w.name}px`, async ({ page }, info) => {
    await page.setViewportSize({ width: w.width, height: w.height })
    const errors: string[] = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.goto('/plan')
    await expect(box(page)).toBeVisible()

    // Empty: no request, a message.
    await box(page).getByRole('button', { name: 'Read my words' }).click()
    await expect(box(page).getByRole('alert')).toContainText('Type a few words')

    const body = await read(page, MIXED)
    expect(body.understood.interests).toEqual(['lake', 'park'])
    expect(body.understood.group).toEqual(['kids'])
    expect(body.understood.max_fee).toBe(0)
    expect(body.declined.map((d: { value: string }) => d.value)).toEqual(['temple'])

    const chips = box(page).locator('.describe-chip')
    await expect(box(page).getByRole('button', { name: 'Remove Lakes' })).toBeVisible()
    // Devanagari sources carry lang="hi" and are drawn with a Devanagari font, not boxes.
    const hindi = box(page).locator('.describe-source[lang="hi"]', { hasText: 'झील' })
    await expect(hindi).toBeVisible()
    await hindi.evaluate((el) => el.setAttribute('id', 'probe-hi'))
    expect((await platformFonts(page, '#probe-hi')).join(',')).toMatch(/Devanagari|Nirmala|Mangal|Kohinoor/)
    await expect(box(page).locator('.describe-source[lang="hi-Latn"]', { hasText: 'park' })).toHaveCount(0) // park is English
    await expect(box(page).locator('.describe-source[lang="hi-Latn"]', { hasText: 'mandir' })).toBeVisible()

    // Hindi and English chips sit at the same height: the script does not shift the layout.
    const heights = await chips.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)))
    expect(new Set(heights).size, `chip heights ${heights}`).toBe(1)
    // And no layout shift is recorded while the chips appear.
    const shifts = await page.evaluate(
      () =>
        new Promise<number>((done) => {
          let sum = 0
          new PerformanceObserver((list) => {
            for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) sum += e.value
          }).observe({ type: 'layout-shift', buffered: false })
          setTimeout(() => done(sum), 500)
        }),
    )
    expect(shifts).toBeLessThan(0.01)

    await expectNoHorizontalScroll(page)
    await expectTapTargets(page)
    await expectNoSeriousA11y(page, info)
    await shot(page, 'plan-describe', w.width)

    // Fill the form: nothing is built until the visitor asks.
    let built = false
    page.on('request', (r) => r.url().includes('/api/itinerary') && (built = true))
    await box(page).getByRole('button', { name: 'Fill the form' }).click()
    const form = w.width < 1024 ? page.getByRole('dialog', { name: 'Your day' }) : page.getByRole('complementary', { name: 'Plan details' })
    await expect(form.getByRole('button', { name: /^Lakes/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(form.getByRole('button', { name: /^Kids/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(form.getByLabel('Start', { exact: true })).toHaveValue('06:00')
    expect(built).toBe(false)
    if (w.width < 1024) await page.keyboard.press('Escape')

    // The vague sentence: nothing understood, the visitor is asked.
    const vague = await read(page, VAGUE)
    expect(vague.nothing_understood).toBe(true)
    await expect(box(page).getByText(/who is with you/)).toBeVisible()
    await expect(box(page).getByRole('button', { name: 'Fill the form' })).toHaveCount(0)
    await expect(box(page).locator('li[lang="hi"]', { hasText: /^दो$/ })).toBeVisible()

    expect(errors).toEqual([])
  })
}

test('describe your day: a server error keeps the words', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.route('**/api/parse-query', (r) => r.fulfill({ status: 400, json: { error: { code: 'invalid_body', message: 'x' } } }))
  await page.goto('/plan')
  await box(page).getByRole('textbox').fill('lakes')
  await box(page).getByRole('button', { name: 'Read my words' }).click()
  await expect(box(page).getByRole('alert')).toContainText('Something went wrong while reading that')
  await expect(box(page).getByRole('textbox')).toHaveValue('lakes')
})

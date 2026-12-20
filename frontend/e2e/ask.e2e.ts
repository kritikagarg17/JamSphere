import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 375, height: 812 } })

test('ask by keyboard: the best sentence as written, its sources and the checked date', async ({ page }) => {
  await page.goto('/ask')
  const input = page.getByLabel('Your question')
  await input.focus()
  await page.keyboard.type('How do I get to Jamshedpur from Kolkata?')
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/ask') && r.request().method() === 'POST')
  await page.keyboard.press('Enter')
  const body = await (await reply).json()
  expect(body.status).toBe('answered')
  expect(body.notes[0].id).toBe('n05')
  const live = page.locator('[aria-live="polite"]').filter({ hasText: 'checked 19 Dec 2026' })
  await expect(live).toContainText(body.notes[0].excerpt)
  await expect(live).toContainText('This can change, please confirm before you go.')
  await expect(live.getByRole('link', { name: /rome2rio\.com · Jamshedpur/ })).toHaveAttribute('href', 'https://www.rome2rio.com/s/Howrah/Jamshedpur')
})

test('a question with no note gets exactly that answer, in Hindi too', async ({ page }) => {
  await page.goto('/ask')
  for (const q of ['What are hotel prices in Jamshedpur?', 'जमशेदपुर में होटल का किराया कितना है?']) {
    await page.getByLabel('Your question').fill(q)
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(page.getByText("I don't have a note on that.")).toBeVisible()
  }
})

for (const width of [375, 1280]) {
  test(`a browsing question links to Discover and Plan my day at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/ask')
    await page.getByLabel('Your question').fill('places in bistupur')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(page.getByText("I don't have a note on that. Discover and Plan my day list places.")).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Where to find places' })
    await expect(nav.getByRole('link')).toHaveCount(2)
    await expect(page.getByRole('link', { name: /Report a wrong or missing answer/ })).toBeVisible()
    await nav.getByRole('link', { name: 'Discover' }).click()
    await expect(page).toHaveURL(/\/discover$/)
  })
}

test('Ask is in the tab bar on a phone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Ask' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask about')
})

for (const [question, sentence, checked] of [
  ['Kitne platform hain Tatanagar station par?', 'has 6 platforms', 'checked 19 Dec 2026'],
  ['Does the Mumbai Howrah Duronto stop at Tatanagar?', 'Mumbai-Howrah Duronto', 'checked 19 Dec 2026'],
  ['Is the zoo closed on Mondays?', 'closed on Mondays', 'checked 20 Dec 2026'], // n08 re-checked 20 Dec 2026
] as const) {
  test(`short answer: ${question}`, async ({ page }) => {
    await page.goto('/ask')
    await page.getByLabel('Your question').fill(question)
    // core-api allows 6 questions a minute per address and this file asks more: wait out a 429's Retry-After.
    for (let attempt = 0; attempt < 4; attempt++) {
      const reply = page.waitForResponse((r) => r.url().endsWith('/api/ask') && r.request().method() === 'POST')
      await page.getByRole('button', { name: 'Ask', exact: true }).click()
      const res = await reply
      if (res.status() !== 429) break
      await page.waitForTimeout(Number(res.headers()['retry-after']) * 1000)
    }
    const live = page.locator('[aria-live="polite"]').filter({ hasText: checked })
    await expect(live.locator('p').filter({ hasText: sentence }).first()).toBeVisible()
    const toggle = live.getByRole('button', { name: 'Show full note' }).first()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await toggle.press('Enter')
    await expect(live.getByRole('button', { name: 'Hide full note' }).first()).toHaveAttribute('aria-expanded', 'true')
  })
}

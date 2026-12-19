import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 375, height: 812 } })

test('ask by keyboard: the note as written, its sources and the checked date', async ({ page }) => {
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
  await expect(live).toContainText(body.notes[0].text)
  await expect(live).toContainText('This can change, please confirm before you go.')
  await expect(live.getByRole('link', { name: /rome2rio\.com/ })).toHaveAttribute('href', 'https://www.rome2rio.com/s/Howrah/Jamshedpur')
})

test('a question with no note gets exactly that answer, in Hindi too', async ({ page }) => {
  await page.goto('/ask')
  for (const q of ['What are hotel prices in Jamshedpur?', 'जमशेदपुर में होटल का किराया कितना है?']) {
    await page.getByLabel('Your question').fill(q)
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    await expect(page.getByText("I don't have a note on that.")).toBeVisible()
  }
})

test('Ask is in the tab bar on a phone', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Tabs' }).getByRole('link', { name: 'Ask' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ask about')
})

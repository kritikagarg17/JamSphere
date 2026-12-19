import { expect, test } from '@playwright/test'

test('with ai-service stopped, Ask still answers from the notes', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/ask')
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/ask') && r.request().method() === 'POST')
  await page.getByRole('button', { name: 'What is the emergency number in India?' }).click()
  const body = await (await reply).json()
  expect(body.status).toBe('answered')
  expect(body.ai.used).toBe(false)
  await expect(page.getByText(body.notes[0].excerpt, { exact: true }).first()).toBeVisible()
  await expect(page.getByText('From our notes, as written')).toBeVisible()
})

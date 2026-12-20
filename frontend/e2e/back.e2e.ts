import { expect, test, type Page } from '@playwright/test'
import { expectNoSeriousA11y, WIDTHS } from './helpers'

/*
 * Back, Forward and reload bring back the last Ask answer and the last Describe your day reading from this tab's
 * history entry: no new request, nothing in the address, the same page as before.
 */

const BROWSE = "I don't have a note on that. Discover and Plan my day list places."

/** Counts POSTs to an API path from now on. */
function count(page: Page, path: string) {
  const seen: string[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === path) seen.push(r.url())
  })
  return () => seen.length
}

/**
 * Asks and returns the reply. core-api allows 6 questions a minute per address and the whole suite shares one, so
 * on 429 this waits the Retry-After seconds the API sends and asks again (as report.e2e.ts does).
 */
async function ask(page: Page, question: string) {
  await page.getByLabel('Your question').fill(question)
  for (let attempt = 0; attempt < 4; attempt++) {
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/ask') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    const res = await reply
    if (res.status() !== 429) return res.json()
    const wait = Number(res.headers()['retry-after'])
    expect(Number.isInteger(wait) && wait > 0, 'a 429 from /api/ask carries Retry-After in seconds').toBe(true)
    await page.waitForTimeout(wait * 1000)
  }
  throw new Error('Ask stayed rate limited')
}

const answerLink = (page: Page, name: string) => page.getByRole('navigation', { name: 'Where to find places' }).getByRole('link', { name })
const navLink = (page: Page, href: string) => page.locator(`a[href="${href}"]:visible`).first()
const reportHref = async (page: Page) => decodeURIComponent((await page.getByRole('link', { name: /Report a wrong or missing answer/ }).getAttribute('href')) ?? '')

async function expectAskPage(page: Page, question: string) {
  await expect(page).toHaveURL(/\/ask$/)
  expect(new URL(page.url()).search).toBe('')
  expect(page.url()).not.toContain(encodeURIComponent(question).slice(0, 10))
  await expect(page.getByLabel('Your question')).toHaveValue(question)
}

for (const w of WIDTHS) {
  test.describe(`at ${w.name}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: w.width, height: w.height })
    })

    test('Ask answer survives Discover, Back, Forward and reload with no new request', async ({ page }, info) => {
      const errors: string[] = []
      // A 429 the ask helper waits out is the shared rate limit, not a page error.
      page.on('console', (m) => m.type() === 'error' && !m.text().includes('status of 429') && errors.push(m.text()))
      await page.goto('/ask')
      await ask(page, 'places in bistupur')
      await expect(page.getByText(BROWSE)).toBeVisible()
      // Let the answer finish scrolling into view, bring the link into view as a visitor would, and remember where the page is.
      await page.waitForTimeout(800)
      await answerLink(page, 'Discover').scrollIntoViewIfNeeded()
      const scrolled = await page.evaluate(() => window.scrollY)
      const asked = count(page, '/api/ask')

      await answerLink(page, 'Discover').click()
      await expect(page).toHaveURL(/\/discover$/)
      await page.goBack()
      await expectAskPage(page, 'places in bistupur')
      await expect(page.getByText(BROWSE)).toBeVisible()
      await expect(answerLink(page, 'Discover')).toBeVisible()
      await expect(answerLink(page, 'Plan my day')).toBeVisible()
      expect(await reportHref(page)).toContain('places in bistupur')
      await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - scrolled)).toBeLessThanOrEqual(2)

      await page.goForward()
      await expect(page).toHaveURL(/\/discover$/)
      await page.goBack()
      await expect(page.getByText(BROWSE)).toBeVisible()

      await page.reload()
      await expectAskPage(page, 'places in bistupur')
      await expect(page.getByText(BROWSE)).toBeVisible()

      expect(asked()).toBe(0)
      expect(JSON.stringify(await page.evaluate(() => ({ ...localStorage })))).not.toContain('bistupur')
      expect(JSON.stringify(await page.evaluate(() => ({ ...sessionStorage })))).not.toContain('bistupur')
      await expectNoSeriousA11y(page, info)
      expect(errors).toEqual([])
    })

    test('Ask answer survives Plan my day and Back', async ({ page }) => {
      await page.goto('/ask')
      await ask(page, 'places in bistupur')
      const asked = count(page, '/api/ask')
      await answerLink(page, 'Plan my day').click()
      await expect(page).toHaveURL(/\/plan$/)
      await page.goBack()
      await expectAskPage(page, 'places in bistupur')
      await expect(page.getByText(BROWSE)).toBeVisible()
      expect(asked()).toBe(0)
    })

    test('a Hinglish question keeps its Closest topics panel and open full note', async ({ page }) => {
      await page.goto('/ask')
      const body = await ask(page, 'tatanagr station kaha hai')
      const answer = page.locator('section[aria-labelledby$="-answer"]')
      let opened = ''
      if (body.status === 'no_note' && body.near?.length) {
        opened = body.near[0].label
        await answer.getByRole('button', { name: opened }).click()
      }
      const full = answer.getByRole('button', { name: 'Show full note' }).first()
      const hasFull = (await full.count()) > 0
      if (hasFull) await full.click()
      const text = (await answer.innerText()).trim()
      const asked = count(page, '/api/ask')

      await navLink(page, '/discover').click()
      await expect(page).toHaveURL(/\/discover$/)
      await page.goBack()
      await expectAskPage(page, 'tatanagr station kaha hai')
      await expect(answer).toHaveText(text, { useInnerText: true })
      if (opened) await expect(answer.getByRole('button', { name: opened })).toHaveAttribute('aria-expanded', 'true')
      if (hasFull) await expect(answer.getByRole('button', { name: 'Hide full note' }).first()).toBeVisible()
      expect(asked()).toBe(0)
    })

    test('two questions in a row: Back shows the latest', async ({ page }) => {
      await page.goto('/ask')
      const first = await ask(page, 'Is the zoo closed on Mondays?')
      await expect(page.getByText(first.answer).first()).toBeVisible()
      await ask(page, 'places in bistupur')
      await expect(page.getByText(BROWSE)).toBeVisible()
      const asked = count(page, '/api/ask')
      await answerLink(page, 'Discover').click()
      await expect(page).toHaveURL(/\/discover$/)
      await page.goBack()
      await expectAskPage(page, 'places in bistupur')
      await expect(page.getByText(BROWSE)).toBeVisible()
      await expect(page.getByText(first.answer)).toHaveCount(0)
      expect(asked()).toBe(0)
    })

    test('Describe your day words and chips survive Discover, Back, Forward and reload', async ({ page }, info) => {
      const words = 'bachchon ke saath jheel, 4 ghante'
      await page.goto('/plan')
      const box = page.getByRole('region', { name: 'Describe your day' })
      await box.getByRole('textbox').fill(words)
      const reply = page.waitForResponse((r) => r.url().endsWith('/api/parse-query'))
      await box.getByRole('button', { name: 'Read my words' }).click()
      await reply
      const chips = box.locator('.describe-chip')
      await expect(chips.first()).toBeVisible()
      const shown = await chips.allTextContents()
      // One chip off: it stays off after Back.
      await chips.first().click()
      const kept = await chips.allTextContents()
      expect(kept.length).toBe(shown.length - 1)
      const parsed = count(page, '/api/parse-query')

      await navLink(page, '/discover').click()
      await expect(page).toHaveURL(/\/discover$/)
      await page.goBack()
      await expect(page).toHaveURL(/\/plan$/)
      expect(new URL(page.url()).search).toBe('')
      await expect(box.getByRole('textbox')).toHaveValue(words)
      await expect(chips).toHaveText(kept)

      await page.goForward()
      await expect(page).toHaveURL(/\/discover$/)
      await page.goBack()
      await expect(chips).toHaveText(kept)

      await page.reload()
      await expect(box.getByRole('textbox')).toHaveValue(words)
      await expect(chips).toHaveText(kept)
      expect(parsed()).toBe(0)
      expect(JSON.stringify(await page.evaluate(() => ({ ...localStorage, ...sessionStorage })))).not.toContain('jheel')
      await expectNoSeriousA11y(page, info)
    })
  })
}

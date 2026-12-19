import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { expectNoSeriousA11y, expectTapTargets, settle, WIDTHS } from './helpers'

const require = createRequire(import.meta.url)
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSdd2Metnk9UeZ8N_b9A414mJu-OHjglD-lyG8GItx2zTAK3Xg/viewform'
const TYPE = 'entry.573767961'
const CONTEXT = 'entry.2106870180'

/** Every axe violation, of any impact, inside the report links (and their hint line). */
async function axeOnReportLinks(page: Page) {
  await page.addScriptTag({ content: AXE })
  return page.evaluate(async () => {
    const links = [...document.querySelectorAll('a[href*="docs.google.com/forms"]')]
    const nodes = links.map((a) => a.parentElement ?? a)
    // @ts-expect-error axe is injected above
    const r = await window.axe.run(nodes, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    return r.violations.map((v: { id: string }) => v.id)
  })
}

function prefill(href: string | null) {
  const url = new URL(href!)
  return { base: `${url.origin}${url.pathname}`, usp: url.searchParams.get('usp'), type: url.searchParams.get(TYPE), context: url.searchParams.get(CONTEXT) }
}

/** Ask a question and wait for the reply, recording every request the page sends meanwhile. */
async function ask(page: Page, question: string) {
  const seen: { url: string; body: string }[] = []
  page.on('request', (r) => seen.push({ url: r.url(), body: r.postData() ?? '' }))
  await page.goto('/ask')
  await page.getByLabel('Your question').fill(question)
  // core-api allows 6 questions a minute per address, and the whole suite shares one address. On 429 the test
  // waits exactly the Retry-After seconds the API sends (no fixed sleep), then asks again.
  for (let attempt = 0; attempt < 4; attempt++) {
    const reply = page.waitForResponse((r) => r.url().endsWith('/api/ask') && r.request().method() === 'POST')
    await page.getByRole('button', { name: 'Ask', exact: true }).click()
    const res = await reply
    if (res.status() !== 429) return seen
    const wait = Number(res.headers()['retry-after'])
    expect(Number.isInteger(wait) && wait > 0, 'a 429 from /api/ask carries Retry-After in seconds').toBe(true)
    test.info().annotations.push({ type: 'ask-rate-limit-wait-s', description: String(wait) })
    console.log(`[report.e2e] Ask rate limited: waiting the ${wait}s Retry-After`)
    await page.waitForTimeout(wait * 1000)
  }
  throw new Error('Ask stayed rate limited')
}

// An answer and a no-note reply at both widths; special characters once (the address itself is the same at any width).
const ASKS = [
  ['an answer', 'How do I get to Jamshedpur from Kolkata?', ['375', '1280']],
  ['no note, in Hindi', 'जमशेदपुर में होटल का किराया कितना है?', ['375', '1280']],
  ['no note, with & # and quotes', `Tom & Jerry's "best" hotel #1 in Bistupur?`, ['375']],
] as const

for (const vp of WIDTHS) {
  test.describe(`${vp.name}px`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    for (const [what, question, widths] of ASKS) {
      if (!(widths as readonly string[]).includes(vp.name)) continue
      test(`Ask, ${what}: report link pre-filled, question sent only to the Ask endpoint, axe clean`, async ({ page }, info) => {
        const seen = await ask(page, question)
        const link = page.getByRole('link', { name: /Report a wrong or missing answer/ })
        await expect(link).toBeVisible()
        await expect(link).toHaveAttribute('target', '_blank')
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
        expect(prefill(await link.getAttribute('href'))).toEqual({ base: FORM, usp: 'pp_url', type: 'Wrong answer from Ask', context: question })
        await expect(page.getByText('Opens Google Forms in a new tab. Your question is filled in, but nothing is sent until you press Submit there.')).toBeVisible()
        // Nothing went to Google from the page, and only the Ask call carried the question.
        await settle(page)
        const needles = [question, encodeURIComponent(question), JSON.stringify(question).slice(1, -1)]
        const leaks = seen.filter((r) => !(r.url.endsWith('/api/ask')) && needles.some((n) => r.url.includes(n) || r.body.includes(n)))
        expect(leaks.map((r) => r.url)).toEqual([])
        expect(seen.some((r) => r.url.includes('docs.google.com'))).toBe(false)
        expect(await axeOnReportLinks(page)).toEqual([])
        await expectTapTargets(page)
        await expectNoSeriousA11y(page, info)
      })
    }

    if (vp.name === '1280') test('Ask, long question: cut at 200 characters in the link', async ({ page }) => {
      const question = 'Which bus goes from Bistupur to Dimna Lake and when does it leave? '.repeat(3).trim().slice(0, 200)
      const long = `${question} and some more words past the cut`
      // The input itself stops at 200 characters, so the link must never hold more than that.
      await ask(page, long)
      const href = await page.getByRole('link', { name: /Report a wrong or missing answer/ }).getAttribute('href')
      expect(Array.from(prefill(href).context ?? '').length).toBeLessThanOrEqual(200)
      expect(prefill(href).context).toBe(question.replace(/\s+/g, ' ').trim())
    })

    test('place page: report link with the page path, axe clean', async ({ page }, info) => {
      await page.goto('/places/jubilee-park')
      await page.getByRole('heading', { level: 1, name: /Jubilee Park/ }).waitFor()
      const link = page.getByRole('link', { name: /Report a problem with this place/ })
      await expect(link).toBeVisible()
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(prefill(await link.getAttribute('href'))).toEqual({ base: FORM, usp: 'pp_url', type: 'Wrong or outdated place detail', context: '/places/jubilee-park' })
      await settle(page)
      expect(await axeOnReportLinks(page)).toEqual([])
      await expectNoSeriousA11y(page, info)
    })

    test('About: Report it with the page path only, GitHub kept for developers, axe clean', async ({ page }, info) => {
      await page.goto('/about')
      await page.getByRole('heading', { level: 1 }).waitFor()
      const link = page.getByRole('main').getByRole('link', { name: /^Report it/ })
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(prefill(await link.getAttribute('href'))).toEqual({ base: FORM, usp: 'pp_url', type: 'General feedback', context: '/about' })
      await expect(page.getByRole('main').getByRole('link', { name: /open an issue on GitHub/ })).toBeVisible()
      await expect(page.getByText('if you are a developer.')).toBeVisible()
      await settle(page)
      expect(await axeOnReportLinks(page)).toEqual([])
      await expectNoSeriousA11y(page, info)
    })

    test('footer on Home: Send feedback with the page path only, axe clean', async ({ page }, info) => {
      await page.goto('/?q=private')
      await page.getByRole('heading', { level: 1 }).waitFor()
      const link = page.getByRole('navigation', { name: 'Footer' }).getByRole('link', { name: /Send feedback/ })
      await expect(link).toHaveAttribute('target', '_blank')
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(prefill(await link.getAttribute('href'))).toEqual({ base: FORM, usp: 'pp_url', type: 'General feedback', context: '/' })
      await settle(page)
      expect(await axeOnReportLinks(page)).toEqual([])
      await expectTapTargets(page)
      await expectNoSeriousA11y(page, info)
    })
  })
}

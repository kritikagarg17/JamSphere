import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { expect, type Page, type TestInfo } from '@playwright/test'

const require = createRequire(import.meta.url)
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')

export const WIDTHS = [
  { name: '375', width: 375, height: 812 },
  { name: '1280', width: 1280, height: 800 },
] as const

/** docs/screenshots/<name>-<width>.png, full page. */
export async function shot(page: Page, name: string, width: number) {
  await page.evaluate(async () => {
    await document.fonts.ready
    window.scrollTo(0, 0)
  })
  await page.waitForTimeout(300)
  // Full-page captures paint fixed elements where the first screen ends; the phone tab bar is put back in the
  // flow (it sits last in the page) so it shows once, at the bottom, instead of over the content.
  await page.screenshot({
    path: path.join(import.meta.dirname, '..', '..', 'docs', 'screenshots', `${name}-${width}.png`),
    fullPage: true,
    style: '.fixed.bottom-0 { position: static !important; }',
  })
}

type AxeViolation = { id: string; impact: string | null; help: string; nodes: { target: string[]; failureSummary?: string }[] }

/** axe-core (WCAG 2.0-2.2 A and AA rules) on the current page; fails on serious or critical violations. */
export async function expectNoSeriousA11y(page: Page, info: TestInfo) {
  // From the top: the sticky pill nav would otherwise "obscure" whatever has scrolled under it (target-size).
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(200)
  await page.addScriptTag({ content: AXE })
  const violations = await page.evaluate(async () => {
    // @ts-expect-error axe is injected above
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    return r.violations as AxeViolation[]
  })
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  const summary = violations.map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')})`)
  if (summary.length) await info.attach('axe', { body: summary.join('\n'), contentType: 'text/plain' })
  expect.soft(serious.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} [${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 240)}]`).join(', ')}`), 'serious axe violations').toEqual([])
}

/** No sideways scrolling of the page itself. */
export async function expectNoHorizontalScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect.soft(over, 'page is wider than the viewport').toBeLessThanOrEqual(0)
}

/**
 * Every visible control (button, link, field, toggle) is at least 44x44 px, counting padding.
 * Links inside running text are left out (WCAG 2.5.8 inline exception), as are the map's own
 * Leaflet credit links and fields hidden from everyone.
 */
export async function expectTapTargets(page: Page) {
  const small = await page.evaluate(() => {
    const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=link]'
    const out: string[] = []
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) {
      if (el.closest('[aria-hidden="true"], [inert]') || el.closest('.leaflet-control-attribution')) continue
      const b = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      // A ::before or ::after overlay (absolute, negative insets) widens the hit area beyond the box.
      // Insets are measured from the overlay's containing block: the element if positioned, else its offsetParent
      // (a stretched link covering its card).
      let [top, right, bottom, left] = [b.top, b.right, b.bottom, b.left]
      const cb = s.position !== 'static' ? b : (el.offsetParent?.getBoundingClientRect() ?? b)
      for (const pseudo of ['::before', '::after']) {
        const p = getComputedStyle(el, pseudo)
        if (p.content === 'none' || p.position !== 'absolute') continue
        const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : 0)
        top = Math.min(top, cb.top + px(p.top)); bottom = Math.max(bottom, cb.bottom - px(p.bottom))
        left = Math.min(left, cb.left + px(p.left)); right = Math.max(right, cb.right - px(p.right))
      }
      const r = { width: right - left, height: bottom - top }
      if (r.width === 0 || r.height === 0 || s.visibility === 'hidden' || s.display === 'none') continue
      if (el.classList.contains('sr-only') || (r.width <= 1 && r.height <= 1)) continue
      // Inline link in a sentence: its parent block has other text.
      if (el.tagName === 'A' && s.display === 'inline') {
        const block = el.parentElement
        if (block && (block.textContent ?? '').trim().length > (el.textContent ?? '').trim().length) continue
      }
      if (r.width < 43.5 || r.height < 43.5) {
        const label = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().slice(0, 40)
        out.push(`${el.tagName.toLowerCase()} "${label}" ${Math.round(r.width)}x${Math.round(r.height)}`)
      }
    }
    return out
  })
  expect.soft(small, 'tap targets under 44px').toEqual([])
}

/** Waits for network quiet, then gives the entrance motion time to finish. */
export async function settle(page: Page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(1200)
}

/** Fills the Plan My Day form with a realistic family request and submits it. */
export async function planADay(page: Page) {
  // Phones: the form lives in a bottom sheet behind Edit plan.
  // The Plan page is a lazy chunk: wait until it is on screen before choosing, or isVisible() answers too early.
  const edit = page.getByRole('button', { name: 'Edit plan' })
  const form = page.getByRole('form', { name: 'Plan your day' })
  await expect(edit.or(form).first()).toBeVisible()
  if (await edit.isVisible()) await edit.click()
  await form.getByRole('button', { name: 'Kids' }).click()
  await form.getByRole('button', { name: 'Nature' }).click()
  await form.getByRole('button', { name: 'Heritage' }).click()
  await form.getByRole('button', { name: 'Build my day' }).click()
}

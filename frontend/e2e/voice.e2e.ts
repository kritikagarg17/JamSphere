import { expect, test, type Page } from '@playwright/test'
import { expectNoHorizontalScroll, expectNoSeriousA11y, expectTapTargets, shot, WIDTHS } from './helpers'

/**
 * Voice input with a fake SpeechRecognition put in before the app loads: no microphone is ever used.
 * Each start() plays the next turn from window.__speechTurns: { say } | { error } | { hang }.
 */
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    type Turn = { say?: string; error?: string; hang?: boolean }
    const w = window as unknown as { __speechTurns: Turn[]; __speechLangs: string[]; SpeechRecognition: unknown }
    w.__speechTurns = []
    w.__speechLangs = []
    w.SpeechRecognition = class {
      lang = ''
      continuous = false
      interimResults = false
      maxAlternatives = 1
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: unknown) => void) | null = null
      onend: (() => void) | null = null
      ended = false
      start() {
        w.__speechLangs.push(this.lang)
        const turn = w.__speechTurns.shift() ?? { hang: true }
        setTimeout(() => {
          if (this.ended || turn.hang) return
          if (turn.say !== undefined) this.onresult?.({ results: [Object.assign([{ transcript: turn.say }], { isFinal: true })] })
          else if (turn.error) this.onerror?.({ error: turn.error })
          this.stop()
        }, 300)
      }
      stop() {
        if (this.ended) return
        this.ended = true
        this.onend?.()
      }
      abort() {
        this.onerror?.({ error: 'aborted' })
        this.stop()
      }
    }
  })
}
const queue = (page: Page, ...turns: object[]) => page.evaluate((t) => (window as unknown as { __speechTurns: object[] }).__speechTurns.push(...t), turns)
const langs = (page: Page) => page.evaluate(() => (window as unknown as { __speechLangs: string[] }).__speechLangs)
const box = (page: Page) => page.getByRole('region', { name: 'Describe your day' })

for (const w of WIDTHS) {
  test(`voice: Hindi transcript becomes chips, retry in the other language, at ${w.name}px`, async ({ page }, info) => {
    await page.setViewportSize({ width: w.width, height: w.height })
    const errors: string[] = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    let built = false
    page.on('request', (r) => r.url().includes('/api/itinerary') && (built = true))
    await fakeSpeech(page)
    await page.goto('/plan')
    const speak = box(page).getByRole('button', { name: 'Speak instead' })
    await expect(speak).toBeVisible()
    const langGroup = box(page).getByRole('group', { name: 'Speech language' })
    await expect(langGroup.getByRole('button', { name: 'EN' })).toHaveAttribute('aria-pressed', 'true')

    // Nothing heard in English: one tap retries in Hindi, whose Devanagari Hinglish is read by the real parser.
    await queue(page, { error: 'no-speech' }, { say: 'संडे मॉर्निंग किड्स के साथ लेक और पार्क टेंपल नहीं' })
    await speak.focus()
    await page.keyboard.press('Enter')
    await expect(box(page).getByRole('button', { name: 'Stop listening' })).toBeFocused()
    await expect(box(page).getByRole('status').first()).toContainText('Listening in English')
    const retry = box(page).getByRole('button', { name: 'Didn’t catch that? Try हिन्दी' })
    await expect(retry).toBeVisible()
    await expectTapTargets(page)
    await shot(page, 'plan-voice-retry', w.width)

    const reply = page.waitForResponse((r) => r.url().endsWith('/api/parse-query'))
    await retry.click()
    const body = await (await reply).json()
    expect(body.understood.interests).toEqual(['lake', 'park'])
    expect(body.understood.group).toEqual(['kids'])
    expect(body.declined.map((d: { value: string }) => d.value)).toEqual(['temple'])
    expect(await langs(page)).toEqual(['en-IN', 'hi-IN'])
    await expect(langGroup.getByRole('button', { name: 'हिन्दी' })).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => localStorage.getItem('jamsphere.voiceLang'))).toBe('hi-IN')

    await expect(box(page).getByRole('textbox')).toHaveValue('संडे मॉर्निंग किड्स के साथ लेक और पार्क टेंपल नहीं')
    await expect(box(page).getByRole('button', { name: 'Remove Lakes' })).toBeVisible()
    await expect(box(page).getByRole('button', { name: 'Fill the form' })).toBeVisible()
    expect(built).toBe(false)

    await expectNoHorizontalScroll(page)
    await expectTapTargets(page)
    await expectNoSeriousA11y(page, info)
    await shot(page, 'plan-voice', w.width)

    // The choice survives a reload.
    await page.reload()
    await expect(box(page).getByRole('group', { name: 'Speech language' }).getByRole('button', { name: 'हिन्दी' })).toHaveAttribute('aria-pressed', 'true')
    expect(errors).toEqual([])
  })
}

test('voice: permission denied says so and keeps typing available', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await fakeSpeech(page)
  await page.goto('/plan')
  await queue(page, { error: 'not-allowed' })
  await box(page).getByRole('button', { name: 'Speak instead' }).click()
  await expect(box(page).getByRole('alert')).toContainText('The microphone is blocked for this site')
  await expect(box(page).getByRole('textbox')).toBeEditable()
})

test('voice: no microphone button without speech recognition', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>
    delete w.SpeechRecognition
    delete w.webkitSpeechRecognition
  })
  await page.goto('/plan')
  await expect(box(page).getByRole('button', { name: 'Read my words' })).toBeVisible()
  await expect(box(page).getByRole('button', { name: 'Speak instead' })).toHaveCount(0)
})

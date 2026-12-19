/// <reference types="node" />
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiClient, type ParseChip, type ParseResult } from './lib/api'
import { applyChips, resolveTimes } from './lib/describe'
import { defaultForm } from './lib/planForm'
import { Plan } from './pages/Plan'
import { renderWithRouter } from './test/render'
import { media } from './test/setup'

/* Fixture answers in the shape POST /api/parse-query returns. */
const chip = (over: Partial<ParseChip> & Pick<ParseChip, 'field' | 'value' | 'label'>): ParseChip => ({ source: String(over.value), lang: 'en', use: 'form', ...over })
const MORNING = chip({ field: 'time', value: { window: 'morning', start: '06:00', end: '12:00' }, label: 'Morning 06:00–12:00', source: 'सुबह', lang: 'hi' })
const UNDERSTOOD: ParseResult = {
  chips: [
    chip({ field: 'interest', value: 'lake', label: 'Lakes', source: 'झील', lang: 'hi' }),
    chip({ field: 'interest', value: 'park', label: 'Parks', source: 'पार्क', lang: 'hi' }),
    chip({ field: 'group', value: 'kids', label: 'With kids', source: 'bachche', lang: 'hi-Latn' }),
    chip({ field: 'date', value: '2026-12-20', label: 'Sunday 20 Dec', source: 'रविवार', lang: 'hi' }),
    MORNING,
    chip({ field: 'fee', value: 0, label: 'Free entry only', source: 'बिना टिकट', lang: 'hi', use: 'noted' }),
  ],
  declined: [{ field: 'interest', value: 'temple', label: 'Temples', source: 'मंदिर', lang: 'hi' }],
  ignored: [{ word: 'यार', lang: 'hi' }],
  truncated: false,
  nothing_understood: false,
  prompt: null,
}
const NOTHING: ParseResult = {
  chips: [], declined: [], ignored: [{ word: 'यार', lang: 'hi' }, { word: 'दो', lang: 'hi' }], truncated: false, nothing_understood: true,
  prompt: "I couldn't find a plan in that. Tell me what you'd like to see (lakes, temples, food), who is with you (kids, friends, solo) or how many hours you have.",
}
const ZONES = [{ name: 'Tatanagar Station', areas: ['Parsudih / Tatanagar'], centre: { lat: 22.77, lng: 86.2 } }]
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const NOW = new Date('2026-12-19T02:30:00Z')

function setup(parse: (text: string) => Response | Promise<Response>) {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), 'http://test').pathname
    if (path === '/api/zones') return json({ count: 1, zones: ZONES })
    if (path === '/api/parse-query') return parse(JSON.parse(String(init?.body)).text)
    return json({ error: { code: 'not_found', message: 'nope' } }, 404)
  })
  const client = createApiClient({ fetch: fetch as typeof globalThis.fetch })
  const user = userEvent.setup()
  renderWithRouter(<Plan client={client} now={NOW} />, { path: '/plan', at: '/plan' })
  const box = () => screen.getByRole('region', { name: 'Describe your day' })
  return { fetch, user, box, calls: (p: string) => fetch.mock.calls.filter(([u]) => String(u).includes(p)) }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  media.wide = true
})

describe('Describe your day', () => {
  it('reads a sentence into removable chips and fills the form only when asked', async () => {
    const { user, box, calls } = setup(() => json(UNDERSTOOD))
    await user.type(within(box()).getByRole('textbox'), 'रविवार सुबह बच्चों के साथ झील और पार्क, मंदिर नहीं, बिना टिकट')
    await user.click(within(box()).getByRole('button', { name: 'Read my words' }))

    const understood = await within(box()).findByRole('heading', { name: 'I understood' })
    expect(understood).toBeInTheDocument()
    // Hindi words carry lang="hi", Hinglish lang="hi-Latn".
    expect(within(box()).getByText('झील')).toHaveAttribute('lang', 'hi')
    expect(within(box()).getByText('bachche')).toHaveAttribute('lang', 'hi-Latn')
    expect(within(box()).getByText('यार').closest('li')).toHaveAttribute('lang', 'hi')
    expect(within(box()).getByText('Temples')).toHaveClass('line-through')
    expect(within(box()).getByText('Free entry only')).toBeInTheDocument()
    expect(within(box()).getByText("Noted, but the planner can't use it yet")).toBeInTheDocument()

    // Remove a chip, then fill the form: nothing is built.
    await user.click(within(box()).getByRole('button', { name: /^Remove ?Parks/ }))
    expect(within(box()).queryByRole('button', { name: /^Remove ?Parks/ })).toBeNull()
    await user.click(within(box()).getByRole('button', { name: 'Fill the form' }))
    expect(calls('/api/itinerary')).toHaveLength(0)

    const form = screen.getByRole('complementary', { name: 'Plan details' })
    expect(within(form).getByLabelText(/date/i)).toHaveValue('2026-12-20')
    expect(within(form).getByRole('button', { name: /Lakes/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(form).getByRole('button', { name: /Parks/ })).toHaveAttribute('aria-pressed', 'false')
    expect(within(form).getByRole('button', { name: /^Kids/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Form filled from your words: Lakes, With kids, Sunday 20 Dec, Morning/)).toBeInTheDocument()
  })

  it('empty input asks for words without calling the server', async () => {
    const { user, box, calls } = setup(() => json(UNDERSTOOD))
    await user.click(within(box()).getByRole('button', { name: 'Read my words' }))
    expect(within(box()).getByRole('alert')).toHaveTextContent('Type a few words about your day first')
    expect(within(box()).getByRole('textbox')).toHaveAttribute('aria-invalid', 'true')
    expect(calls('/api/parse-query')).toHaveLength(0)
  })

  it('nothing understood: asks what the visitor wants and lists skipped words, with no fill button', async () => {
    const { user, box } = setup(() => json(NOTHING))
    await user.type(within(box()).getByRole('textbox'), 'यार दो')
    await user.keyboard('{Enter}')
    expect(await within(box()).findByText(/who is with you/)).toBeInTheDocument()
    expect(within(box()).getByText('दो')).toHaveAttribute('lang', 'hi')
    expect(within(box()).queryByRole('button', { name: 'Fill the form' })).toBeNull()
  })

  it('shows a loading state, then a kind error that keeps the words', async () => {
    let release: (r: Response) => void = () => {}
    const { user, box } = setup(() => new Promise<Response>((r) => (release = r)))
    await user.type(within(box()).getByRole('textbox'), 'lakes')
    await user.click(within(box()).getByRole('button', { name: 'Read my words' }))
    expect(within(box()).getByRole('button', { name: 'Reading…' })).toBeDisabled()
    expect(within(box()).getByRole('status')).toHaveTextContent('Reading your words')
    release(json({ error: { code: 'rate_limited', message: 'Too many requests.' } }, 429))
    expect(await within(box()).findByRole('alert')).toHaveTextContent('a lot of sentences in a minute')
    expect(within(box()).getByRole('textbox')).toHaveValue('lakes')
  })

  it('caps the box at 300 characters', async () => {
    const { box } = setup(() => json(NOTHING))
    expect(within(box()).getByRole('textbox')).toHaveAttribute('maxLength', '300')
  })

  it('on phones, filling the form opens it so the visitor can check before building', async () => {
    media.wide = false
    const { user, box } = setup(() => json(UNDERSTOOD))
    await screen.findByText(/from Tatanagar Station/)
    await user.type(within(box()).getByRole('textbox'), 'lakes')
    await user.click(within(box()).getByRole('button', { name: 'Read my words' }))
    await user.click(await within(box()).findByRole('button', { name: 'Fill the form' }))
    expect(await screen.findByRole('dialog', { name: 'Your day' })).toBeInTheDocument()
  })
})

describe('applyChips and resolveTimes', () => {
  const form = { ...defaultForm(NOW, 'Tatanagar Station'), interests: ['temple', 'food'], group: ['friends' as const] }

  it('replaces interests and groups only when a chip names them, and removes declined ones', () => {
    const next = applyChips(form, [chip({ field: 'interest', value: 'lake', label: 'Lakes' })], [{ field: 'group', value: 'friends', label: 'With friends', source: 'no friends', lang: 'en' }])
    expect(next.interests).toEqual(['lake'])
    expect(next.group).toEqual([])
    const kept = applyChips(form, [], [{ field: 'interest', value: 'temple', label: 'Temples', source: 'मंदिर', lang: 'hi' }])
    expect(kept.interests).toEqual(['food'])
  })

  it('noted chips never change the form', () => {
    expect(applyChips(form, [chip({ field: 'fee', value: 0, label: 'Free', use: 'noted' })])).toEqual(form)
  })

  it('times follow the same rule as core-api resolve_times', () => {
    const hours = chip({ field: 'hours', value: 3, label: '3 hours' })
    expect(resolveTimes([MORNING])).toEqual(['06:00', '12:00'])
    expect(resolveTimes([MORNING, hours])).toEqual(['06:00', '09:00'])
    expect(resolveTimes([hours])).toEqual([null, null])
    expect(resolveTimes([hours], '10:00')).toEqual([null, '13:00'])
    expect(resolveTimes([chip({ field: 'end_time', value: '18:00', label: 'End' }), hours])).toEqual(['15:00', '18:00'])
    expect(resolveTimes([chip({ field: 'start_time', value: '22:00', label: 'Start' }), chip({ field: 'hours', value: 4, label: '4' })])).toEqual(['22:00', '24:00'])
    // Hours alone move the end from the form's start.
    expect(applyChips({ ...form, start_time: '09:00' }, [hours]).end_time).toBe('12:00')
  })
})

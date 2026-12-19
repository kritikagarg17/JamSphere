import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, MemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ASK_REPORT_HINT } from './components/ReportLink'
import { FEEDBACK_LABEL, Shell } from './components/Shell'
import { clipContext, REPORT_CONTEXT_MAX, REPORT_FORM_ENTRIES, REPORT_FORM_URL, REPORT_TYPES, reportUrl } from './config/reportForm'
import { ABOUT, ISSUES_URL, PRIVACY, REPORT_IT, REPORT_RETENTION, inlineText } from './content/site'
import { About } from './pages/About'
import type { AskResponse } from './lib/api'
import { Ask, ASK_REPORT_LABEL, NEAR_HEADING } from './pages/Ask'
import { PLACE_REPORT_LABEL, PlaceDetail } from './pages/PlaceDetail'
import { makePlace } from './test/fixtures'
import { renderWithRouter } from './test/render'

/** The two pre-filled values, decoded the way Google Forms reads them. */
function fields(href: string) {
  const url = new URL(href)
  return { base: `${url.origin}${url.pathname}`, params: url.searchParams }
}

afterEach(() => vi.restoreAllMocks())

describe('reportUrl', () => {
  it('points at the form, asks for a pre-filled view and selects the type', () => {
    const { base, params } = fields(reportUrl('General feedback', '/about'))
    expect(base).toBe(REPORT_FORM_URL)
    expect(params.get('usp')).toBe('pp_url')
    expect(params.get(REPORT_FORM_ENTRIES.type)).toBe('General feedback')
    expect(params.get(REPORT_FORM_ENTRIES.context)).toBe('/about')
  })

  it('every type is one of the form’s five options, written exactly', () => {
    expect(REPORT_TYPES).toEqual([
      'Wrong answer from Ask',
      'Wrong or outdated place detail',
      'Missing place or note',
      'Something is broken',
      'General feedback',
    ])
  })

  it('encodes English with %20 for spaces', () => {
    const href = reportUrl('Wrong answer from Ask', 'When is the best time to visit?')
    expect(href).toContain(`${REPORT_FORM_ENTRIES.context}=When%20is%20the%20best%20time%20to%20visit%3F`)
    expect(href).toContain(`${REPORT_FORM_ENTRIES.type}=Wrong%20answer%20from%20Ask`)
    expect(href).not.toContain('+')
  })

  it('round-trips Devanagari', () => {
    const q = 'दलमा जाने का सबसे अच्छा मौसम कौन सा है?'
    const href = reportUrl('Wrong answer from Ask', q)
    expect(href).not.toMatch(/[^\x21-\x7e]/) // pure ASCII address
    expect(fields(href).params.get(REPORT_FORM_ENTRIES.context)).toBe(q)
  })

  it('keeps &, #, quotes, = and + inside the field', () => {
    const q = `Tom & Jerry's "best" #1 a=b+c? 50% off`
    const href = reportUrl('Wrong answer from Ask', q)
    const { params } = fields(href)
    expect(params.get(REPORT_FORM_ENTRIES.context)).toBe(q)
    expect([...params.keys()]).toEqual(['usp', REPORT_FORM_ENTRIES.type, REPORT_FORM_ENTRIES.context])
    expect(new URL(href).hash).toBe('')
    expect(href).not.toMatch(/["#&]1|"best"/)
  })

  it(`cuts long text at ${REPORT_CONTEXT_MAX} characters without splitting a letter`, () => {
    const long = 'a'.repeat(250)
    expect(fields(reportUrl('Wrong answer from Ask', long)).params.get(REPORT_FORM_ENTRIES.context)).toBe('a'.repeat(200))
    const hindi = 'जमशेदपुर '.repeat(40)
    const got = clipContext(hindi)
    expect(Array.from(got)).toHaveLength(200)
    expect(hindi.startsWith(got)).toBe(true)
    const emoji = '😀'.repeat(250)
    expect(clipContext(emoji)).toBe('😀'.repeat(200))
    expect(() => reportUrl('Wrong answer from Ask', `${'x'.repeat(10)}\uD800`)).not.toThrow()
  })

  it('leaves the field out when there is nothing to fill in', () => {
    expect(fields(reportUrl('General feedback', '   ')).params.has(REPORT_FORM_ENTRIES.context)).toBe(false)
  })
})

const answered: AskResponse = {
  status: 'answered',
  answer: 'Tatanagar Junction is the main railway station.',
  notes: [
    {
      id: 'n03', topic: 'transport', text: 'Tatanagar Junction is the main railway station.', excerpt: 'Tatanagar Junction is the main railway station.',
      sources: ['https://example.org/rail'], source_links: [{ url: 'https://example.org/rail', label: 'example.org' }],
      date_checked: '2026-12-19', checked: 'checked 19 Dec 2026', can_change: false, caution: null, score: 1,
    },
  ],
  ai: { used: false, fallback: 'disabled' },
}
const noNote: AskResponse = { status: 'no_note', answer: "I don't have a note on that.", notes: [], ai: { used: false, fallback: null } }
const near: AskResponse = {
  ...noNote,
  near: [{ ...answered.notes[0], id: 'n03', label: 'Railway station' }],
}

function askWith(response: AskResponse) {
  const client = { ask: vi.fn(async () => response) }
  render(
    <MemoryRouter>
      <Ask client={client} />
    </MemoryRouter>,
  )
  return client
}

function expectAskReport(question: string) {
  const link = screen.getByRole('link', { name: new RegExp(ASK_REPORT_LABEL) })
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  const { params } = fields(link.getAttribute('href')!)
  expect(params.get(REPORT_FORM_ENTRIES.type)).toBe('Wrong answer from Ask')
  expect(params.get(REPORT_FORM_ENTRIES.context)).toBe(question)
  expect(screen.getByText(ASK_REPORT_HINT)).toBeInTheDocument()
}

describe('Ask report link', () => {
  it('is not shown before a question is asked', () => {
    askWith(answered)
    expect(screen.queryByRole('link', { name: new RegExp(ASK_REPORT_LABEL) })).toBeNull()
  })

  it('follows an answer, with the question filled in', async () => {
    askWith(answered)
    await userEvent.type(screen.getByLabelText('Your question'), 'which station?{Enter}')
    await screen.findByText('From our notes, as written')
    expectAskReport('which station?')
  })

  it('follows “I don’t have a note on that”', async () => {
    askWith(noNote)
    await userEvent.type(screen.getByLabelText('Your question'), 'What fish is sold at Chandil?{Enter}')
    await screen.findByText(noNote.answer)
    expectAskReport('What fish is sold at Chandil?')
  })

  it('follows the Closest topics reply', async () => {
    askWith(near)
    await userEvent.type(screen.getByLabelText('Your question'), 'tatanagr station kaha hai{Enter}')
    await screen.findByText(NEAR_HEADING)
    expectAskReport('tatanagr station kaha hai')
  })

  it('the question goes nowhere but the Ask call and the link: no fetch, no log, no storage', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m))
    const q = 'सबसे अच्छा मौसम & "secret" #42'
    const client = askWith(noNote)
    await userEvent.type(screen.getByLabelText('Your question'), `${q}{Enter}`)
    await screen.findByText(noNote.answer)
    expect(client.ask).toHaveBeenCalledTimes(1)
    expect(fetchSpy).not.toHaveBeenCalled()
    for (const spy of logs) for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain('secret')
    for (const store of [localStorage, sessionStorage])
      for (let i = 0; i < store.length; i++) expect(store.getItem(store.key(i)!) ?? '').not.toContain('secret')
    expect(document.cookie).not.toContain('secret')
  })
})

describe('place report link', () => {
  it('fills in the page path and selects Wrong or outdated place detail', async () => {
    const place = makePlace({ id: 'fixture-park', name: 'Fixture Park' })
    renderWithRouter(<PlaceDetail client={{ place: async () => place }} />, { path: '/places/:id', at: '/places/fixture-park' })
    const link = await screen.findByRole('link', { name: new RegExp(PLACE_REPORT_LABEL) })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    const { params } = fields(link.getAttribute('href')!)
    expect(params.get(REPORT_FORM_ENTRIES.type)).toBe('Wrong or outdated place detail')
    expect(params.get(REPORT_FORM_ENTRIES.context)).toBe('/places/fixture-park')
  })
})

describe('footer feedback link', () => {
  it('carries only the page path, never a query string', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ status: 'ok' })))
    const router = createMemoryRouter(
      [{ path: '/', Component: Shell, children: [{ path: 'ask', element: <p>Ask page</p> }] }],
      { initialEntries: ['/ask?q=private%20words#x'] },
    )
    render(<RouterProvider router={router} />)
    const footer = screen.getByRole('navigation', { name: 'Footer' })
    const link = within(footer).getByRole('link', { name: new RegExp(FEEDBACK_LABEL) })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    const { params } = fields(link.getAttribute('href')!)
    expect(params.get(REPORT_FORM_ENTRIES.type)).toBe('General feedback')
    expect(params.get(REPORT_FORM_ENTRIES.context)).toBe('/ask')
    expect(link.getAttribute('href')).not.toContain('private')
  })
})

describe('About closing line', () => {
  it('is a report link with the page path only, then GitHub for developers', () => {
    renderWithRouter(<About />, { path: '/about', at: '/about?q=private' })
    const link = screen.getByRole('link', { name: new RegExp(`^${REPORT_IT}`) })
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    const { params } = fields(link.getAttribute('href')!)
    expect(params.get(REPORT_FORM_ENTRIES.type)).toBe('General feedback')
    expect(params.get(REPORT_FORM_ENTRIES.context)).toBe('/about')
    const line = link.closest('p')!
    expect(line.textContent).toMatch(/^Found a mistake\? Report it.*, or open an issue on GitHub.* if you are a developer\.$/)
    expect(within(line).getByRole('link', { name: /open an issue on GitHub/ })).toHaveAttribute('href', ISSUES_URL)
  })
})

describe('report wording', () => {
  const faq = ABOUT.faq!.items.find((f) => f.question === 'How do I report a mistake?')!
  const privacy = PRIVACY.sections.find((s) => s.id === 'privacy-reports')!
  const privacyText = privacy.blocks.map((b) => (b.kind === 'p' ? inlineText(b.parts) : '')).join(' ')
  it.each([
    ['About FAQ', inlineText(faq.answer)],
    ['Privacy', privacyText],
  ])('%s says Google Forms, no name or email field, only what you type, the owner reads, and how long', (_, text) => {
    expect(text).toContain('Google Forms')
    expect(text).toContain('no name or email field')
    expect(text).toContain('only what you type')
    expect(text).toMatch(/owner .*read/)
    expect(text).toContain(
      'Reports are kept in Google Forms until the owner has reviewed them, and deleted within 30 days after that.',
    )
    expect(text).toContain(REPORT_RETENTION)
  })
})

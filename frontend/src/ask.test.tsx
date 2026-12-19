import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ASK_EXAMPLES, ASK_MAX_CHARS } from './content/ask'
import { ApiError, UNREACHABLE, type AskResponse } from './lib/api'
import { Ask, ASK_BUSY, ASK_FAILED, ASK_REPORT_LABEL, NEAR_HEADING } from './pages/Ask'

const ZOO = 'Tata Steel Zoological Park is open Tuesday to Sunday, 9 AM to 5 PM, and is closed on Mondays.'
const ZOO_FULL = `${ZOO} Entry is Rs 50 for adults and Rs 30 for children aged 3 to 12.`
const ZOO_LINK = { url: 'https://tatazoo.in/plan-your-visit/', label: 'tatazoo.in · Plan your visit' }
const answered: AskResponse = {
  status: 'answered',
  answer: ZOO,
  notes: [
    {
      id: 'n08', topic: 'main_sites', text: ZOO_FULL, excerpt: ZOO, sources: [ZOO_LINK.url], source_links: [ZOO_LINK],
      date_checked: '2026-12-19',
      checked: 'checked 19 Dec 2026', can_change: true, caution: 'This can change, please confirm before you go.', score: 1,
    },
  ],
  ai: { used: false, fallback: 'disabled' },
}
const noNote: AskResponse = { status: 'no_note', answer: "I don't have a note on that.", notes: [], ai: { used: false, fallback: null } }

function setup(ask: (q: string) => Promise<AskResponse>) {
  const client = { ask: vi.fn(ask) }
  render(
    <MemoryRouter>
      <Ask client={client} />
    </MemoryRouter>,
  )
  return client
}

describe('Ask', () => {
  it('has a labelled input capped at 200 characters and example questions', () => {
    setup(async () => answered)
    const input = screen.getByLabelText('Your question')
    expect(input).toHaveAttribute('maxLength', String(ASK_MAX_CHARS))
    for (const ex of ASK_EXAMPLES) expect(screen.getByRole('button', { name: ex.question })).toBeInTheDocument()
  })

  it('shows the note as written, its source, the checked date and the caution, in a live region', async () => {
    const client = setup(async () => answered)
    await userEvent.type(screen.getByLabelText('Your question'), 'zoo timings{Enter}')
    expect(client.ask).toHaveBeenCalledWith('zoo timings', expect.any(AbortSignal))
    const answer = await screen.findByText(ZOO)
    const region = answer.closest('[aria-live]')!
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(within(region as HTMLElement).getByText('checked 19 Dec 2026')).toBeInTheDocument()
    expect(within(region as HTMLElement).getByText('This can change, please confirm before you go.')).toBeInTheDocument()
    const link = within(region as HTMLElement).getByRole('link', { name: /tatazoo\.in · Plan your visit/ })
    expect(link).toHaveAttribute('href', 'https://tatazoo.in/plan-your-visit/')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByText('From our notes, as written')).toBeInTheDocument()
  })

  it('an example chip asks at once', async () => {
    const client = setup(async () => answered)
    await userEvent.click(screen.getByRole('button', { name: ASK_EXAMPLES[2].question }))
    expect(client.ask).toHaveBeenCalledWith(ASK_EXAMPLES[2].question, expect.any(AbortSignal))
    expect(await screen.findByText(ZOO)).toBeInTheDocument()
  })

  it('says plainly when there is no note', async () => {
    setup(async () => noNote)
    await userEvent.type(screen.getByLabelText('Your question'), 'hotel prices{Enter}')
    expect(await screen.findByText("I don't have a note on that.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /source/i })).toBeNull()
  })

  it('links a browsing question to Discover and Plan my day, and keeps the Report link', async () => {
    const browse = "I don't have a note on that. Discover and Plan my day list places."
    setup(async () => ({ ...noNote, answer: browse, links: [{ label: 'Discover', to: '/discover' }, { label: 'Plan my day', to: '/plan' }] }))
    await userEvent.type(screen.getByLabelText('Your question'), 'places in bistupur{Enter}')
    expect(await screen.findByText(browse)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Where to find places' })
    expect(within(nav).getByRole('link', { name: 'Discover' })).toHaveAttribute('href', '/discover')
    expect(within(nav).getByRole('link', { name: 'Plan my day' })).toHaveAttribute('href', '/plan')
    expect(within(nav).getAllByRole('link')).toHaveLength(2)
    expect(screen.getByRole('link', { name: new RegExp(ASK_REPORT_LABEL) })).toBeInTheDocument()
  })

  it('never renders an unknown, external or look-alike link from the response', async () => {
    const links = [
      { label: 'Discover', to: 'https://evil.example/discover' }, { label: 'Plan', to: '//evil.example/plan' },
      { label: 'Admin', to: '/admin' }, { label: 'Discover', to: '/discover/../admin' }, { label: 'x', to: '/plan?x=1' },
      { label: 'x', to: 'javascript:alert(1)' }, { label: 'Click me', to: '/discover' },
    ]
    setup(async () => ({ ...noNote, links } as AskResponse))
    await userEvent.type(screen.getByLabelText('Your question'), 'places{Enter}')
    const nav = await screen.findByRole('navigation', { name: 'Where to find places' })
    const shown = within(nav).getAllByRole('link')
    expect(shown.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([['Discover', '/discover']])
    expect(screen.queryByText('Click me')).toBeNull()
    expect(document.querySelector('a[href*="evil"], a[href^="javascript"], a[href="/admin"]')).toBeNull()
  })

  it('shows no link row when every link in the response is unknown', async () => {
    setup(async () => ({ ...noNote, links: [{ label: 'Evil', to: 'https://evil.example' }] }))
    await userEvent.type(screen.getByLabelText('Your question'), 'places{Enter}')
    expect(await screen.findByText("I don't have a note on that.")).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Where to find places' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Evil' })).toBeNull()
  })

  it('shows the best sentence first and the whole note behind an accessible toggle', async () => {
    setup(async () => answered)
    await userEvent.type(screen.getByLabelText('Your question'), 'zoo{Enter}')
    expect(await screen.findByText(ZOO)).toBeVisible()
    const toggle = screen.getByRole('button', { name: 'Show full note' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const full = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(full).toHaveTextContent(ZOO_FULL)
    expect(full).not.toBeVisible()
    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Hide full note' })).toHaveAttribute('aria-expanded', 'true')
    expect(full).toBeVisible()
    expect(screen.getByText('checked 19 Dec 2026')).toBeVisible()
    expect(screen.getByText('This can change, please confirm before you go.')).toBeVisible()
  })

  it('never shows the same source label twice', async () => {
    const note = { ...answered.notes[0], source_links: undefined as never, sources: ['https://a.org/x', 'https://a.org/x', 'https://b.org/y'] }
    setup(async () => ({ ...answered, notes: [note] }))
    await userEvent.type(screen.getByLabelText('Your question'), 'zoo{Enter}')
    await screen.findByText(ZOO)
    const names = screen.getAllByRole('link').map((a) => a.textContent)
    expect(names.filter((n) => n?.startsWith('Source'))).toEqual(['Source 1 (source, opens in a new tab)', 'Source 2 (source, opens in a new tab)'])
  })

  it('AI wording is labelled and the note as written stays one tap away', async () => {
    setup(async () => ({ ...answered, answer: 'The zoo is open Tuesday to Sunday.', ai: { used: true, fallback: null } }))
    await userEvent.type(screen.getByLabelText('Your question'), 'zoo{Enter}')
    expect(await screen.findByText('The zoo is open Tuesday to Sunday.')).toBeInTheDocument()
    expect(screen.getByText('AI-assisted wording of our note, checked against it')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show full note' }))
    expect(screen.getByText(ZOO_FULL)).toBeVisible()
  })

  it('a second close note is shown as "Also in our notes" with its own short answer', async () => {
    const dalma = { ...answered.notes[0], id: 'n09', text: 'Dalma has elephants. It is 13 km away.', excerpt: 'Dalma has elephants.',
      sources: ['https://x.gov.in/dalma'], source_links: [{ url: 'https://x.gov.in/dalma', label: 'x.gov.in · Dalma' }] }
    setup(async () => ({ ...answered, notes: [answered.notes[0], dalma] }))
    await userEvent.type(screen.getByLabelText('Your question'), 'animals{Enter}')
    expect(await screen.findByText('Also in our notes')).toBeInTheDocument()
    expect(screen.getByText('Dalma has elephants.')).toBeVisible()
    expect(screen.getAllByRole('button', { name: 'Show full note' })).toHaveLength(2)
  })

  it.each([
    [new ApiError(UNREACHABLE, 'down', 0), ASK_FAILED],
    [new ApiError('rate_limited', 'Too many', 429), ASK_BUSY],
    [new ApiError('question_too_long', 'Keep the question to 200 characters or fewer', 400), 'Keep the question to 200 characters or fewer'],
    [new Error('boom'), ASK_FAILED],
  ])('a failure gives a clear message (%s)', async (err, message) => {
    setup(async () => {
      throw err
    })
    await userEvent.type(screen.getByLabelText('Your question'), 'zoo{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('does not send an empty question', async () => {
    const client = setup(async () => answered)
    await userEvent.type(screen.getByLabelText('Your question'), '   {Enter}')
    expect(client.ask).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
  })

  it('a near miss offers the closest topics as buttons; a tap shows that note, never an answer to the question', async () => {
    const LAKE = 'Dimna Lake is a man-made lake about 13 km from the city, built under Tata Steel on the Kharkai river.'
    const LAKE_LINK = { url: 'https://www.incredibleindia.gov.in/dimna', label: 'incredibleindia.gov.in · dimna' }
    const lake = {
      id: 'n11', topic: 'main_sites', text: `${LAKE} It has boating.`, excerpt: LAKE, sources: [LAKE_LINK.url],
      source_links: [LAKE_LINK], date_checked: '2026-12-19', checked: 'checked 19 Dec 2026', can_change: true,
      caution: 'This can change, please confirm before you go.', score: 0, label: 'Dimna Lake',
    }
    const chandil = { ...lake, id: 'n13', label: 'Chandil Dam', excerpt: 'Chandil Dam is about 22 km north.', text: 'Chandil Dam is about 22 km north.' }
    setup(async () => ({ ...noNote, near: [lake, chandil] }))
    await userEvent.type(screen.getByLabelText('Your question'), 'Can I swim in Dimna Lake?{Enter}')
    expect(await screen.findByText("I don't have a note on that.")).toBeInTheDocument()
    const section = screen.getByRole('region', { name: NEAR_HEADING })
    const button = within(section).getByRole('button', { name: 'Dimna Lake' })
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(within(section).queryByText(LAKE)).toBeNull()
    button.focus()
    await userEvent.keyboard('{Enter}')
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(within(section).getByText(LAKE)).toBeInTheDocument()
    expect(within(section).getByText('From our note on Dimna Lake')).toBeInTheDocument()
    expect(within(section).getByRole('link', { name: /incredibleindia/ })).toBeInTheDocument()
    expect(section).not.toHaveTextContent(/swim/i)
    await userEvent.click(within(section).getByRole('button', { name: 'Chandil Dam' }))
    expect(within(section).queryByText(LAKE)).toBeNull()
    expect(within(section).getByText('Chandil Dam is about 22 km north.')).toBeInTheDocument()
  })

  it('no near topics means no buttons', async () => {
    setup(async () => ({ ...noNote, near: [] }))
    await userEvent.type(screen.getByLabelText('Your question'), 'hotel{Enter}')
    await screen.findByText("I don't have a note on that.")
    expect(screen.queryByText(NEAR_HEADING)).toBeNull()
  })
})

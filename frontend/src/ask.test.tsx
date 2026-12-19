import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ASK_EXAMPLES, ASK_MAX_CHARS } from './content/ask'
import { ApiError, UNREACHABLE, type AskResponse } from './lib/api'
import { Ask, ASK_BUSY, ASK_FAILED } from './pages/Ask'

const ZOO = 'Tata Steel Zoological Park is open Tuesday to Sunday, 9 AM to 5 PM, and is closed on Mondays.'
const answered: AskResponse = {
  status: 'answered',
  answer: ZOO,
  notes: [
    {
      id: 'n08', topic: 'main_sites', text: ZOO, sources: ['https://tatazoo.in/plan-your-visit/'], date_checked: '2026-12-19',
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
    const link = within(region as HTMLElement).getByRole('link', { name: /tatazoo\.in/ })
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

  it('AI wording is labelled and the note as written stays one tap away', async () => {
    setup(async () => ({ ...answered, answer: 'The zoo is open Tuesday to Sunday.', ai: { used: true, fallback: null } }))
    await userEvent.type(screen.getByLabelText('Your question'), 'zoo{Enter}')
    expect(await screen.findByText('The zoo is open Tuesday to Sunday.')).toBeInTheDocument()
    expect(screen.getByText('AI-assisted wording of our note, checked against it')).toBeInTheDocument()
    expect(screen.getByText('Our note as written')).toBeInTheDocument()
    expect(screen.getByText(ZOO)).toBeInTheDocument()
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
})

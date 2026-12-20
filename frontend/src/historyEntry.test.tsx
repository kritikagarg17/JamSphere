import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { DescribeDay } from './components/planner/DescribeDay'
import { HISTORY_NOTE } from './content/site'
import { ApiError, UNREACHABLE, type AskResponse, type ParseResult } from './lib/api'
import { readAsk, readDescribe, writeAsk } from './lib/historyEntry'
import { defaultForm } from './lib/planForm'
import { Ask, ASK_BUSY, ASK_FAILED, ASK_REPORT_LABEL, NEAR_HEADING } from './pages/Ask'

/* Back, Forward and reload give the page a fresh mount on the same history entry: unmount, then mount again. */

const ZOO = 'Tata Steel Zoological Park is open Tuesday to Sunday, 9 AM to 5 PM.'
const note = (id: string, text: string, excerpt = text) => ({
  id, topic: 't', text, excerpt, sources: ['https://tatazoo.in/'], source_links: [{ url: 'https://tatazoo.in/', label: 'tatazoo.in' }],
  date_checked: '2026-12-19', checked: 'checked 19 Dec 2026', can_change: false, caution: null, score: 1,
})
const answered: AskResponse = { status: 'answered', answer: ZOO, notes: [note('n08', `${ZOO} Entry is Rs 50.`, ZOO)], ai: { used: false, fallback: null } }
const BROWSE = "I don't have a note on that. Discover and Plan my day list places."
const browse: AskResponse = {
  status: 'no_note', answer: BROWSE, notes: [], ai: { used: false, fallback: null },
  links: [{ label: 'Discover', to: '/discover' }, { label: 'Plan my day', to: '/plan' }],
}
const near: AskResponse = {
  status: 'no_note', answer: "I don't have a note on that.", notes: [], ai: { used: false, fallback: null },
  near: [{ ...note('n03', 'Tatanagar Junction is the railway station. It is on the South Eastern Railway.', 'Tatanagar Junction is the railway station.'), label: 'Railway station' }],
}
const busy = () => Promise.reject(new ApiError('rate_limited', 'slow down', 429))
const down = () => Promise.reject(new ApiError(UNREACHABLE, 'down', 0))

function mountAsk(ask: (q: string) => Promise<AskResponse>) {
  const client = { ask: vi.fn(ask) }
  const view = render(
    <MemoryRouter>
      <Ask client={client} />
    </MemoryRouter>,
  )
  return { client, unmount: view.unmount }
}

async function askOnce(q: string) {
  await userEvent.clear(screen.getByLabelText('Your question'))
  await userEvent.type(screen.getByLabelText('Your question'), `${q}{Enter}`)
}

const storage = () => [localStorage.length, sessionStorage.length, document.cookie]

describe('Ask keeps its last answer in the history entry', () => {
  it('Back shows the same question, answer, links and Report link with no new request', async () => {
    const first = mountAsk(async () => browse)
    await askOnce('places in bistupur')
    expect(await screen.findByText(BROWSE)).toBeInTheDocument()
    first.unmount()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()

    const again = mountAsk(async () => browse)
    expect(screen.getByLabelText('Your question')).toHaveValue('places in bistupur')
    expect(screen.getByText(BROWSE)).toBeInTheDocument()
    const nav = screen.getByRole('navigation', { name: 'Where to find places' })
    expect(within(nav).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/discover', '/plan'])
    const report = screen.getByRole('link', { name: new RegExp(ASK_REPORT_LABEL) })
    expect(decodeURIComponent(report.getAttribute('href')!)).toContain('places in bistupur')
    expect(again.client.ask).not.toHaveBeenCalled()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
  })

  it('never calls the API on restore, so restores do not count against 6 questions a minute', async () => {
    const first = mountAsk(async () => answered)
    await askOnce('zoo timings')
    await screen.findByText(ZOO)
    first.unmount()
    for (let i = 0; i < 8; i++) {
      const { client, unmount } = mountAsk(busy)
      expect(screen.getByText(ZOO)).toBeInTheDocument()
      expect(client.ask).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('brings back an open "Show full note" and an open Closest topics button', async () => {
    const first = mountAsk(async () => answered)
    await askOnce('zoo')
    await userEvent.click(await screen.findByRole('button', { name: 'Show full note' }))
    first.unmount()
    mountAsk(async () => answered)
    expect(screen.getByRole('button', { name: 'Hide full note' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(`${ZOO} Entry is Rs 50.`)).toBeVisible()
  })

  it('brings back the Closest topics panel that was open', async () => {
    const first = mountAsk(async () => near)
    await askOnce('tatanagr station kaha hai')
    await userEvent.click(await screen.findByRole('button', { name: 'Railway station' }))
    first.unmount()
    const again = mountAsk(async () => near)
    expect(screen.getByText(NEAR_HEADING)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Railway station' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Tatanagar Junction is the railway station.')).toBeVisible()
    expect(again.client.ask).not.toHaveBeenCalled()
  })

  it('a rate-limit reply is never kept, and it drops the answer before it', async () => {
    let reply: () => Promise<AskResponse> = async () => answered
    const first = mountAsk(() => reply())
    await askOnce('zoo')
    await screen.findByText(ZOO)
    reply = busy
    await askOnce('zoo again')
    expect(await screen.findByText(ASK_BUSY)).toBeInTheDocument()
    expect(readAsk(200)).toBeNull()
    first.unmount()
    mountAsk(async () => answered)
    expect(screen.queryByText(ASK_BUSY)).toBeNull()
    expect(screen.queryByText(ZOO)).toBeNull()
    expect(screen.getByLabelText('Your question')).toHaveValue('')
  })

  it('an error is never kept', async () => {
    const first = mountAsk(down)
    await askOnce('zoo')
    expect(await screen.findByText(ASK_FAILED)).toBeInTheDocument()
    expect(readAsk(200)).toBeNull()
    first.unmount()
    mountAsk(down)
    expect(screen.queryByText(ASK_FAILED)).toBeNull()
  })

  it('a loading question is not kept', async () => {
    const first = mountAsk(() => new Promise<AskResponse>(() => {}))
    await askOnce('zoo')
    expect(screen.getByText('Looking through our notes…')).toBeInTheDocument()
    expect(readAsk(200)).toBeNull()
    first.unmount()
  })

  it('a new question replaces the stored one: Back shows the latest only', async () => {
    let reply: AskResponse = answered
    const first = mountAsk(async () => reply)
    await askOnce('zoo')
    await screen.findByText(ZOO)
    reply = browse
    await askOnce('places in bistupur')
    await screen.findByText(BROWSE)
    first.unmount()
    mountAsk(async () => reply)
    expect(screen.getByText(BROWSE)).toBeInTheDocument()
    expect(screen.queryByText(ZOO)).toBeNull()
    expect(readAsk(200)?.question).toBe('places in bistupur')
  })

  it('keeps an AI-worded answer as it was shown', async () => {
    const ai: AskResponse = { ...answered, answer: 'The zoo opens Tuesday to Sunday.', ai: { used: true, fallback: null } }
    const first = mountAsk(async () => ai)
    await askOnce('zoo kab khulta hai')
    await screen.findByText('The zoo opens Tuesday to Sunday.')
    first.unmount()
    mountAsk(async () => answered)
    expect(screen.getByText('The zoo opens Tuesday to Sunday.')).toBeInTheDocument()
    expect(screen.getByText('AI-assisted wording of our note, checked against it')).toBeInTheDocument()
  })

  it('puts nothing in the address or in browser storage', async () => {
    const before = storage()
    const url = window.location.href
    mountAsk(async () => answered)
    await askOnce('zoo')
    await screen.findByText(ZOO)
    expect(window.location.href).toBe(url)
    expect(storage()).toEqual(before)
  })

  it('ignores a history entry that does not look like ours', () => {
    window.history.replaceState({ jamsphere: { ask: { v: 1, input: 'x', question: 'x', data: { status: 'answered', answer: 'hi', notes: [], ai: {} }, full: [], near: null } } }, '')
    mountAsk(async () => answered)
    expect(screen.queryByText('hi')).toBeNull()
    window.history.replaceState({ jamsphere: { ask: 'nope' } }, '')
    expect(readAsk(200)).toBeNull()
  })

  it('keeps the router fields of the entry', () => {
    window.history.replaceState({ usr: null, key: 'k1', idx: 3 }, '')
    writeAsk({ input: 'zoo', question: 'zoo', data: answered, full: [], near: null })
    expect(window.history.state).toMatchObject({ usr: null, key: 'k1', idx: 3 })
  })

  it('says under the box that the browser keeps the last answer in this tab', () => {
    mountAsk(async () => answered)
    expect(screen.getByText(new RegExp(HISTORY_NOTE.slice(0, 40)))).toBeInTheDocument()
    expect(screen.getByText(/Not stored on our servers\./)).toBeInTheDocument()
  })
})

const LAKES: ParseResult = {
  chips: [
    { field: 'interest', value: 'lake', label: 'Lakes', source: 'jheel', lang: 'hi-Latn', use: 'form' },
    { field: 'group', value: 'kids', label: 'With kids', source: 'bachche', lang: 'hi-Latn', use: 'form' },
  ],
  declined: [], ignored: [], truncated: false, nothing_understood: false, prompt: null,
}

function mountDescribe(parse: (text: string) => Promise<ParseResult>) {
  const client = { parseQuery: vi.fn(parse) }
  const view = render(
    <MemoryRouter>
      <DescribeDay client={client} form={defaultForm()} onApply={() => {}} />
    </MemoryRouter>,
  )
  return { client, unmount: view.unmount }
}

describe('Describe your day keeps its last reading in the history entry', () => {
  const box = () => screen.getByLabelText('Describe your day in your own words')

  it('Back shows the same words and chips, with a removed chip still removed, and no new request', async () => {
    const first = mountDescribe(async () => LAKES)
    await userEvent.type(box(), 'bachche ke saath jheel{Enter}')
    await userEvent.click(await screen.findByRole('button', { name: /^Remove ?With kids/ }))
    first.unmount()
    const again = mountDescribe(async () => LAKES)
    expect(box()).toHaveValue('bachche ke saath jheel')
    expect(screen.getByRole('button', { name: /^Remove ?Lakes/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove ?With kids/ })).toBeNull()
    expect(again.client.parseQuery).not.toHaveBeenCalled()
    expect(readDescribe(500)?.removed).toHaveLength(1)
  })

  it('a failed or rate-limited reading is never kept', async () => {
    let reply: () => Promise<ParseResult> = async () => LAKES
    const first = mountDescribe(() => reply())
    await userEvent.type(box(), 'jheel{Enter}')
    await screen.findByRole('button', { name: /^Remove ?Lakes/ })
    reply = () => Promise.reject(new ApiError('rate_limited', 'slow', 429))
    await userEvent.type(box(), ' aur pahad{Enter}')
    expect(await screen.findByText(/a lot of sentences in a minute/)).toBeInTheDocument()
    expect(readDescribe(500)).toBeNull()
    reply = () => Promise.reject(new ApiError(UNREACHABLE, 'down', 0))
    await userEvent.type(box(), '{Enter}')
    expect(await screen.findByText(/cannot reach its server/)).toBeInTheDocument()
    expect(readDescribe(500)).toBeNull()
    first.unmount()
    mountDescribe(async () => LAKES)
    expect(box()).toHaveValue('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('puts nothing in the address or in browser storage', async () => {
    const before = storage()
    const url = window.location.href
    mountDescribe(async () => LAKES)
    await userEvent.type(box(), 'jheel{Enter}')
    await screen.findByRole('button', { name: /^Remove ?Lakes/ })
    expect(window.location.href).toBe(url)
    expect(storage()).toEqual(before)
  })
})

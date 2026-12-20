import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiBanner } from './components/ApiBanner'
import { ReportLink } from './components/ReportLink'
import { OfflineBanner, UpdateNotice } from './components/StatusStrips'
import { createApiClient, reachability, UNREACHABLE, waking } from './lib/api'
import { ASK_OFFLINE, DESCRIBE_OFFLINE, OFFLINE_BANNER, PLAN_OFFLINE, REPORT_OFFLINE } from './lib/online'
import { Ask } from './pages/Ask'
import { Plan } from './pages/Plan'
import { media, setOnline } from './test/setup'
import { renderWithRouter } from './test/render'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const ZONES = [{ name: 'Tatanagar Station', areas: ['Parsudih / Tatanagar'], centre: { lat: 22.77, lng: 86.2 } }]
const offline = () => act(() => setOnline(false))
const online = () => act(() => setOnline(true))

describe('offline banner and update notice', () => {
  it('shows the slim offline banner only while offline', () => {
    render(<OfflineBanner />)
    expect(screen.queryByText(OFFLINE_BANNER)).toBeNull()
    offline()
    expect(screen.getByRole('status')).toHaveTextContent('You are offline. Saved places and your last plan still work.')
    online()
    expect(screen.queryByText(OFFLINE_BANNER)).toBeNull()
  })

  it('offline, the server banner stays away: no waking note, no "not answering"', async () => {
    const client = createApiClient({ fetch: vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) })
    renderWithRouter(<ApiBanner check={() => client.health()} />)
    await act(() => client.health().catch(() => {}))
    expect(screen.getByRole('status')).toHaveTextContent('not answering')
    offline()
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('no update notice until a new version waits', () => {
    render(<UpdateNotice />)
    expect(screen.queryByText(/New version ready/)).toBeNull()
  })
})

describe('API client offline', () => {
  it('fails at once: no retries, no waking note, and the server is not marked unreachable', async () => {
    offline()
    const fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    const client = createApiClient({ fetch, wake: { slowMs: 10, budgetMs: 60_000, backoffMs: [1_000] } })
    await expect(client.places()).rejects.toMatchObject({ code: UNREACHABLE })
    expect(fetch).toHaveBeenCalledOnce()
    expect(waking.get()).toBe(false)
    expect(reachability.get()).toBe(true)
  })
})

describe('pages that need the network say so', () => {
  it('Ask: "Ask needs a connection", and nothing is sent', async () => {
    const client = { ask: vi.fn() }
    render(
      <MemoryRouter>
        <Ask client={client} />
      </MemoryRouter>,
    )
    offline()
    expect(screen.getByText(ASK_OFFLINE)).toBeInTheDocument()
    expect(screen.queryByText(/waking/)).toBeNull()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Your question'), 'Where is the zoo?')
    expect(screen.getByRole('button', { name: 'Ask' })).toBeDisabled()
    for (const b of within(screen.getByRole('list')).getAllByRole('button')) expect(b).toBeDisabled()
    expect(client.ask).not.toHaveBeenCalled()
    online()
    expect(screen.queryByText(ASK_OFFLINE)).toBeNull()
    expect(screen.getByRole('button', { name: 'Ask' })).toBeEnabled()
  })

  it('Describe your day and the plan builder: each needs a connection, and nothing is sent', async () => {
    media.wide = true
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      new URL(String(input), 'http://test').pathname === '/api/zones' ? json({ count: 1, zones: ZONES }) : json({ error: { code: 'not_found', message: 'nope' } }, 404),
    )
    const client = createApiClient({ fetch: fetch as typeof globalThis.fetch })
    renderWithRouter(<Plan client={client} now={new Date('2026-12-19T02:30:00Z')} />, { path: '/plan', at: '/plan' })
    await screen.findByRole('button', { name: /Build my day/ })
    await act(() => new Promise((r) => setTimeout(r, 0)))
    offline()
    const describeBox = screen.getByRole('region', { name: 'Describe your day' })
    expect(within(describeBox).getByText(DESCRIBE_OFFLINE)).toBeInTheDocument()
    expect(within(describeBox).getByRole('button', { name: 'Read my words' })).toBeDisabled()
    expect(screen.getByRole('button', { name: /Build my day/ })).toBeDisabled()
    expect(screen.getByText(PLAN_OFFLINE)).toBeInTheDocument()
    // A trip idea builds at once: offline it says the same and sends nothing.
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: /A family day/ }))
    expect(screen.getAllByText(PLAN_OFFLINE).length).toBeGreaterThan(1)
    const sent = fetch.mock.calls.map(([u]) => new URL(String(u), 'http://test').pathname)
    expect(sent).not.toContain('/api/itinerary')
    expect(sent).not.toContain('/api/parse-query')
  })

  it('Report links say "Reporting needs a connection" and are not links while offline', () => {
    render(
      <>
        <ReportLink type="General feedback" context="/" label="Report a problem" />
        <ReportLink type="General feedback" context="/" label="Feedback" variant="footer" className="underline px-2" />
      </>,
    )
    expect(screen.getAllByRole('link')).toHaveLength(2)
    offline()
    expect(screen.queryAllByRole('link')).toHaveLength(0)
    expect(screen.getAllByText(REPORT_OFFLINE)).toHaveLength(2)
    online()
    expect(screen.getAllByRole('link')).toHaveLength(2)
  })
})

import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiBanner, WAKING_MESSAGE } from './components/ApiBanner'
import { createApiClient, reachability, WAKE_DEFAULTS, waking, type Place } from './lib/api'
import { PlaceDetail } from './pages/PlaceDetail'
import { fakeServer, makePlace } from './test/fixtures'
import { renderApp, renderWithRouter } from './test/render'

function stubFetch(handler: (url: string) => Response | Promise<Response>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => handler(String(input)))
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

describe('routes and shell', () => {
  it.each([
    ['/', 'Build your day'],
    ['/discover', 'Discover'],
    ['/plan', 'Plan my day'],
    ['/ask', 'Ask about'],
    ['/story', 'A city planned'],
    ['/saved', 'My plans'],
    ['/no-such-page', 'This road ends'],
  ])('%s renders its page', async (path, heading) => {
    stubFetch(() => ok({ status: 'ok' }))
    renderApp(path)
    expect(await screen.findByRole('heading', { level: 1, name: new RegExp(heading) })).toBeInTheDocument()
  })

  it('has a skip link, the desktop nav, the mobile tabs and a search slot', async () => {
    stubFetch(() => ok({ status: 'ok' }))
    renderApp('/')
    const skip = await screen.findByRole('link', { name: 'Skip to content' })
    expect(skip).toHaveAttribute('href', '#main')
    expect(document.getElementById('main')).not.toBeNull()

    const main = screen.getByRole('navigation', { name: 'Main' })
    expect(within(main).getAllByRole('link').map((a) => a.textContent)).toEqual(['Home', 'Discover', 'Plan my day', 'Ask', 'Story'])
    expect(screen.getByRole('link', { name: 'My plans' })).toHaveAttribute('href', '/saved')
    expect(within(main).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')

    const tabs = screen.getByRole('navigation', { name: 'Tabs' })
    const tabLinks = within(tabs).getAllByRole('link')
    expect(tabLinks.map((a) => a.textContent)).toEqual(['Home', 'Discover', 'Plan', 'Ask', 'Story'])
    tabLinks.forEach((a) => expect(a.className).toContain('min-h-14'))
    expect(screen.getByRole('search')).toBeInTheDocument()
  })

  it('search sends the query to Discover', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer([makePlace({ id: 'dimna-lake', name: 'Dimna Lake' })]))
    const { router } = renderApp('/')
    await userEvent.type(await screen.findByRole('searchbox', { name: 'Search places' }), 'Dimna Lake{enter}')
    expect(router.state.location.pathname).toBe('/discover')
    expect(router.state.location.search).toBe('?q=Dimna%20Lake')
    expect(await screen.findByRole('searchbox', { name: 'Search places on Discover' })).toHaveValue('Dimna Lake')
    expect(await screen.findByText('1 place matching “Dimna Lake”')).toBeInTheDocument()
  })
})

const place: Place = {
  id: 'jubilee-park', name: 'Jubilee Park', category: ['nature'], tags: [], description: 'The green heart of the city.',
  lat: 22.81, lng: 86.18, area: 'Sakchi / Northern Town', opening_hours: null, access: 'regular', closed_days: [],
  avg_visit_minutes: 120, entry_fee_inr: null, best_season: ['oct', 'mar'], avoid_season: [], kid_friendly: true,
  senior_friendly: true, walking_effort: 'medium', needs_cab: false, local_favorite: true, hidden_gem: false, iconic: true,
  visitor_tip: null, last_verified: '2026-12-16', verified_source: 'Site visit', verification: 'spot-checked',
}

describe('PlaceDetail', () => {
  it('shows facts, flags unknowns and the Last verified postmark; report slot stays hidden', async () => {
    const client = { place: vi.fn().mockResolvedValue(place) }
    renderWithRouter(<PlaceDetail client={client} />, { path: '/places/:id', at: '/places/jubilee-park' })
    expect(await screen.findByRole('heading', { level: 1, name: 'Jubilee Park' })).toBeInTheDocument()
    expect(client.place).toHaveBeenCalledWith('jubilee-park', expect.any(AbortSignal))
    expect(screen.getByRole('img', { name: 'Last checked 16 Dec 2026, spot-checked' })).toBeInTheDocument()
    expect(screen.getByText('2 h')).toBeInTheDocument()
    expect(screen.getAllByText('Not known yet')).toHaveLength(3) // fee, hours and right now
    expect(screen.queryByRole('button', { name: 'Report a change' })).toBeNull()
    expect(screen.queryByText(/score/i)).toBeNull()
  })

  it('says so when the place does not exist', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'place_not_found', message: 'nope' } }), { status: 404 }))
    renderWithRouter(<PlaceDetail client={createApiClient({ fetch })} />, { path: '/places/:id', at: '/places/made-up' })
    expect(await screen.findByText('Not in our list')).toBeInTheDocument()
  })
})

describe('ApiBanner', () => {
  it('appears when core-api is unreachable and clears when it answers again', async () => {
    let up = false
    const fetch = vi.fn(async () => (up ? ok({ status: 'ok' }) : Promise.reject(new TypeError('Failed to fetch'))))
    const client = createApiClient({ fetch })
    const check = () => client.health()
    render(<ApiBanner check={check} />)
    await check().catch(() => {})
    expect(await screen.findByRole('status')).toHaveTextContent('The JamSphere server is not answering')
    up = true
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(reachability.get()).toBe(true)
  })
})

describe('ApiBanner waking state', () => {
  afterEach(() => {
    vi.useRealTimers()
    reachability.reset()
    waking.reset()
  })

  it('shows the calm waking note while the server wakes, then the normal banner with Try again', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    const client = createApiClient({ fetch, wake: WAKE_DEFAULTS })
    render(<ApiBanner check={() => client.health()} />)
    const p = client.zones().catch((e: unknown) => e)
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(screen.getByRole('status')).toHaveTextContent(WAKING_MESSAGE)
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(91_000))
    await p
    expect(screen.getByRole('status')).toHaveTextContent('The JamSphere server is not answering')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})


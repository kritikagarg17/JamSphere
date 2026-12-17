import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiBanner } from './components/ApiBanner'
import { createApiClient, reachability, type Place } from './lib/api'
import { Home } from './pages/Home'
import { PlaceDetail } from './pages/PlaceDetail'
import { media } from './test/setup'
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
    ['/story', 'A city planned'],
    ['/saved', 'Saved trips'],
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
    expect(within(main).getAllByRole('link').map((a) => a.textContent)).toEqual(['Home', 'Discover', 'Plan my day', 'Story'])
    expect(screen.getByRole('link', { name: 'Saved' })).toHaveAttribute('href', '/saved')
    expect(within(main).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')

    const tabs = screen.getByRole('navigation', { name: 'Tabs' })
    const tabLinks = within(tabs).getAllByRole('link')
    expect(tabLinks.map((a) => a.textContent)).toEqual(['Home', 'Discover', 'Plan', 'Story'])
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

describe('Home', () => {
  it('shows the headline, one primary button to /plan, the postmark and a typewriter caption', () => {
    renderWithRouter(<Home />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Build your dayin Jamshedpur.')
    expect(screen.getByRole('link', { name: 'Plan my day' })).toHaveAttribute('href', '/plan')
    expect(screen.getByRole('img', { name: /postmark/ })).toBeInTheDocument()
    expect(screen.getByText('Tatanagar Jn')).toBeInTheDocument()
    expect(screen.getByTestId('home-sketch')).toBeInTheDocument()
    expect(screen.queryByTestId('home-photo')).toBeNull()
  })

  it('uses the photo when one is given', () => {
    renderWithRouter(<Home photo={{ src: '/aerial.jpg', alt: 'Aerial view of Bistupur at golden hour' }} />)
    expect(screen.getByRole('img', { name: 'Aerial view of Bistupur at golden hour' })).toHaveAttribute('src', '/aerial.jpg')
    expect(screen.queryByTestId('home-sketch')).toBeNull()
  })

  it('with reduced motion, headline lines render finished with no transform', () => {
    media.reduce = true
    renderWithRouter(<Home />)
    const lines = screen.getByRole('heading', { level: 1 }).querySelectorAll('span span')
    expect(lines).toHaveLength(2)
    lines.forEach((l) => expect((l as HTMLElement).style.transform).toBe(''))
  })

  it('without reduced motion, each line starts below its clip mask', () => {
    renderWithRouter(<Home />)
    const lines = screen.getByRole('heading', { level: 1 }).querySelectorAll('span > span')
    expect(lines[0].parentElement!.className).toContain('overflow-hidden')
    expect((lines[0] as HTMLElement).style.transform).toContain('translateY(110%)')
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
    expect(await screen.findByRole('status')).toHaveTextContent('The JamSphere server is not answering')
    up = true
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
    expect(reachability.get()).toBe(true)
  })
})

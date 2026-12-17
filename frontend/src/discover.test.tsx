import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BestNow } from './components/BestNow'
import { FeaturedStack } from './components/FeaturedStack'
import { SearchSlot } from './components/SearchSlot'
import { createApiClient, type Place } from './lib/api'
import { istNow, openNow, openState } from './lib/hours'
import { photoSrc } from './lib/media'
import { Discover } from './pages/Discover'
import { PlaceDetail } from './pages/PlaceDetail'
import { fakeServer, makePlace, week } from './test/fixtures'
import { renderApp, renderWithRouter } from './test/render'

// 2026-12-14 is a Monday. 03:30Z is 09:00 IST Monday, but still Sunday evening in Los Angeles.
const MON_0900_IST = new Date('2026-12-14T03:30:00Z')

describe('opening hours are evaluated in IST, whatever the browser time zone', () => {
  const original = process.env.TZ
  afterEach(() => {
    process.env.TZ = original
  })

  it('uses Jamshedpur time when the browser is in Los Angeles', () => {
    process.env.TZ = 'America/Los_Angeles'
    expect(MON_0900_IST.getDay()).toBe(0) // the browser thinks it is Sunday
    expect(MON_0900_IST.getHours()).toBe(19)
    const weekdaysOnly = makePlace({ id: 'office', opening_hours: { ...week('09:00-17:00'), sun: [] } })
    expect(istNow(MON_0900_IST)).toMatchObject({ day: 'mon', hhmm: '09:00' })
    expect(openState(weekdaysOnly, MON_0900_IST)).toEqual({ kind: 'open', until: '17:00' })
    expect(openState(weekdaysOnly, new Date('2026-12-14T03:29:00Z'))).toEqual({ kind: 'closed' })
  })

  it('gives the same answer in Tokyo and in UTC', () => {
    const place = makePlace({ id: 'p', opening_hours: week('09:00-17:00') })
    for (const tz of ['Asia/Tokyo', 'UTC', 'Asia/Kolkata']) {
      process.env.TZ = tz
      expect(openState(place, MON_0900_IST).kind).toBe('open')
      expect(openState(place, new Date('2026-12-14T11:30:00Z')).kind).toBe('closed') // 17:00 IST, end is exclusive
    }
  })

  it('handles slots that cross midnight, closed days, irregular access and unknown hours', () => {
    const late = makePlace({ id: 'late', opening_hours: { ...week('18:00-02:00'), mon: [] } })
    // 01:00 IST Monday: Sunday's slot is still running.
    expect(openState(late, new Date('2026-12-13T19:30:00Z'))).toEqual({ kind: 'open', until: '02:00' })
    // 01:00 IST Tuesday: Monday had no slot.
    expect(openState(late, new Date('2026-12-14T19:30:00Z'))).toEqual({ kind: 'closed' })
    expect(openState(makePlace({ id: 'c', closed_days: ['mon'] }), MON_0900_IST)).toEqual({ kind: 'closed' })
    expect(openState(makePlace({ id: 'x', access: 'exterior_only' }), MON_0900_IST)).toEqual({ kind: 'not-applicable' })
    expect(openState(makePlace({ id: 'e', access: 'event_based' }), MON_0900_IST)).toEqual({ kind: 'not-applicable' })
    expect(openState(makePlace({ id: 'u', opening_hours: null }), MON_0900_IST)).toEqual({ kind: 'unknown' })
  })

  it('openNow keeps open regular places, iconic first', () => {
    const places = [
      makePlace({ id: 'a' }),
      makePlace({ id: 'b', iconic: true }),
      makePlace({ id: 'shut', opening_hours: week('18:00-20:00') }),
      makePlace({ id: 'outside', access: 'exterior_only' }),
    ]
    expect(openNow(places, MON_0900_IST).map((o) => o.place.id)).toEqual(['b', 'a'])
  })
})

describe('photoSrc', () => {
  it('keeps full URLs and serves paths from /media', () => {
    expect(photoSrc({ file: 'https://example.org/a.jpg' })).toBe('https://example.org/a.jpg')
    expect(photoSrc({ file: 'jubilee/gate.jpg' })).toBe('/media/jubilee/gate.jpg')
  })
})

describe('BestNow', () => {
  it('lists places open now with their closing time and says the time is IST', () => {
    renderWithRouter(<BestNow places={[makePlace({ id: 'open-one' }), makePlace({ id: 'shut', opening_hours: week('18:00-20:00') })]} now={MON_0900_IST} />)
    expect(screen.getByText('Open at 09:00 IST by the listed hours · 1 place')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open One/ })).toHaveAttribute('href', '/places/open-one')
    expect(screen.getByText('Open till 17:00')).toBeInTheDocument()
    expect(screen.queryByText('Shut')).toBeNull()
  })
  it('says so when nothing is open', () => {
    renderWithRouter(<BestNow places={[makePlace({ id: 'shut', opening_hours: week('18:00-20:00') })]} now={MON_0900_IST} />)
    expect(screen.getByText(/Nothing on our list is open at 09:00 IST/)).toBeInTheDocument()
  })
})

describe('FeaturedStack', () => {
  const featured = ['one', 'two', 'three', 'four', 'five', 'six', 'seven'].map((id) => makePlace({ id, iconic: true }))
  it('shows the first place, makes the picked thumbnail the larger active one, and keeps a dot per place', async () => {
    const { container } = renderWithRouter(<FeaturedStack places={featured} />)
    const stack = await screen.findByRole('list', { name: 'Featured places' })
    const buttons = within(stack).getAllByRole('button')
    expect(buttons).toHaveLength(7)
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: 'Open One' })).toHaveAttribute('href', '/places/one')
    await userEvent.click(buttons[5])
    expect(buttons[5]).toHaveAttribute('aria-pressed', 'true')
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false')
    expect(buttons[5].querySelector('span')!.className).toContain('h-24')
    expect(buttons[0].querySelector('span')!.className).toContain('h-16')
    expect(screen.getByRole('link', { name: 'Open Six' })).toBeInTheDocument()
    expect(screen.getByText('Featured · 6 of 7')).toBeInTheDocument()
    expect(container.querySelectorAll('ol[aria-hidden="true"] li')).toHaveLength(7)
    // The desktop stack shows a window of five around the active one.
    expect(buttons[0].parentElement!.className).toContain('md:hidden')
    expect(buttons[6].parentElement!.className).not.toContain('md:hidden')
  })
  it('shows a sketch, never a made-up photo, when a place has no photo', () => {
    const { container } = renderWithRouter(<FeaturedStack places={[makePlace({ id: 'one' })]} />)
    expect(container.querySelector('[data-sketch]')).not.toBeNull()
    expect(container.querySelector('img')).toBeNull()
  })
})

const DATA: Place[] = [
  makePlace({ id: 'dimna-lake', name: 'Dimna Lake', iconic: true, category: ['nature'] }),
  makePlace({ id: 'jubilee-park', name: 'Jubilee Park', iconic: true, category: ['nature', 'family'] }),
  makePlace({ id: 'tea-stall', name: 'Tea Stall', category: ['food'], opening_hours: week('18:00-22:00') }),
  makePlace({ id: 'old-agiary', name: 'Old Agiary', category: ['heritage'], access: 'exterior_only' }),
]

function discoverClient() {
  const fetch = vi.fn(fakeServer(DATA))
  return { client: createApiClient({ fetch }), fetch }
}

describe('Discover', () => {
  it('has a plain lead line, featured iconic places, Best right now, category chips and a List/Map toggle', async () => {
    const { client } = discoverClient()
    renderWithRouter(<Discover client={client} now={MON_0900_IST} />, { path: '/discover', at: '/discover' })
    expect(screen.getByText('Places in and around Jamshedpur, with their hours, entry fees and verification status.')).toBeInTheDocument()
    expect(screen.queryByText(/dhaba/i)).toBeNull()
    const stack = await screen.findByRole('list', { name: 'Featured places' })
    expect(within(stack).getAllByRole('button').map((b) => b.textContent)).toEqual(['Dimna Lake', 'Jubilee Park'].map((n) => expect.stringContaining(n)))
    const best = screen.getByRole('region', { name: 'Best right now' })
    expect(within(best).getByText('Open at 09:00 IST by the listed hours · 2 places')).toBeInTheDocument()
    expect(within(best).queryByText('Tea Stall')).toBeNull()
    expect(within(best).queryByText('Old Agiary')).toBeNull()
    const chips = screen.getByRole('group', { name: 'Category' })
    expect(within(chips).getAllByRole('button').map((b) => b.textContent)).toEqual(['All', 'Nature 2', 'Family 1', 'Food 1', 'Heritage 1'])
    expect(screen.getByText('4 places')).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('Map view: every place as a labelled pin, coloured by category, with a popup that links to the place', async () => {
    const { client } = discoverClient()
    const { router } = renderWithRouter(<Discover client={client} now={MON_0900_IST} />, { path: '/discover', at: '/discover' })
    await userEvent.click(await screen.findByRole('button', { name: 'Map' }))
    expect(router.state.location.search).toBe('?view=map')
    const map = await screen.findByRole('region', { name: 'Map of places' })
    const pins = within(map).getAllByRole('button', { name: /, Fixture Area$/ })
    expect(pins.map((p) => p.getAttribute('aria-label'))).toEqual(['Dimna Lake, Fixture Area', 'Jubilee Park, Fixture Area', 'Tea Stall, Fixture Area', 'Old Agiary, Fixture Area'])
    expect(screen.queryByRole('link', { name: /Tea Stall/ })).toBeNull() // the list is replaced, not stacked under
    const legend = screen.getByRole('list', { name: 'Pin colours' })
    expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Food', 'Heritage', 'Nature'])

    fireEvent.click(pins[3])
    const popup = await waitFor(() => {
      const el = map.querySelector<HTMLElement>('.leaflet-popup')
      if (!el) throw new Error('no popup yet')
      return el
    })
    expect(within(popup).getByText('Old Agiary')).toBeInTheDocument()
    expect(within(popup).getByText('Unverified')).toBeInTheDocument()
    expect(within(popup).getByRole('link', { name: 'Open place' })).toHaveAttribute('href', '/places/old-agiary')

    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(router.state.location.search).toBe('')
    expect(screen.queryByRole('region', { name: 'Map of places' })).toBeNull()
  })

  it('Map view counts places that have no recorded location instead of guessing', async () => {
    const fetch = vi.fn(fakeServer([...DATA, makePlace({ id: 'lost', lat: null, lng: null })]))
    renderWithRouter(<Discover client={createApiClient({ fetch })} now={MON_0900_IST} />, { path: '/discover', at: '/discover?view=map' })
    expect(await screen.findByText('1 without a recorded location, not shown')).toBeInTheDocument()
  })

  it('filters by category through the API', async () => {
    const { client, fetch } = discoverClient()
    const { router } = renderWithRouter(<Discover client={client} now={MON_0900_IST} />, { path: '/discover', at: '/discover' })
    await userEvent.click(await screen.findByRole('button', { name: /^Food/ }))
    expect(router.state.location.search).toBe('?category=food')
    expect(await screen.findByText('1 place in Food')).toBeInTheDocument()
    expect(fetch.mock.calls.some(([u]) => String(u).includes('category=food'))).toBe(true)
  })

  it('searches as you type after a short pause, with one request for a burst of keys', async () => {
    const { client, fetch } = discoverClient()
    const { router } = renderWithRouter(<Discover client={client} now={MON_0900_IST} />, { path: '/discover', at: '/discover' })
    await screen.findByText('4 places')
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search places on Discover' }), 'lake')
    expect(await screen.findByText('1 place matching “lake”')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?q=lake')
    expect(fetch.mock.calls.filter(([u]) => String(u).includes('q=')).map(([u]) => new URL(String(u), 'http://t').searchParams.get('q'))).toEqual(['lake'])
  })

  it('suggests categories when nothing matches', async () => {
    const { client } = discoverClient()
    renderWithRouter(<Discover client={client} now={MON_0900_IST} />, { path: '/discover', at: '/discover?q=zzz' })
    expect(await screen.findByText(/No place on our list matches/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Food' })).toHaveAttribute('href', '/discover?category=food')
  })
})

describe('Search in the nav', () => {
  it('shows results as you type, linking to each place', async () => {
    const fetch = vi.fn(fakeServer(DATA))
    renderWithRouter(<SearchSlot client={createApiClient({ fetch })} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search places' }), 'park')
    const results = await screen.findByRole('region', { name: 'Search results' })
    expect(await within(results).findByRole('link', { name: /Jubilee Park/ })).toHaveAttribute('href', '/places/jubilee-park')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('suggests categories for an empty result', async () => {
    renderWithRouter(<SearchSlot client={createApiClient({ fetch: fakeServer(DATA) })} />)
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search places' }), 'zzz')
    expect(await screen.findByText(/No place on our list matches/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Heritage' })).toHaveAttribute('href', '/discover?category=heritage')
  })
})

describe('/ shortcut', () => {
  it('focuses the Discover field on Discover', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer(DATA))
    renderApp('/discover')
    const field = await screen.findByRole('searchbox', { name: 'Search places on Discover' })
    fireEvent.keyDown(document.body, { key: '/' })
    expect(field).toHaveFocus()
  })
  it('opens Discover with its field focused when the nav field is hidden (narrow screens)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer(DATA))
    const { router } = renderApp('/')
    await screen.findByRole('heading', { level: 1 })
    act(() => {
      fireEvent.keyDown(document.body, { key: '/' })
    })
    await waitFor(() => expect(router.state.location.pathname).toBe('/discover'))
    await waitFor(() => expect(screen.getByRole('searchbox', { name: 'Search places on Discover' })).toHaveFocus())
  })
  it('is ignored while typing in a field', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer(DATA))
    const { router } = renderApp('/')
    const nav = await screen.findByRole('searchbox', { name: 'Search places' })
    await userEvent.type(nav, 'a/b')
    expect(nav).toHaveValue('a/b')
    expect(router.state.location.pathname).toBe('/')
  })
})

describe('PlaceDetail', () => {
  const withStory = makePlace({
    id: 'fixture-park', name: 'Fixture Park', verification: 'spot-checked', last_verified: '2026-12-01', verified_source: 'Fixture visit',
    photos: [{ file: 'fixture/gate.jpg', caption: 'Fixture caption', credit: 'Fixture Person', license: 'CC BY 4.0', source_url: 'https://example.org/photo' }],
    story: { history: 'Fixture history text.', culture: null, food_notes: 'Fixture food text.', source_url: 'https://example.org/story', source_note: 'Fixture source note' },
  })
  const plain = makePlace({ id: 'fixture-gate', name: 'Fixture Gate', access: 'exterior_only' })
  const client = { place: vi.fn(async (id: string) => [withStory, plain].find((p) => p.id === id)!) }
  const show = (id: string) => renderWithRouter(<PlaceDetail client={client} now={MON_0900_IST} />, { path: '/places/:id', at: `/places/${id}` })

  it('shows credited photos, the sourced story parts and the check date', async () => {
    show('fixture-park')
    const img = await screen.findByRole('img', { name: 'Fixture caption' })
    expect(img).toHaveAttribute('src', '/media/fixture/gate.jpg')
    expect(screen.getByText(/Photo: Fixture Person · CC BY 4.0/)).toBeInTheDocument()
    const story = screen.getByRole('region', { name: 'Story' })
    expect(within(story).getByRole('heading', { name: 'History' })).toBeInTheDocument()
    expect(within(story).queryByRole('heading', { name: 'Culture' })).toBeNull()
    expect(within(story).getByRole('heading', { name: 'Food and authentic things' })).toBeInTheDocument()
    expect(within(story).getByRole('heading', { name: 'Source' })).toBeInTheDocument()
    expect(within(story).getByRole('link', { name: /^example\.org/ })).toHaveAttribute('href', 'https://example.org/story')
    expect(within(story).queryByText(/Fixture source note/)).toBeNull()
    expect(screen.getByText('Open till 17:00 IST')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Last checked 1 Dec 2026, spot-checked' })).toBeInTheDocument()
    expect(screen.queryByRole('note')).toBeNull()
  })

  it('without photos or story: a sketch, plain notes, the unverified note and the access label', async () => {
    show('fixture-gate')
    expect(await screen.findByRole('img', { name: 'Pen sketch standing in for a photo of Fixture Gate' })).toBeInTheDocument()
    expect(screen.getByText(/No photo yet/)).toBeInTheDocument()
    expect(screen.getByText(/No sourced history or food notes/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Story' })).toBeNull()
    expect(screen.getByText('Seen from outside only')).toBeInTheDocument()
    expect(screen.getByText('No regular opening hours')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent('Unverified')
    expect(screen.getAllByText('UNVERIFIED').length).toBeGreaterThan(0)
    expect(screen.queryByRole('button', { name: 'Report a change' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull()
  })

  it('has a small map with the place, or says plainly when no location is recorded', async () => {
    show('fixture-park')
    const map = await screen.findByRole('region', { name: 'Where Fixture Park is' })
    expect(map.querySelectorAll('.leaflet-marker-icon')).toHaveLength(1)
    expect(screen.getByRole('link', { name: /Open in OpenStreetMap/ })).toHaveAttribute('href', expect.stringContaining('mlat=22.8&mlon=86.2'))
    cleanup()
    const nowhere = makePlace({ id: 'fixture-nowhere', lat: null, lng: null })
    renderWithRouter(<PlaceDetail client={{ place: async () => nowhere }} now={MON_0900_IST} />, { path: '/places/:id', at: '/places/fixture-nowhere' })
    expect(await screen.findByText('Location not recorded yet, so there is no map.')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: /^Where/ })).toBeNull()
  })
})

describe('allPlaces', () => {
  it('pages through the API until it has every place', async () => {
    const many = Array.from({ length: 130 }, (_, i) => makePlace({ id: `p${i}` }))
    const fetch = vi.fn(fakeServer(many))
    const got = await createApiClient({ fetch }).allPlaces()
    expect(got).toHaveLength(130)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

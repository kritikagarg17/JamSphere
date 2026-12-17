/// <reference types="node" />
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { animate } from 'motion'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiClient, type ItineraryRequest, type ItineraryResponse, type Leg, type Stop } from './lib/api'
import { istToday } from './lib/hours'
import { defaultForm, INTERESTS, mapApiError, validate } from './lib/planForm'
import { listSaved, SAVED_KEY, savePlan } from './lib/savedPlans'
import { Plan } from './pages/Plan'
import { renderApp, renderWithRouter } from './test/render'
import { media } from './test/setup'

/* ---------- fixtures (fictional places, not real data) ---------- */

const ZONES = [
  { name: 'Tatanagar Station', areas: ['Parsudih / Tatanagar'], centre: { lat: 22.77, lng: 86.2 } },
  { name: 'Fixture Town', areas: ['North Fixture', 'South Fixture'] },
]

function stop(over: Partial<Stop> & { id: string; order: number }): Stop {
  return {
    name: over.id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    area: 'Fixture Area', zone: 'Fixture Town', arrive: '09:30', visit_start: '09:30', depart: '10:30',
    wait_minutes: 0, visit_minutes: 60, open_window: '09:00-17:00', entry_fee_inr: 0, access: 'regular',
    verification: 'spot-checked', last_verified: '2026-12-10', verified_source: 'fixture', ...over,
  }
}

function leg(over: Partial<Leg> = {}): Leg {
  return {
    from: 'A', to: 'B', mode: 'cab', mode_reason: 'seniors in group', minutes: { low: 10, high: 18 },
    fare_inr: { low: 150, high: 250 }, fare_note: null, same_zone: false, verification: 'sourced', ...over,
  }
}

function response(over: { itinerary?: Partial<ItineraryResponse['itinerary']> } & Partial<Omit<ItineraryResponse, 'itinerary'>> = {}): ItineraryResponse {
  const stops = [
    stop({ id: 'fixture-garden', order: 1, arrive: '09:30', depart: '10:30' }),
    stop({ id: 'fixture-tower', order: 2, arrive: '11:00', visit_start: '11:15', depart: '11:45', wait_minutes: 15, visit_minutes: 30, access: 'exterior_only', verification: 'unverified', last_verified: null }),
  ]
  const legs = [leg(), leg({ mode: 'walk', mode_reason: 'same zone, short walk', minutes: { low: 5, high: 10 }, fare_inr: { low: 0, high: 0 }, same_zone: true }), leg({ mode: 'reserved_auto', mode_reason: null })]
  const { itinerary, ...rest } = over
  return {
    itinerary: {
      date: '2026-12-19', weekday: 'sat', start: '09:00', end: '18:00', start_zone: 'Tatanagar Station', end_zone: 'Tatanagar Station',
      group: ['kids', 'seniors'], stops, legs, suggested_departure: '09:00', finish: '12:20', total_fare_inr: { low: 300, high: 700 },
      travel_minutes_high: 40,
      // Extra fields the API sends that must never be shown.
      ...({ objective: 4.2, total_score: 27 } as object),
      ...itinerary,
    },
    dropped: [
      { id: 'fixture-far', name: 'Fixture Far Hill', reason: 'too_far', detail: 'fits in the day, but the extra travel time costs more than the place adds' },
      { id: 'fixture-shut', name: 'Fixture Shut Museum', reason: 'closed', detail: 'closed on sat' },
    ],
    filtered_counts: { seniors: 24, kids: 7 },
    source: 'recommender',
    fallback_reason: null,
    note: 'Times and fares are approximate: travel times come from a zone-to-zone estimate.',
    notes: ['Times and fares are approximate.', 'Cab and reserved auto fares are per vehicle; shared auto is per person.', 'Some stops are unverified: check opening hours before you go.'],
    verification_mix: { unverified: 1, 'spot-checked': 1, visited: 0 },
    ...rest,
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function server(itinerary: (body: ItineraryRequest) => Response | Promise<Response>) {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test')
    if (url.pathname === '/api/zones') return json({ count: ZONES.length, zones: ZONES })
    if (url.pathname === '/api/itinerary') return itinerary(JSON.parse(String(init?.body)))
    return json({ error: { code: 'not_found', message: 'nope' } }, 404)
  })
  return { client: createApiClient({ fetch: fetch as typeof globalThis.fetch }), fetch }
}

const itineraryCalls = (fetch: ReturnType<typeof server>['fetch']) => fetch.mock.calls.filter(([u]) => String(u).includes('/api/itinerary'))

// Saturday 19 Dec 2026, 08:00 IST.
const NOW = new Date('2026-12-19T02:30:00Z')

async function renderPlan(handler: Parameters<typeof server>[0] = () => json(response())) {
  const s = server(handler)
  const user = userEvent.setup()
  renderWithRouter(<Plan client={s.client} now={NOW} />, { path: '/plan', at: '/plan' })
  await screen.findByText(/from Tatanagar Station/)
  return { ...s, user }
}

/** Mobile layout (tests run without a wide viewport): open the sheet, then submit. */
async function fillAndBuild(user: ReturnType<typeof userEvent.setup>, idea = 'A family day') {
  await user.click(screen.getByRole('button', { name: new RegExp(idea) }))
  const dialog = await screen.findByRole('dialog', { name: 'Your day' })
  await user.click(within(dialog).getByRole('button', { name: 'Build my day' }))
}

// Spy on Motion's animate so the route draw-on can be observed; it still runs for real.
vi.mock('motion', async (load) => {
  const real = await load<typeof import('motion')>()
  return { ...real, animate: vi.fn(real.animate) }
})

beforeEach(() => localStorage.clear())

/* ---------- page ---------- */

describe('Plan my day', () => {
  it('happy path: builds a plan and shows every part of the timeline', async () => {
    const { user, fetch } = await renderPlan()
    expect(screen.getByRole('navigation', { name: 'Your journey' }).querySelector('[aria-current="step"]')).toHaveTextContent('Choose places')
    await fillAndBuild(user)

    const plan = await screen.findByRole('region', { name: 'Your plan' })
    const sent = JSON.parse(String(itineraryCalls(fetch)[0][1]?.body))
    expect(sent).toEqual({ date: '2026-12-19', start_time: '09:30', end_time: '17:30', start_zone: 'Tatanagar Station', group: ['kids', 'seniors'], interests: ['family', 'park', 'nature'], max_stops: 4 })

    // Stops: times, name, area, visit, wait, access, verification.
    expect(within(plan).getByRole('link', { name: 'Fixture Garden' })).toHaveAttribute('href', '/places/fixture-garden')
    expect(within(plan).getAllByRole('article')[0].querySelector('p')).toHaveTextContent('Stop 1. 09:30 – 10:30')
    expect(within(plan).getAllByText('Fixture Area')).toHaveLength(2)
    expect(within(plan).getByText(/30 min visit/)).toBeInTheDocument()
    expect(within(plan).getByText(/wait 15 min, opens 11:15/)).toBeInTheDocument()
    expect(within(plan).getByText('Seen from outside only')).toBeInTheDocument()
    expect(within(plan).getByText('Spot-checked')).toBeInTheDocument()
    expect(within(plan).getByText('Unverified')).toBeInTheDocument()

    // Legs: mode, minutes, fare, reason.
    const into = within(plan).getByLabelText('Getting to Fixture Garden')
    expect(into).toHaveTextContent('Cab · 10–18 min · ₹150–250')
    expect(into).toHaveTextContent('Seniors in group.')
    expect(within(plan).getByLabelText('Getting to Fixture Tower')).toHaveTextContent('Walk · 5–10 min · ₹0')
    expect(within(plan).getByLabelText('Back to Tatanagar Station')).toHaveTextContent('Reserved auto')

    // Totals and the way back.
    expect(within(plan).getByText('Estimated travel cost').nextElementSibling).toHaveTextContent('₹300–700')
    expect(within(plan).getByText(/Back at Tatanagar Station/)).toHaveTextContent('Back at Tatanagar Station by 12:20')

    // Honest source and notes.
    expect(screen.getByText('Ranked with the AI recommender')).toBeInTheDocument()
    expect(screen.getByText(/zone-to-zone estimate/)).toBeInTheDocument()
    expect(screen.getByText(/1 stop is not yet checked by us/)).toBeInTheDocument()
    expect(screen.getByText(/per vehicle/)).toBeInTheDocument()

    // No suggested departure banner when it equals the start time.
    expect(screen.queryByText(/Leave at/)).toBeNull()

    // Never show score or objective; the whyThisStop slot is off.
    expect(document.body.textContent).not.toMatch(/score|objective|4\.2|27/i)
    expect(document.querySelector('[data-slot="why-this-stop"]')).toBeNull()

    // Missing places, collapsed, in plain words.
    const missing = screen.getByText('Why some places are missing').closest('details')!
    expect(missing).not.toHaveAttribute('open')
    expect(missing).toHaveTextContent('Too far for this day')
    expect(missing).toHaveTextContent('Closed while you could be there')
    expect(missing).toHaveTextContent('24 places not marked easy for seniors')
    expect(missing).toHaveTextContent('7 places not marked suitable for kids')

    // Step bar and saving.
    expect(screen.getByRole('navigation', { name: 'Your journey' }).querySelector('[aria-current="step"]')).toHaveTextContent('Review plan')
    expect(screen.getByRole('link', { name: /Saved on this device/ })).toBeInTheDocument()
    expect(listSaved()).toHaveLength(1)
  })

  it('shows the sketch skeleton and the Shape route step while loading', async () => {
    let release: (r: Response) => void = () => {}
    const { user } = await renderPlan(() => new Promise<Response>((r) => (release = r)))
    await fillAndBuild(user)
    expect(await screen.findByRole('status')).toHaveTextContent('Shaping your route')
    expect(screen.getByRole('navigation', { name: 'Your journey' }).querySelector('[aria-current="step"]')).toHaveTextContent('Shape route')
    await act(async () => release(json(response())))
    expect(await screen.findByRole('region', { name: 'Your plan' })).toBeInTheDocument()
  })

  it('says honestly when the basic ranking was used', async () => {
    const { user } = await renderPlan(() => json(response({ source: 'baseline', fallback_reason: 'connection_error: ConnectionError' })))
    await fillAndBuild(user)
    expect(await screen.findByText('Basic ranking used (AI service unavailable)')).toBeInTheDocument()
    expect(screen.queryByText('Ranked with the AI recommender')).toBeNull()
    expect(document.body.textContent).not.toMatch(/ConnectionError/)
  })

  it('shows suggested_departure as a banner when it differs from the start time', async () => {
    const { user } = await renderPlan(() => json(response({ itinerary: { suggested_departure: '09:40' } })))
    await fillAndBuild(user)
    const banner = await screen.findByRole('note')
    expect(banner).toHaveTextContent('Leave at 09:40, not 09:00')
  })

  it('explains an empty plan and still lists what was left out', async () => {
    const { user } = await renderPlan(() =>
      json(response({ itinerary: { stops: [], legs: [], finish: null, total_fare_inr: { low: 0, high: 0 } }, verification_mix: { unverified: 0, 'spot-checked': 0, visited: 0 } })),
    )
    await fillAndBuild(user)
    expect(await screen.findByRole('heading', { name: 'No places fit this day' })).toBeInTheDocument()
    expect(screen.getByText(/Widen the time window/)).toBeInTheDocument()
    expect(screen.getByText('Why some places are missing')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Your plan' })).toBeNull()
    expect(listSaved()).toHaveLength(0)
  })

  it('maps a 400 with a field prefix to that field', async () => {
    const { user } = await renderPlan(() => json({ error: { code: 'invalid_parameter', message: "start_zone: unknown zone 'Nowhere'. See /api/zones" } }, 400))
    await fillAndBuild(user)
    const dialog = await screen.findByRole('dialog')
    const zone = within(dialog).getByLabelText('Start and end in')
    await waitFor(() => expect(zone).toHaveAttribute('aria-invalid', 'true'))
    expect(zone).toHaveAccessibleDescription(/Unknown zone 'Nowhere'/)
    expect(within(dialog).getByRole('alert')).toHaveTextContent('One field below needs a look.')
  })

  it('shows a 400 without a field prefix in the error summary', async () => {
    const { user } = await renderPlan(() => json({ error: { code: 'invalid_body', message: 'Request body must be a JSON object' } }, 400))
    await fillAndBuild(user)
    const alert = await within(await screen.findByRole('dialog')).findByRole('alert')
    expect(alert).toHaveTextContent('The planner could not use this request')
    expect(alert).toHaveTextContent('Request body must be a JSON object')
    expect(alert).toHaveFocus()
  })

  it('checks the form before calling the API, with friendly messages', async () => {
    const { user, fetch } = await renderPlan()
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('End'), { target: { value: '08:00' } })
    await user.click(within(dialog).getByRole('button', { name: 'Build my day' }))
    expect(within(dialog).getByLabelText('End')).toHaveAccessibleDescription('The day has to end after it starts.')
    expect(within(dialog).getByText('Pick who is coming, so the plan suits them.')).toBeInTheDocument()
    expect(within(dialog).getByText(/Pick at least one thing you enjoy/)).toBeInTheDocument()
    expect(within(dialog).getByRole('alert')).toHaveTextContent('3 fields below need a look.')
    expect(itineraryCalls(fetch)).toHaveLength(0)
  })

  it('still plans when localStorage throws', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    const { user } = await renderPlan()
    await fillAndBuild(user)
    expect(await screen.findByRole('region', { name: 'Your plan' })).toBeInTheDocument()
    expect(screen.queryByText(/Saved on this device/)).toBeNull()
  })

  it('defaults the date to today in IST, not the browser date', async () => {
    const original = process.env.TZ
    process.env.TZ = 'America/Los_Angeles'
    try {
      const lateEvening = new Date('2026-12-19T20:00:00Z') // 19 Dec 12:00 in LA, 20 Dec 01:30 in Jamshedpur
      expect(lateEvening.getDate()).toBe(19)
      expect(istToday(lateEvening)).toBe('2026-12-20')
      expect(defaultForm(lateEvening).date).toBe('2026-12-20')
    } finally {
      process.env.TZ = original
    }
  })
})

/* ---------- bottom sheet ---------- */

describe('mobile bottom sheet', () => {
  it('is a modal dialog that traps focus, closes on Esc and returns focus', async () => {
    const { user } = await renderPlan()
    const edit = screen.getByRole('button', { name: 'Edit plan' })
    await user.click(edit)

    const dialog = screen.getByRole('dialog', { name: 'Your day' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()

    // Shift+Tab from the first control wraps to the last; Tab from the last wraps to the first.
    await user.tab({ shift: true })
    expect(within(dialog).getByRole('button', { name: 'Build my day' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    for (let i = 0; i < 30; i++) {
      await user.tab()
      expect(dialog.contains(document.activeElement)).toBe(true)
    }

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(edit).toHaveFocus()
  })

  it('a trip idea fills the form and opens the sheet', async () => {
    const { user } = await renderPlan()
    await user.click(screen.getByRole('button', { name: /Heritage and food/ }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('button', { name: 'Couple' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('button', { name: 'Heritage' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByLabelText('Start')).toHaveValue('10:00')
    expect(within(dialog).getByLabelText('Date')).toHaveValue('2026-12-19')
  })
})

/* ---------- map ---------- */

describe('plan map', () => {
  const located = () =>
    json(
      response({
        itinerary: {
          stops: [
            stop({ id: 'fixture-garden', order: 1, lat: 22.8, lng: 86.18 }),
            stop({ id: 'fixture-tower', order: 2, lat: 22.81, lng: 86.19 }),
            stop({ id: 'fixture-nowhere', order: 3, lat: null, lng: null }),
          ],
        },
      }),
    )

  it('shows the chosen date in words next to the date field', async () => {
    const { user } = await renderPlan()
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    const dialog = screen.getByRole('dialog', { name: 'Your day' })
    expect(within(dialog).getByText('Sat 19 Dec 2026')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2026-12-21' } })
    expect(within(dialog).getByText('Mon 21 Dec 2026')).toBeInTheDocument()
  })

  it('numbered, labelled pins with an approximate start and end, and a note for a stop with no location', async () => {
    const { user } = await renderPlan(located)
    await fillAndBuild(user)
    const map = await screen.findByRole('region', { name: 'Map of your plan' })
    expect(within(map).getByRole('button', { name: 'Stop 1: Fixture Garden' })).toBeInTheDocument()
    expect(within(map).getByRole('button', { name: 'Stop 2: Fixture Tower' })).toBeInTheDocument()
    expect(within(map).getByText('approximate route')).toBeInTheDocument()
    expect(within(map).getByText(/approx\. centre of Tatanagar Station/)).toBeInTheDocument()
    expect(within(map).getByText('Not on the map (no location recorded): Fixture Nowhere')).toBeInTheDocument()
    expect(map.querySelector('.leaflet-control-attribution')).toHaveTextContent('OpenStreetMap')
  })

  it('a timeline stop highlights its pin, and a pin highlights its stop', async () => {
    const { user } = await renderPlan(located)
    await fillAndBuild(user)
    const map = await screen.findByRole('region', { name: 'Map of your plan' })
    const plan = screen.getByRole('region', { name: 'Your plan' })
    const pin1 = within(map).getByRole('button', { name: 'Stop 1: Fixture Garden' })
    const row2 = within(plan).getByRole('button', { name: 'Show stop 2, Fixture Tower, on the map' })

    await user.click(row2)
    expect(row2).toHaveAttribute('aria-pressed', 'true')
    expect(within(map).getByRole('button', { name: 'Stop 2: Fixture Tower' })).toHaveAttribute('aria-pressed', 'true')
    expect(pin1).toHaveAttribute('aria-pressed', 'false')

    // Keyboard: Enter on a focused pin.
    pin1.focus()
    fireEvent.keyDown(pin1, { key: 'Enter', code: 'Enter' })
    expect(within(plan).getByRole('button', { name: 'Show stop 1, Fixture Garden, on the map' })).toHaveAttribute('aria-pressed', 'true')
    expect(row2).toHaveAttribute('aria-pressed', 'false')
  })

  it('the route draws on when a plan arrives, and reduced motion skips the draw-on', async () => {
    const draw = () => (vi.mocked(animate).mock.calls as unknown[][]).filter(([from, to]) => from === 0 && to === 1)
    vi.mocked(animate).mockClear()
    const first = await renderPlan(located)
    await fillAndBuild(first.user)
    await screen.findByRole('region', { name: 'Map of your plan' })
    expect(draw()).toHaveLength(1)
    cleanup()

    vi.mocked(animate).mockClear()
    media.reduce = true
    const second = await renderPlan(located)
    await fillAndBuild(second.user)
    await screen.findByRole('button', { name: 'Stop 1: Fixture Garden' })
    expect(draw()).toHaveLength(0)
  })
})

/* ---------- saved plans ---------- */

describe('saved plans', () => {
  const req: ItineraryRequest = { date: '2026-12-19', start_time: '09:00', end_time: '18:00', start_zone: 'Tatanagar Station', group: ['kids'], interests: ['park'] }

  it('keeps the newest five', () => {
    for (let i = 0; i < 7; i++) savePlan({ ...req, start_time: `0${i}:00` }, response(), new Date(Date.UTC(2026, 11, 1, i)))
    const saved = listSaved()
    expect(saved).toHaveLength(5)
    expect(saved.map((p) => p.request.start_time)).toEqual(['06:00', '05:00', '04:00', '03:00', '02:00'])
  })

  it('reads corrupt storage as empty', () => {
    localStorage.setItem(SAVED_KEY, '{not json')
    expect(listSaved()).toEqual([])
    localStorage.setItem(SAVED_KEY, JSON.stringify([{ id: 1 }]))
    expect(listSaved()).toEqual([])
  })

  it('lists saved plans under Saved and opens one', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'ok' }))
    const saved = savePlan(req, response())!
    const user = userEvent.setup()
    renderApp('/saved')
    const link = await screen.findByRole('link', { name: /19 Dec 2026, from Tatanagar Station/ })
    expect(link).toHaveTextContent('Fixture Garden → Fixture Tower')
    await user.click(link)
    expect(await screen.findByRole('region', { name: 'Your plan' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All saved trips' })).toHaveAttribute('href', '/saved')
    expect(saved.id).toBeTruthy()
  })
})

/* ---------- form rules ---------- */

describe('form rules', () => {
  const zones = ZONES.map((z) => z.name)
  const good = { ...defaultForm(NOW, 'Tatanagar Station'), group: ['solo' as const], interests: ['food'] }

  it('accepts a good form and mirrors the API limits', () => {
    expect(validate(good, zones)).toEqual({})
    expect(validate({ ...good, max_stops: '0' }, zones).max_stops).toBeDefined()
    expect(validate({ ...good, max_stops: '9' }, zones).max_stops).toBeDefined()
    expect(validate({ ...good, max_stops: '2.5' }, zones).max_stops).toBeDefined()
    expect(validate({ ...good, date: '2026-02-30' }, zones).date).toBeDefined()
    expect(validate({ ...good, start_zone: 'Nowhere' }, zones).start_zone).toBeDefined()
    expect(validate({ ...good, start_time: '10:00', end_time: '10:00' }, zones).end_time).toBeDefined()
  })

  it('maps API messages to fields only for known fields', () => {
    expect(mapApiError('end_time: must be after start_time')).toEqual({ field: 'end_time', message: 'Must be after start_time.' })
    expect(mapApiError('Request body must be a JSON object')).toEqual({ field: null, message: 'Request body must be a JSON object' })
    expect(mapApiError('colour: is required').field).toBeNull()
  })
})

/* ---------- interest chips against the real data ---------- */

describe('interest chips', () => {
  // Same word rules as core-api ranking/baseline.py: lower-case [a-z0-9]+ words, a trailing s dropped on words over 3 letters.
  const norm = (w: string) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)
  const words = (t: string) => new Set((t.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(norm))
  const places: { tags?: string[]; category?: string[] }[] = JSON.parse(
    readFileSync(new URL('../../services/core-api/data/places.json', `file://${__filename}`), 'utf8'),
  )

  it.each(INTERESTS.map((i) => [i.id]))('"%s" matches at least 3 places by tag or category', (id) => {
    const chip = words(id)
    const hits = places.filter((p) => [...(p.tags ?? []), ...(p.category ?? [])].some((t) => [...words(t)].some((w) => chip.has(w))))
    expect(hits.length).toBeGreaterThanOrEqual(3)
  })
})

afterEach(() => vi.restoreAllMocks())

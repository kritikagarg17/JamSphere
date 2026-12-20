/// <reference types="node" />
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { animate } from 'motion'
import userEvent from '@testing-library/user-event'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApiClient, type ItineraryRequest, type ItineraryResponse, type Leg, type Stop } from './lib/api'
import { istToday } from './lib/hours'
import { defaultForm, INTERESTS, mapApiError, PAST_DATE, validate } from './lib/planForm'
import { listSaved, SAVED_KEY, savePlan } from './lib/savedPlans'
import { clearPlanSession, readPlanSession, SESSION_KEY, writePlanSession } from './lib/planSession'
import { Plan } from './pages/Plan'
import { PlaceDetail } from './pages/PlaceDetail'
import { makePlace } from './test/fixtures'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { render } from '@testing-library/react'
import { renderApp, renderWithRouter } from './test/render'
import { media } from './test/setup'

/* ---------- fixtures (fictional places, not real data) ---------- */

const ZONES = [
  { name: 'Tatanagar Station', areas: ['Parsudih / Tatanagar'], centre: { lat: 22.77, lng: 86.2 } },
  { name: 'Fixture Town', areas: ['North Fixture', 'South Fixture'], centre: { lat: 22.82, lng: 86.17 } },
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

/** A trip idea fills the form and builds the day in one click. */
async function fillAndBuild(user: ReturnType<typeof userEvent.setup>, idea = 'A family day') {
  await user.click(screen.getByRole('button', { name: new RegExp(idea) }))
}

// Spy on Motion's animate so the route draw-on can be observed; it still runs for real.
vi.mock('motion', async (load) => {
  const real = await load<typeof import('motion')>()
  return { ...real, animate: vi.fn(real.animate) }
})

beforeEach(() => localStorage.clear())

/* ---------- why this stop ---------- */

describe('Why this stop', () => {
  const withWhy = () => {
    const r = response()
    r.itinerary.stops[0] = { ...r.itinerary.stops[0], why: { text: 'Matches park; open for your visit. 10–18 min by cab from Tatanagar Station.', source: 'template' } }
    r.itinerary.stops[1] = { ...r.itinerary.stops[1], why: { text: 'A tower for heritage fans, seen from outside. 5–10 min on foot.', source: 'ai' } }
    return { ...r, why_fallback: null }
  }

  it('shows each reason with an honest label', async () => {
    const { user } = await renderPlan(() => json(withWhy()))
    await fillAndBuild(user)
    const plan = await screen.findByRole('region', { name: 'Your plan' })
    const garden = within(plan).getByRole('region', { name: 'Why Fixture Garden' })
    expect(garden).toHaveTextContent('Why this stop')
    expect(garden.textContent!.replace(/\u2060/g, '')).toContain('Matches park; open for your visit. 10–18 min by cab from Tatanagar Station.')
    expect(garden).toHaveTextContent('10–\u206018 min') // the range never breaks across lines
    expect(garden).toHaveTextContent('Written from our place data')
    const tower = within(plan).getByRole('region', { name: 'Why Fixture Tower' })
    expect(tower).toHaveTextContent('AI-assisted, checked against our place data')
    expect(tower).not.toHaveTextContent('Written from our place data')
  })

  it('works when some stops have no reason or a null one', async () => {
    const r = withWhy()
    r.itinerary.stops[1] = { ...r.itinerary.stops[1], why: null }
    const { user } = await renderPlan(() => json(r))
    await fillAndBuild(user)
    const plan = await screen.findByRole('region', { name: 'Your plan' })
    expect(plan.querySelectorAll('[data-slot="why-this-stop"]')).toHaveLength(1)
    expect(within(plan).getByRole('link', { name: 'Fixture Tower' })).toBeInTheDocument()
  })
})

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

    // Never show score or objective. This fixture is an older server's answer with no reasons: no why slot.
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
    expect(listSaved()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Save plan' }))
    expect(screen.getByRole('link', { name: 'Saved' })).toBeInTheDocument()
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
    await user.click(screen.getByRole('button', { name: 'Save plan' }))
    expect(screen.getByRole('alert')).toHaveTextContent(/not letting JamSphere store anything/)
    expect(screen.queryByRole('link', { name: 'Saved' })).toBeNull()
  })

  it('a 429 from the server gets a plain wait-a-minute message, and is not retried', async () => {
    const { user, fetch } = await renderPlan(() =>
      json({ error: { code: 'rate_limited', message: 'Too many requests. Try again in 30 seconds.' } }, 429),
    )
    await fillAndBuild(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('Wait a minute, then build again')
    expect(itineraryCalls(fetch)).toHaveLength(1)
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

})

/* ---------- trip ideas ---------- */

describe('trip ideas', () => {
  const idea = (name: RegExp) => screen.getByRole('button', { name })

  it('one click fills the form and builds the day with the form date and start area', async () => {
    const { user, fetch } = await renderPlan()
    await user.click(idea(/Heritage and food/))
    await screen.findByRole('region', { name: /^Your plan$/ })
    const calls = itineraryCalls(fetch)
    expect(calls).toHaveLength(1)
    expect(JSON.parse(String(calls[0][1]?.body))).toMatchObject({
      date: '2026-12-19', start_time: '10:00', end_time: '19:00', start_zone: 'Tatanagar Station',
      group: ['couple'], interests: ['heritage', 'temple', 'food'], max_stops: 5,
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Building your day: Heritage and food.')).toBeInTheDocument()
  })

  it('marks the idea as selected and says which idea the plan shows', async () => {
    const { user } = await renderPlan()
    await user.click(idea(/A family day/))
    await screen.findByRole('region', { name: /^Your plan$/ })
    expect(idea(/A family day/)).toHaveAttribute('aria-pressed', 'true')
    expect(idea(/Heritage and food/)).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByText(/Showing: A family day\./).closest('p')).toHaveTextContent('Showing: A family day. Tap Edit plan to change anything and build again.')
  })

  it('on a wide screen the line points to the form on the left', async () => {
    media.wide = true
    const { client } = server(() => json(response()))
    const user = userEvent.setup()
    renderWithRouter(<Plan client={client} now={NOW} />, { path: '/plan', at: '/plan' })
    await screen.findByRole('option', { name: 'Fixture Town' })
    await user.click(idea(/A family day/))
    await screen.findByRole('region', { name: /^Your plan$/ })
    expect(screen.getByText(/Showing: A family day\./).closest('p')).toHaveTextContent('Change anything on the left and build again.')
  })

  it('scrolls the results into view on phones when the plan arrives', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { user } = await renderPlan()
    await user.click(idea(/A family day/))
    await screen.findByRole('region', { name: /^Your plan$/ })
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }))
  })

  it('editing the form clears the selected idea and the line', async () => {
    const { user } = await renderPlan()
    await user.click(idea(/A family day/))
    await screen.findByText(/Showing: A family day/)
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Your day' })).getByRole('button', { name: 'Solo' }))
    expect(idea(/A family day/)).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/Showing:/)).toBeNull()
  })

  it('with no start area it shows the field message and sends nothing', async () => {
    const zones = [ZONES[1]]
    const fetch = vi.fn(async (input: RequestInfo | URL) =>
      new URL(String(input), 'http://test').pathname === '/api/zones' ? json({ count: 1, zones }) : json(response()),
    )
    const user = userEvent.setup()
    renderWithRouter(<Plan client={createApiClient({ fetch: fetch as typeof globalThis.fetch })} now={NOW} />, { path: '/plan', at: '/plan' })
    await screen.findByText(/from an area you choose/)
    await user.click(idea(/A family day/))
    const dialog = screen.getByRole('dialog', { name: 'Your day' })
    expect(within(dialog).getByText('Pick where you start. The day ends back there.')).toBeInTheDocument()
    expect(fetch.mock.calls.filter(([u]) => String(u).includes('/api/itinerary'))).toHaveLength(0)
  })

  it('an early-morning idea still shows the leave-later banner', async () => {
    const { user } = await renderPlan(() => json(response({ itinerary: { start: '05:30', suggested_departure: '06:10' } })))
    await user.click(idea(/An early morning/))
    expect(await screen.findByRole('note')).toHaveTextContent('Leave at 06:10, not 05:30')
  })

  it('the latest plan is kept automatically; Save plan adds a named copy to My plans', async () => {
    const { user } = await renderPlan()
    await user.click(idea(/A family day/))
    await screen.findByRole('region', { name: 'Your plan' })
    expect(screen.getByText('Your latest plan is kept on this device. Press Save plan to keep a named copy.')).toBeInTheDocument()
    expect(readPlanSession()?.result?.itinerary.stops).toHaveLength(2)
    expect(listSaved()).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Save plan' }))
    expect(await screen.findByRole('link', { name: 'Saved' })).toHaveAttribute('href', `/saved/${listSaved()[0].id}`)
    expect(listSaved()[0].request.interests).toEqual(['family', 'park', 'nature'])
    expect(listSaved()[0].name).toBe('A family day')
    expect(screen.getByRole('status')).toHaveTextContent('Saved a copy to My plans as "A family day".')
  })

  it('a new page restores the latest plan from localStorage without saving it to My plans', async () => {
    const { user } = await renderPlan()
    await user.click(idea(/A family day/))
    await screen.findByRole('region', { name: 'Your plan' })
    cleanup()
    sessionStorage.clear() // a closed tab loses its sessionStorage; the plan must not depend on it
    await renderPlan()
    expect(await screen.findByRole('link', { name: 'Fixture Garden' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save plan' })).toBeInTheDocument()
    expect(listSaved()).toEqual([])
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

/* ---------- use my location ---------- */

describe('use my location', () => {
  // A fictional position near Fixture Town's centre; its digits must never leave the page.
  const NEAR = { latitude: 22.81234, longitude: 86.16789 }
  type Answer = { ok: typeof NEAR } | { code: 1 | 2 | 3 }
  function fakeGeo(answer: Answer) {
    const geo = {
      getCurrentPosition: vi.fn((ok: PositionCallback, fail: PositionErrorCallback) => {
        if ('ok' in answer) ok({ coords: answer.ok } as GeolocationPosition)
        else fail({ code: answer.code, message: 'x' } as GeolocationPositionError)
      }),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    }
    Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true })
    return geo
  }
  afterEach(() => {
    delete (navigator as { geolocation?: unknown }).geolocation
  })

  /** A trip idea fills group and interests (and builds); then Edit plan opens the sheet (mobile layout in tests). */
  async function openSheet(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('button', { name: /A family day/ }))
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    return screen.getByRole('dialog', { name: 'Your day' })
  }

  it('never asks on its own; one click asks once, sets the nearest area and shows the dot', async () => {
    const geo = fakeGeo({ ok: NEAR })
    const { user } = await renderPlan()
    expect(geo.getCurrentPosition).not.toHaveBeenCalled()
    const dialog = await openSheet(user)
    expect(within(dialog).getByText('Location works only on secure pages (HTTPS or localhost).')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Use my location' }))
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(geo.watchPosition).not.toHaveBeenCalled()
    expect(within(dialog).getByLabelText('Start and end in')).toHaveValue('Fixture Town')
    expect(within(dialog).getByText('Nearest area: Fixture Town. Your location stays on your device.')).toBeInTheDocument()

    const map = screen.getByRole('region', { name: 'Map of your plan' })
    expect(map.querySelector('.js-here')).not.toBeNull()
    await user.click(within(map).getByRole('button', { name: 'Remove my location' }))
    expect(map.querySelector('.js-here')).toBeNull()
    expect(within(map).queryByText('You are here')).toBeNull()
    expect(within(dialog).getByLabelText('Start and end in')).toHaveValue('Fixture Town') // the zone stays
  })

  it('outside Jamshedpur: says so and changes nothing', async () => {
    fakeGeo({ ok: { latitude: 23.34, longitude: 85.31 } })
    const { user } = await renderPlan()
    const dialog = await openSheet(user)
    await user.click(within(dialog).getByRole('button', { name: 'Use my location' }))
    expect(within(dialog).getByText('You seem to be outside Jamshedpur. Pick a start area from the list.')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Start and end in')).toHaveValue('Tatanagar Station')
    expect(document.querySelector('.js-here')).toBeNull()
  })

  it.each([
    [1, 'Location permission was refused. Pick a start area from the list.'],
    [2, 'Your position could not be found right now. Pick a start area from the list.'],
    [3, 'Finding your position took too long. Try again, or pick a start area from the list.'],
  ] as const)('error code %i gives a plain message and the form keeps working', async (code, message) => {
    fakeGeo({ code })
    const { user, fetch } = await renderPlan()
    const dialog = await openSheet(user)
    await user.click(within(dialog).getByRole('button', { name: 'Use my location' }))
    expect(within(dialog).getByText(message)).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Start and end in')).toHaveValue('Tatanagar Station')
    await user.click(within(dialog).getByRole('button', { name: 'Build my day' }))
    expect(itineraryCalls(fetch)).toHaveLength(2)
  })

  it('without the Geolocation API it says so instead of failing', async () => {
    const { user } = await renderPlan()
    const dialog = await openSheet(user)
    await user.click(within(dialog).getByRole('button', { name: 'Use my location' }))
    expect(within(dialog).getByText('This browser cannot share a location here. Pick a start area from the list.')).toBeInTheDocument()
  })

  it('the position never reaches the network or storage; only the zone name does', async () => {
    fakeGeo({ ok: NEAR })
    const { user, fetch } = await renderPlan()
    const dialog = await openSheet(user)
    await user.click(within(dialog).getByRole('button', { name: 'Use my location' }))
    await user.click(within(dialog).getByRole('button', { name: 'Build my day' }))
    await screen.findByRole('region', { name: /^Your plan$/ })

    const sent = fetch.mock.calls.map(([url, init]) => `${String(url)} ${String(init?.body ?? '')}`).join('\n')
    const stored = Object.keys(localStorage).map((k) => `${k}=${localStorage.getItem(k)}`).join('\n')
    for (const digits of ['22.81234', '86.16789', '22.812', '86.167']) {
      expect(sent).not.toContain(digits)
      expect(stored).not.toContain(digits)
    }
    expect(JSON.parse(String(itineraryCalls(fetch).at(-1)?.[1]?.body)).start_zone).toBe('Fixture Town')
  })
})

/* ---------- saved plans ---------- */

describe('saved plans', () => {
  const req: ItineraryRequest = { date: '2026-12-19', start_time: '09:00', end_time: '18:00', start_zone: 'Tatanagar Station', group: ['kids'], interests: ['park'] }

  it('keeps up to 20, newest first, and refuses the 21st instead of dropping one', () => {
    for (let i = 0; i < 20; i++) expect(savePlan({ ...req, start_time: `${String(i % 10).padStart(2, '0')}:0${i % 6}` }, response(), undefined, new Date(Date.UTC(2026, 11, 1, i))).ok).toBe(true)
    expect(savePlan(req, response())).toEqual({ ok: false, reason: 'full' })
    const saved = listSaved()
    expect(saved).toHaveLength(20)
    expect(saved[0].savedAt > saved[19].savedAt).toBe(true)
  })

  it('reads corrupt storage as empty', () => {
    localStorage.setItem(SAVED_KEY, '{not json')
    expect(listSaved()).toEqual([])
    localStorage.setItem(SAVED_KEY, JSON.stringify([{ id: 1 }]))
    expect(listSaved()).toEqual([])
  })

  it('lists saved plans under Saved and opens one', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'ok' }))
    const saved = savePlan(req, response())
    const user = userEvent.setup()
    renderApp('/saved')
    const link = await screen.findByRole('link', { name: /19 Dec 2026, from Tatanagar Station/ })
    expect(link).toHaveTextContent('2 stops')
    expect(screen.getByText('Fixture Garden → Fixture Tower')).toBeInTheDocument()
    await user.click(link)
    expect(await screen.findByRole('region', { name: 'Your plan' })).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: 'My plans' })).toHaveAttribute('href', '/saved')
    expect(saved.ok).toBe(true)
  })
})

/* ---------- form rules ---------- */

describe('form rules', () => {
  const zones = ZONES.map((z) => z.name)
  const good = { ...defaultForm(NOW, 'Tatanagar Station'), group: ['solo' as const], interests: ['food'] }

  it('accepts a good form and mirrors the API limits', () => {
    expect(validate(good, zones, NOW)).toEqual({})
    expect(validate({ ...good, max_stops: '0' }, zones, NOW).max_stops).toBeDefined()
    expect(validate({ ...good, max_stops: '9' }, zones, NOW).max_stops).toBeDefined()
    expect(validate({ ...good, max_stops: '2.5' }, zones, NOW).max_stops).toBeDefined()
    expect(validate({ ...good, date: '2026-02-30' }, zones, NOW).date).toBeDefined()
    expect(validate({ ...good, start_zone: 'Nowhere' }, zones, NOW).start_zone).toBeDefined()
    expect(validate({ ...good, start_time: '10:00', end_time: '10:00' }, zones, NOW).end_time).toBeDefined()
  })

  it('refuses a day before today in India time; today and tomorrow are fine', () => {
    // 02:30 UTC on the 19th is 08:00 on the 19th in India.
    expect(validate({ ...good, date: '2026-12-18' }, zones, NOW).date).toBe(PAST_DATE)
    expect(validate({ ...good, date: '2026-12-19' }, zones, NOW)).toEqual({})
    expect(validate({ ...good, date: '2026-12-20' }, zones, NOW)).toEqual({})
    // 20:00 UTC on the 18th is already 01:30 on the 19th in India, so the 18th has passed there.
    const lateUtc = new Date('2026-12-18T20:00:00Z')
    expect(validate({ ...good, date: '2026-12-18' }, zones, lateUtc).date).toBe(PAST_DATE)
    expect(validate({ ...good, date: '2026-12-19' }, zones, lateUtc)).toEqual({})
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

/* ---------- keep the plan for this tab ---------- */

describe('keep the plan for this tab', () => {
  const places = { place: vi.fn(async (id: string) => makePlace({ id, name: 'Fixture Garden' })) }

  /** /plan and /places/:id in one router, so the visitor can leave the plan and come back. */
  async function renderTrip(handler: Parameters<typeof server>[0] = () => json(response())) {
    const s = server(handler)
    const user = userEvent.setup()
    const router = createMemoryRouter(
      [
        { path: '/plan', element: <Plan client={s.client} now={NOW} /> },
        { path: '/places/:id', element: <PlaceDetail client={places} now={NOW} /> },
      ],
      { initialEntries: ['/plan'] },
    )
    render(<RouterProvider router={router} />)
    await screen.findByText(/from Tatanagar Station/)
    return { ...s, user, router }
  }

  async function buildAndOpenStop(user: ReturnType<typeof userEvent.setup>) {
    await fillAndBuild(user)
    await screen.findByRole('link', { name: 'Fixture Garden' })
    await user.click(screen.getByRole('link', { name: 'Fixture Garden' }))
    await screen.findByRole('link', { name: 'Back to my plan' })
  }

  it('restores the form and the plan after the place page and its Back to my plan link', async () => {
    const { user, fetch } = await renderTrip()
    await buildAndOpenStop(user)
    await user.click(screen.getByRole('link', { name: 'Back to my plan' }))
    expect(await screen.findByRole('link', { name: 'Fixture Garden' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fixture Tower' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    const dialog = screen.getByRole('dialog', { name: 'Your day' })
    expect(within(dialog).getByRole('button', { name: 'Kids' })).toHaveAttribute('aria-pressed', 'true')
    expect(itineraryCalls(fetch)).toHaveLength(1)
    expect(screen.getByRole('button', { name: /A family day/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/Showing: A family day/)).toBeInTheDocument()
  })

  it('restores the plan after the browser Back button', async () => {
    const { user, router } = await renderTrip()
    await buildAndOpenStop(user)
    await act(() => router.navigate(-1))
    expect(await screen.findByRole('link', { name: 'Fixture Tower' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'New plan' })).toBeInTheDocument()
  })

  it('New plan clears the form, the plan and the stored session', async () => {
    const { user } = await renderTrip()
    await fillAndBuild(user)
    await screen.findByRole('link', { name: 'Fixture Garden' })
    expect(readPlanSession()?.result).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'New plan' }))
    expect(screen.queryByRole('link', { name: 'Fixture Garden' })).toBeNull()
    expect(readPlanSession()?.result).toBeNull()
    expect(readPlanSession()?.form).toEqual(defaultForm(NOW, 'Tatanagar Station'))
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    expect(within(screen.getByRole('dialog', { name: 'Your day' })).getByRole('button', { name: 'Kids' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('keeps the chosen start zone but never the shared position or the dot', async () => {
    const NEAR = { latitude: 22.81234, longitude: 86.16789 }
    Object.defineProperty(navigator, 'geolocation', {
      value: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: NEAR } as GeolocationPosition) },
      configurable: true,
    })
    try {
      const { user, router } = await renderTrip()
      await user.click(screen.getByRole('button', { name: /A family day/ }))
      await user.click(screen.getByRole('button', { name: 'Edit plan' }))
      const dialog = screen.getByRole('dialog', { name: 'Your day' })
      await user.click(within(dialog).getByRole('button', { name: 'Use my location' }))
      await user.click(within(dialog).getByRole('button', { name: 'Build my day' }))
      await screen.findByRole('link', { name: 'Fixture Garden' })
      const raw = localStorage.getItem(SESSION_KEY) ?? ''
      expect(raw).toContain('Fixture Town')
      expect(raw).not.toMatch(/22\.81|86\.16|latitude|longitude/)
      await act(() => router.navigate('/places/fixture-garden'))
      await act(() => router.navigate('/plan'))
      await screen.findByRole('link', { name: 'Fixture Garden' })
      expect(screen.getByRole('region', { name: 'Map of your plan' }).querySelector('.js-here')).toBeNull()
      expect(screen.getByText(/from Fixture Town/)).toBeInTheDocument()
    } finally {
      delete (navigator as { geolocation?: unknown }).geolocation
    }
  })

  it('a failed rebuild keeps the last good plan in the session', async () => {
    let fail = false
    const { user } = await renderTrip(() => (fail ? json({ error: { code: 'boom', message: 'x' } }, 500) : json(response())))
    await fillAndBuild(user)
    await screen.findByRole('link', { name: 'Fixture Garden' })
    fail = true
    await user.click(screen.getByRole('button', { name: 'Edit plan' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Your day' })).getByRole('button', { name: 'Build my day' }))
    await screen.findByRole('alert')
    expect(readPlanSession()?.result?.itinerary.stops).toHaveLength(2)
  })

  it('still plans when storage throws, and stores nothing', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const { user, fetch } = await renderTrip()
    await fillAndBuild(user)
    expect(await screen.findByRole('link', { name: 'Fixture Garden' })).toBeInTheDocument()
    expect(itineraryCalls(fetch)).toHaveLength(1)
    expect(() => clearPlanSession()).not.toThrow()
  })

  it('ignores a corrupt or old stored session', async () => {
    for (const bad of ['{not json', JSON.stringify({ v: 2, form: {} }), JSON.stringify({ v: 1, form: { date: 3 } })]) {
      localStorage.setItem(SESSION_KEY, bad)
      expect(readPlanSession()).toBeNull()
    }
    await renderTrip()
    expect(screen.getByText(/from Tatanagar Station/)).toBeInTheDocument()
  })

  it('stores only the form fields, even if something else is passed in', () => {
    const form = { ...defaultForm(NOW, 'Fixture Town'), here: { lat: 22.81234, lng: 86.16789 } }
    writePlanSession({ form, result: null, request: null, savedId: null })
    expect(localStorage.getItem(SESSION_KEY)).not.toContain('22.81')
    expect(readPlanSession()?.form).toEqual(defaultForm(NOW, 'Fixture Town'))
  })

  it('shows Back to my plan only when the place was opened from a plan', async () => {
    renderWithRouter(<PlaceDetail client={places} now={NOW} />, { path: '/places/:id', at: '/places/fixture-garden' })
    await screen.findByRole('heading', { name: /Fixture Garden/ })
    expect(screen.queryByRole('link', { name: 'Back to my plan' })).toBeNull()
  })
})

describe('lunch stop', () => {
  const lunchDay = (lunch: Stop) =>
    json(
      response({
        itinerary: {
          stops: [
            stop({ id: 'fixture-garden', order: 1, lat: 22.8, lng: 86.18 }),
            lunch,
            stop({ id: 'fixture-tower', order: 3, arrive: '14:00', visit_start: '14:00', depart: '15:00', lat: 22.81, lng: 86.19 }),
          ],
          legs: [leg(), leg({ mode: 'none', mode_reason: 'lunch near where you are: no travel', minutes: { low: 0, high: 0 }, fare_inr: { low: 0, high: 0 } }), leg(), leg()],
        },
      }),
    )
  const freeSlot = stop({
    id: 'x', order: 2, kind: 'lunch', name: 'Lunch break', arrive: '10:30', visit_start: '12:30', depart: '13:15', visit_minutes: 45,
    area: null, zone: null, open_window: null, entry_fee_inr: null, access: null, verification: null, last_verified: null, verified_source: null,
    lat: null, lng: null,
  })
  const free = { ...freeSlot, id: null } as Stop

  it('shows the free slot as a lunch break with no venue, pin, number or travel line', async () => {
    const { user } = await renderPlan(() => lunchDay(free))
    await fillAndBuild(user)
    const plan = await screen.findByRole('region', { name: 'Your plan' })
    const card = within(plan).getByRole('heading', { name: 'Lunch break' }).closest('article') as HTMLElement
    expect(card).toHaveTextContent('12:30 – 13:15')
    expect(card).toHaveTextContent('45 min kept free to eat near Fixture Garden')
    expect(within(card).queryByRole('link')).toBeNull()
    expect(within(card).queryByText(/verified|Not yet checked/i)).toBeNull()
    expect(within(plan).queryByLabelText('Getting to Lunch break')).toBeNull()
    // Places are numbered 1 and 2 on the cards and on the map; the free slot has no number and no pin.
    expect(within(plan).getByRole('button', { name: 'Show stop 2, Fixture Tower, on the map' })).toBeInTheDocument()
    const map = await screen.findByRole('region', { name: 'Map of your plan' })
    expect(within(map).getByRole('button', { name: 'Stop 2: Fixture Tower' })).toBeInTheDocument()
    expect(within(map).queryByRole('button', { name: /Lunch break/ })).toBeNull()
    expect(within(map).queryByText(/Not on the map/)).toBeNull()
  })

  it('shows the free time before a free lunch from when the stop before ends, not from the day start', async () => {
    const early = (s: Stop) =>
      json(
        response({
          itinerary: {
            start: '08:00',
            stops: [
              stop({ id: 'fixture-garden', order: 1, arrive: '09:15', visit_start: '09:15', depart: '10:30', lat: 22.8, lng: 86.18 }),
              s,
              stop({ id: 'fixture-tower', order: 3, arrive: '14:00', visit_start: '14:00', depart: '15:00', lat: 22.81, lng: 86.19 }),
            ],
            legs: [leg(), leg({ mode: 'none', mode_reason: 'lunch near where you are: no travel', minutes: { low: 0, high: 0 }, fare_inr: { low: 0, high: 0 } }), leg(), leg()],
          },
        }),
      )
    const { user } = await renderPlan(() => early({ ...free, wait_minutes: 120 }))
    await fillAndBuild(user)
    const plan = await screen.findByRole('region', { name: 'Your plan' })
    const card = within(plan).getByRole('heading', { name: 'Lunch break' }).closest('article') as HTMLElement
    expect(card).toHaveTextContent('Free time 10:30–12:30 (2 h) before lunch.')
    expect(card).not.toHaveTextContent('08:00')
  })

  it('shows no free time line when lunch starts on arrival', async () => {
    const { user } = await renderPlan(() => lunchDay({ ...free, arrive: '12:30', wait_minutes: 0 }))
    await fillAndBuild(user)
    const plan = await screen.findByRole('region', { name: 'Your plan' })
    const card = within(plan).getByRole('heading', { name: 'Lunch break' }).closest('article') as HTMLElement
    expect(card).not.toHaveTextContent(/Free time \d/)  // the sr-only "Free time." label stays
  })

  it('shows lunch at a food place like any stop: pin, hours, verification and a lunch tag', async () => {
    const dosa = stop({
      id: 'fixture-dosa', order: 2, kind: 'lunch', arrive: '12:35', visit_start: '12:35', depart: '13:20', visit_minutes: 45,
      open_window: '11:00-22:00', verification: 'unverified', last_verified: null, lat: 22.805, lng: 86.185,
    })
    const { user } = await renderPlan(() => lunchDay(dosa))
    await fillAndBuild(user)
    const plan = await screen.findByRole('region', { name: 'Your plan' })
    const card = within(plan).getByRole('link', { name: 'Fixture Dosa' }).closest('article') as HTMLElement
    expect(card).toHaveTextContent('Lunch stop')
    expect(card).toHaveTextContent('45 min for lunch')
    expect(card).toHaveTextContent('Open 11:00–22:00')
    expect(within(card).getByText(/not yet checked|unverified/i)).toBeInTheDocument()
    const map = await screen.findByRole('region', { name: 'Map of your plan' })
    expect(within(map).getByRole('button', { name: 'Stop 2: Fixture Dosa' })).toBeInTheDocument()
    expect(within(map).getByRole('button', { name: 'Stop 3: Fixture Tower' })).toBeInTheDocument()
  })
})

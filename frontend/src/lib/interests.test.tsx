/// <reference types="node" />
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiBanner, WAKING_MESSAGE } from '../components/ApiBanner'
import { Plan } from '../pages/Plan'
import { renderWithRouter } from '../test/render'
import { media } from '../test/setup'
import { createApiClient, type Interest, reachability, UNREACHABLE, WAKE_DEFAULTS, waking } from './api'
import { INTERESTS, interestChips } from './planForm'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const ZONES = [{ name: 'Tatanagar Station', areas: ['Parsudih / Tatanagar'], centre: { lat: 22.77, lng: 86.2 } }]
// Saturday 19 Dec 2026, 08:00 IST.
const NOW = new Date('2026-12-19T02:30:00Z')

/** A fixture answer: sorted by count like the real endpoint, so a reorder in the page would show. */
const ANSWER: Interest[] = [
  { id: 'food', label: 'Food', places: 51 },
  { id: 'heritage', label: 'Heritage', places: 37 },
  { id: 'park', label: 'Parks', places: 22 },
  { id: 'sunrise', label: 'Sunrise', places: 6 },
  { id: 'museum', label: 'Museums', places: 0 },
]

afterEach(() => {
  cleanup()
  reachability.reset()
  waking.reset()
  vi.useRealTimers()
  media.wide = false
})

describe('fallback list matches core-api', () => {
  it('has the same ids and labels, in the same order, as ranking/interests.py', () => {
    const src = readFileSync(new URL('../../../services/core-api/ranking/interests.py', `file://${__filename}`), 'utf8')
    const block = src.slice(src.indexOf('INTERESTS = ('), src.indexOf('\n)\n', src.indexOf('INTERESTS = (')))
    const server = [...block.matchAll(/\("([^"]+)", "([^"]+)"\)/g)].map(([, id, label]) => ({ id, label }))
    expect(server).toHaveLength(14)
    expect(INTERESTS).toEqual(server)
  })
})

describe('interestChips', () => {
  it('with no answer shows every fallback chip, with no count', () => {
    expect(interestChips(null)).toEqual(INTERESTS.map((i) => ({ ...i, places: null })))
  })

  it('treats an empty answer like no answer', () => {
    expect(interestChips([])).toEqual(interestChips(null))
  })

  it('keeps the fallback order, drops words with no places, adds nothing new, and holds the counts', () => {
    const chips = interestChips([...ANSWER, { id: 'invented', label: 'Invented', places: 9 }])
    expect(chips.map((c) => c.id)).toEqual(['heritage', 'food', 'park', 'sunrise'])
    expect(chips.find((c) => c.id === 'food')?.places).toBe(51)
  })

  it('keeps a chip the visitor already selected even when the API drops it', () => {
    expect(interestChips(ANSWER, ['museum']).map((c) => c.id)).toEqual(['heritage', 'food', 'park', 'museum', 'sunrise'])
  })
})

describe('api.interests is quiet', () => {
  it('returns the answer', async () => {
    const api = createApiClient({ fetch: vi.fn(async () => json({ count: 1, interests: ANSWER.slice(0, 1) })) })
    expect((await api.interests()).interests).toEqual(ANSWER.slice(0, 1))
  })

  it('a network failure rejects without marking the server unreachable or waking, and is not retried', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('offline')
    })
    const api = createApiClient({ fetch, wake: WAKE_DEFAULTS })
    await expect(api.interests()).rejects.toMatchObject({ code: UNREACHABLE })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(reachability.get()).toBe(true)
    expect(waking.get()).toBe(false)
  })

  it('a slow answer times out with no waking note', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    )
    const api = createApiClient({ fetch: fetch as typeof globalThis.fetch, wake: WAKE_DEFAULTS })
    const call = api.interests()
    const settled = expect(call).rejects.toMatchObject({ code: UNREACHABLE })
    await vi.advanceTimersByTimeAsync(3_500)
    expect(waking.get()).toBe(false)
    await vi.advanceTimersByTimeAsync(600)
    await settled
    expect(reachability.get()).toBe(true)
    expect(waking.get()).toBe(false)
  })
})

/* ---------- the planner page ---------- */

function client(interests: () => Response | Promise<Response>) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), 'http://test').pathname
    if (path === '/api/zones') return json({ count: ZONES.length, zones: ZONES })
    if (path === '/api/interests') return interests()
    return json({ error: { code: 'not_found', message: 'nope' } }, 404)
  })
  return { client: createApiClient({ fetch: fetch as typeof globalThis.fetch }), fetch }
}

async function chips(interests: () => Response | Promise<Response>) {
  media.wide = true // the form shows in the left rail; on mobile it sits in a closed sheet
  const c = client(interests)
  renderWithRouter(
    <>
      <ApiBanner />
      <Plan client={c.client} now={NOW} />
    </>,
    { path: '/plan', at: '/plan' },
  )
  await screen.findByRole('group', { name: 'What you enjoy' })
  const group = () => screen.getByRole('group', { name: 'What you enjoy' })
  const labels = () => within(group()).getAllByRole('button').map((b) => b.textContent)
  return { ...c, labels }
}

const fallbackLabels = INTERESTS.map((i) => i.label)

describe('planner interest chips', () => {
  it('shows the built-in chips while loading, then drops words with no places and keeps the order', async () => {
    let answer!: (r: Response) => void
    const { labels } = await chips(() => new Promise((r) => (answer = r)))
    expect(labels()).toEqual(fallbackLabels)
    answer(json({ count: ANSWER.length, interests: ANSWER }))
    await waitFor(() => expect(labels()).toEqual(['Heritage', 'Food', 'Parks', 'Sunrise']))
  })

  it('keeps the built-in chips and shows no banner when the call fails', async () => {
    const { labels, fetch } = await chips(() => json({ error: { code: 'internal_error', message: 'boom' } }, 500))
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('/api/interests'))).toBe(true))
    await new Promise((r) => setTimeout(r, 20))
    expect(labels()).toEqual(fallbackLabels)
    expect(screen.queryByText(WAKING_MESSAGE)).toBeNull()
    expect(screen.queryByText(/server is not answering/)).toBeNull()
    expect(reachability.get()).toBe(true)
  })

  it('keeps the built-in chips when the server is unreachable', async () => {
    // Fails after zones has answered, so a banner it raised would not be cleared by the zones success.
    const { labels } = await chips(async () => {
      await new Promise((r) => setTimeout(r, 5))
      throw new TypeError('offline')
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(labels()).toEqual(fallbackLabels)
    expect(screen.queryByText(/server is not answering/)).toBeNull()
    expect(reachability.get()).toBe(true)
  })

  it('keeps the built-in chips when the answer is empty', async () => {
    const { labels } = await chips(() => json({ count: 0, interests: [] }))
    await new Promise((r) => setTimeout(r, 20))
    expect(labels()).toEqual(fallbackLabels)
  })
})

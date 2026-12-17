import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient, reachability, UNREACHABLE } from './api'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('api client', () => {
  afterEach(() => reachability.reset())

  it('builds the places query and returns typed data', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ count: 0, total: 0, limit: 20, offset: 0, places: [] }))
    const api = createApiClient({ fetch })
    const res = await api.places({ category: 'nature', kid_friendly: true, max_fee: 0, q: undefined })
    expect(res.total).toBe(0)
    expect(fetch.mock.calls[0][0]).toBe('/api/places?category=nature&kid_friendly=true&max_fee=0')
  })

  it('encodes ids and zone names', async () => {
    const fetch = vi.fn().mockImplementation(async () => json({}))
    const api = createApiClient({ fetch, baseUrl: 'http://x' })
    await api.place('a b/c')
    await api.travel('Tatanagar Station', 'Bistupur & Northern Town')
    expect(fetch.mock.calls[0][0]).toBe('http://x/api/places/a%20b%2Fc')
    expect(fetch.mock.calls[1][0]).toBe('http://x/api/travel?from_zone=Tatanagar+Station&to_zone=Bistupur+%26+Northern+Town')
  })

  it('posts the itinerary as JSON', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ itinerary: { stops: [] } }))
    const api = createApiClient({ fetch })
    const body = { date: '2026-12-19', start_time: '09:00', end_time: '18:00', start_zone: 'Tatanagar Station', group: ['couple' as const], interests: ['heritage'] }
    await api.itinerary(body)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/itinerary')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(JSON.parse(init.body)).toEqual(body)
  })

  it('turns the standard error shape into ApiError and stays reachable', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ error: { code: 'place_not_found', message: "No place with id 'x'" } }, 404))
    const err = await createApiClient({ fetch }).place('x').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code: 'place_not_found', status: 404, message: "No place with id 'x'" })
    expect(reachability.get()).toBe(true)
  })

  it('marks core-api unreachable on a network failure', async () => {
    const listener = vi.fn()
    const unsub = reachability.subscribe(listener)
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await createApiClient({ fetch }).zones().catch((e) => e)
    expect(err).toMatchObject({ code: UNREACHABLE, status: 0 })
    expect(reachability.get()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(1)
    unsub()
  })

  it('treats a 5xx without the error shape (dev proxy, gateway) as unreachable, then recovers', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 502 })).mockResolvedValueOnce(json({ count: 0, zones: [] }))
    const api = createApiClient({ fetch })
    await expect(api.zones()).rejects.toMatchObject({ code: UNREACHABLE })
    expect(reachability.get()).toBe(false)
    await api.zones()
    expect(reachability.get()).toBe(true)
  })

  it('a 500 with the error shape is a server error, not unreachable', async () => {
    const fetch = vi.fn().mockResolvedValue(json({ error: { code: 'internal_error', message: 'Something went wrong' } }, 500))
    await expect(createApiClient({ fetch }).zones()).rejects.toMatchObject({ code: 'internal_error', status: 500 })
    expect(reachability.get()).toBe(true)
  })

  it('rethrows aborts untouched', async () => {
    const abort = new DOMException('aborted', 'AbortError')
    const fetch = vi.fn().mockRejectedValue(abort)
    await expect(createApiClient({ fetch }).zones()).rejects.toBe(abort)
    expect(reachability.get()).toBe(true)
  })
})

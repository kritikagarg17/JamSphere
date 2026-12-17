import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, createApiClient, reachability, UNREACHABLE, WAKE_DEFAULTS, wakeServer, waking } from './api'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}
const down = () => Promise.reject(new TypeError('Failed to fetch'))
const client = (fetch: typeof globalThis.fetch) => createApiClient({ fetch, wake: WAKE_DEFAULTS })

describe('waking up on free hosting', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    reachability.reset()
    waking.reset()
  })

  it('shows waking after 3 s of a slow answer and clears when it arrives, without retrying', async () => {
    let answer!: (r: Response) => void
    const fetch = vi.fn(() => new Promise<Response>((r) => (answer = r)))
    const p = client(fetch).zones()
    await vi.advanceTimersByTimeAsync(2_900)
    expect(waking.get()).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(waking.get()).toBe(true)
    answer(json({ count: 0, zones: [] }))
    await expect(p).resolves.toEqual({ count: 0, zones: [] })
    expect(waking.get()).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('retries network errors with backoff, showing waking at once, until the server answers', async () => {
    const fetch = vi.fn().mockImplementationOnce(down).mockImplementationOnce(down).mockResolvedValue(json({ count: 0, zones: [] }))
    const p = client(fetch).zones()
    await vi.advanceTimersByTimeAsync(0)
    expect(waking.get()).toBe(true)
    expect(reachability.get()).toBe(true) // waking, not "down"
    await vi.advanceTimersByTimeAsync(1_000)
    expect(fetch).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(2_000)
    await expect(p).resolves.toEqual({ count: 0, zones: [] })
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(waking.get()).toBe(false)
  })

  it.each([502, 503, 504])('retries HTTP %i', async (status) => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response('<html>waking</html>', { status })).mockResolvedValue(json({ count: 0, zones: [] }))
    const p = client(fetch).zones()
    await vi.advanceTimersByTimeAsync(1_000)
    await expect(p).resolves.toEqual({ count: 0, zones: [] })
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it.each([
    [400, { error: { code: 'invalid_parameter', message: 'bad date' } }, 'invalid_parameter'],
    [404, { error: { code: 'place_not_found', message: 'nope' } }, 'place_not_found'],
    [429, { error: { code: 'too_many_requests', message: 'slow down' } }, 'too_many_requests'],
    [500, { error: { code: 'internal_error', message: 'Something went wrong' } }, 'internal_error'],
    [500, null, UNREACHABLE],
    [501, null, UNREACHABLE],
  ])('never retries HTTP %i', async (status, body, code) => {
    const fetch = vi.fn().mockResolvedValue(new Response(body ? JSON.stringify(body) : '', { status }))
    const p = client(fetch).zones()
    const settled = expect(p).rejects.toMatchObject({ code, status })
    await vi.advanceTimersByTimeAsync(60_000)
    await settled
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(waking.get()).toBe(false)
  })

  it('gives up after 90 s with the normal unreachable error', async () => {
    const fetch = vi.fn(down)
    const p = client(fetch).zones()
    const settled = expect(p).rejects.toMatchObject({ code: UNREACHABLE })
    await vi.advanceTimersByTimeAsync(87_000)
    expect(waking.get()).toBe(true)
    expect(reachability.get()).toBe(true)
    await vi.advanceTimersByTimeAsync(3_000) // last try at 88 s, about 2 s before the budget ends
    await settled
    expect(waking.get()).toBe(false)
    expect(reachability.get()).toBe(false)
    // tries at 0, 1, 3, 7, 15, 30, 45, 60, 75 and 88 s
    expect(fetch).toHaveBeenCalledTimes(10)
  })

  it('cuts off a request that hangs past the 90 s budget', async () => {
    const fetch = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
    }))
    const p = client(fetch).zones()
    const settled = expect(p).rejects.toBeInstanceOf(ApiError)
    await vi.advanceTimersByTimeAsync(90_000)
    await settled
    await expect(p).rejects.toMatchObject({ code: UNREACHABLE })
    expect(waking.get()).toBe(false)
  })

  it('a visitor abort stops retrying at once and is rethrown untouched', async () => {
    const fetch = vi.fn(down)
    const ctl = new AbortController()
    const p = client(fetch).zones(ctl.signal)
    const settled = expect(p).rejects.toMatchObject({ name: 'AbortError' })
    await vi.advanceTimersByTimeAsync(500)
    ctl.abort()
    await settled
    await vi.advanceTimersByTimeAsync(30_000)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(waking.get()).toBe(false)
  })

  it('a client without wake options keeps the old single-try behaviour', async () => {
    const fetch = vi.fn(down)
    await expect(createApiClient({ fetch }).zones()).rejects.toMatchObject({ code: UNREACHABLE })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(waking.get()).toBe(false)
  })

  it('wakeServer fires one GET /health and swallows failures', async () => {
    const fetch = vi.fn(down)
    wakeServer(fetch, 'https://api.example')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledWith('https://api.example/health', expect.anything())
    expect(waking.get()).toBe(false)
    expect(reachability.get()).toBe(true)
  })
})

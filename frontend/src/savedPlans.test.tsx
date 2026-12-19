/// <reference types="node" />
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createApiClient, type ItineraryRequest, type ItineraryResponse } from './lib/api'
import { cleanResponse } from './lib/planSchema'
import { LEGACY_SESSION_KEY, migrateStorage, readPlanSession, SESSION_KEY } from './lib/planSession'
import { parseJson } from './lib/safeJson'
import {
  cleanName,
  deletePlan,
  LEGACY_SAVED_KEY,
  listSaved,
  MAX_PLAN_CHARS,
  renamePlan,
  SAVED_KEY,
  savePlan,
} from './lib/savedPlans'
import { codeFromHash, decodePlan, encodePlan, MAX_SHARE_STOPS, planFile, readPlanFile, shareUrl } from './lib/share'
import { SharedPlanPage } from './pages/SharedPlan'
import { renderApp, renderWithRouter } from './test/render'

/* ---------- fixtures (fictional places) ---------- */

const REQ: ItineraryRequest = {
  date: '2026-12-19', start_time: '09:00', end_time: '18:00', start_zone: 'Fixture Town', group: ['kids', 'seniors'], interests: ['park', 'heritage'],
}

function resp(stops = [['fixture-garden', '09:30', '10:30'], ['fixture-tower', '11:00', '11:45']], name = (id: string) => id): ItineraryResponse {
  return {
    itinerary: {
      date: '2026-12-19', weekday: 'sat', start: '09:00', end: '18:00', start_zone: 'Fixture Town', end_zone: 'Fixture Town', group: ['kids', 'seniors'],
      stops: stops.map(([id, start, end], i) => ({
        order: i + 1, id, name: name(id), area: 'Fixture Area', zone: 'Fixture Town', arrive: start, visit_start: start, depart: end,
        wait_minutes: 0, visit_minutes: 60, open_window: '09:00-17:00', entry_fee_inr: 20, access: 'regular' as const,
        verification: 'spot-checked' as const, last_verified: '2026-12-01', verified_source: 'fixture', lat: 22.8, lng: 86.2,
      })),
      legs: [...stops, null].map(() => ({
        from: 'A', to: 'B', mode: 'reserved_auto', mode_reason: null, minutes: { low: 10, high: 15 }, fare_inr: { low: 60, high: 90 },
        fare_note: null, same_zone: false, verification: 'sourced',
      })),
      suggested_departure: '09:00', finish: '12:00', total_fare_inr: { low: 120, high: 180 }, travel_minutes_high: 30,
    },
    dropped: [], filtered_counts: {}, source: 'shared', fallback_reason: null, note: 'Approximate.', notes: [],
    verification_mix: { unverified: 0, 'spot-checked': 2, visited: 0 },
  }
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

function b64(text: string) {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const payload = (over: Record<string, unknown> = {}) =>
  b64(JSON.stringify({ v: 1, d: '2026-12-19', t: '0900-1800', z: 'Fixture Town', g: 'ks', i: ['park'], p: ['fixture-garden@0930'], ...over }))

/* ---------- safe parsing ---------- */

describe('safe parsing', () => {
  it('drops __proto__ and constructor keys and never pollutes Object.prototype', () => {
    const parsed = parseJson('{"__proto__":{"polluted":true},"a":{"constructor":{"prototype":{"x":1}},"b":1}}', 1000) as Record<string, unknown>
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect(Object.keys(parsed)).toEqual(['a'])
    expect(parsed.a).toEqual({ b: 1 })
  })

  it('refuses input over the size limit before parsing', () => {
    expect(() => parseJson('[' + '1,'.repeat(100) + '1]', 50)).toThrow('too large')
  })

  it('rebuilds a response from known fields only and rejects wrong types', () => {
    const r = resp() as unknown as Record<string, unknown>
    const tampered = { ...r, admin: true, itinerary: { ...(r.itinerary as object), extra: '<b>x</b>' } }
    const clean = cleanResponse(tampered)!
    expect(clean).not.toHaveProperty('admin')
    expect(clean.itinerary).not.toHaveProperty('extra')
    expect(cleanResponse({ ...r, itinerary: { ...(r.itinerary as object), stops: 'nope' } })).toBeNull()
    const badStop = resp()
    ;(badStop.itinerary.stops[0] as unknown as Record<string, unknown>).id = 'javascript:alert(1)'
    expect(cleanResponse(badStop)).toBeNull()
  })

  it('cleans plan names', () => {
    expect(cleanName('  Day\u0000 one\n\n trip  ')).toBe('Day one trip')
    expect(cleanName('   ')).toBeNull()
    expect(cleanName('x'.repeat(500))).toHaveLength(60)
    expect(cleanName(42)).toBeNull()
  })
})

/* ---------- saved plans store ---------- */

describe('why this stop in stored plans', () => {
  const base = () => JSON.parse(JSON.stringify(resp()))

  it('keeps a valid reason and its source', () => {
    const r = base()
    r.itinerary.stops[0].why = { text: 'Matches park; confirm hours before you go. 8–15 min by cab.', source: 'ai' }
    r.why_fallback = 'cap'
    const clean = cleanResponse(r)!
    expect(clean.itinerary.stops[0].why).toEqual({ text: 'Matches park; confirm hours before you go. 8–15 min by cab.', source: 'ai' })
    expect(clean.why_fallback).toBe('cap')
  })

  it('reads plans saved before reasons existed, and drops malformed reasons without losing the plan', () => {
    const old = base()
    for (const s of old.itinerary.stops) delete s.why
    delete old.why_fallback
    const clean = cleanResponse(old)!
    expect(clean).not.toBeNull()
    expect(clean.itinerary.stops.every((s) => s.why === undefined)).toBe(true)
    const bad = base()
    bad.itinerary.stops[0].why = { text: 'x', source: 'oracle' }
    expect(cleanResponse(bad)!.itinerary.stops[0].why).toBeUndefined()
  })
})

describe('saved plans store', () => {
  it('saves, renames and deletes', () => {
    const saved = savePlan(REQ, resp(), 'Saturday with Nani')
    expect(saved.ok).toBe(true)
    const id = saved.ok ? saved.plan.id : ''
    expect(listSaved()[0].name).toBe('Saturday with Nani')
    expect(renamePlan(id, '  Lake day ')).toBe(true)
    expect(listSaved()[0].name).toBe('Lake day')
    expect(renamePlan(id, '   ')).toBe(false)
    expect(renamePlan('missing', 'x')).toBe(false)
    expect(deletePlan(id)).toBe(true)
    expect(listSaved()).toEqual([])
  })

  it('refuses a plan over 64 KB', () => {
    const big = resp(Array.from({ length: 30 }, (_, i) => [`fixture-${i}`, '09:30', '10:30']), () => 'n'.repeat(120))
    big.dropped = Array.from({ length: 200 }, (_, i) => ({ id: `drop-${i}`, name: 'd'.repeat(120), reason: 'closed', detail: 'x'.repeat(300) }))
    expect(JSON.stringify(big).length).toBeGreaterThan(MAX_PLAN_CHARS)
    expect(savePlan(REQ, big)).toEqual({ ok: false, reason: 'too_large' })
  })

  it('reports blocked storage instead of throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(savePlan(REQ, resp())).toEqual({ ok: false, reason: 'storage' })
    expect(listSaved()).toEqual([])
    expect(renamePlan('x', 'y')).toBe(false)
    expect(deletePlan('x')).toBe(false)
    expect(() => migrateStorage()).not.toThrow()
  })

  it('reports a full quota instead of throwing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(savePlan(REQ, resp())).toEqual({ ok: false, reason: 'too_large' })
  })

  it('skips corrupt, tampered and duplicate entries', () => {
    const good = savePlan(REQ, resp())
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY)!)
    localStorage.setItem(SAVED_KEY, JSON.stringify([raw[0], raw[0], { ...raw[0], id: 'x2', request: { ...raw[0].request, group: ['admins'] } }, 7, null]))
    expect(listSaved().map((p) => p.id)).toEqual([good.ok ? good.plan.id : ''])
    localStorage.setItem(SAVED_KEY, 'x'.repeat(3 * 1024 * 1024))
    expect(listSaved()).toEqual([])
  })
})

/* ---------- migration ---------- */

describe('migration from v1 storage', () => {
  const form = { date: '2026-12-19', start_time: '09:00', end_time: '18:00', start_zone: 'Fixture Town', group: ['kids'], interests: ['park'], max_stops: '4' }

  it('moves the per-tab draft from sessionStorage to localStorage once', () => {
    sessionStorage.setItem(LEGACY_SESSION_KEY, JSON.stringify({ v: 1, form, result: resp(), saved: true, idea: null }))
    migrateStorage()
    expect(sessionStorage.getItem(LEGACY_SESSION_KEY)).toBeNull()
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull()
    const draft = readPlanSession()!
    expect(draft.form.start_zone).toBe('Fixture Town')
    expect(draft.result?.itinerary.stops).toHaveLength(2)
    migrateStorage() // again: nothing left to move, nothing breaks
    expect(readPlanSession()?.form.start_zone).toBe('Fixture Town')
  })

  it('keeps a newer localStorage draft over an old session one', () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ v: 1, form: { ...form, start_zone: 'Newer Zone' } }))
    sessionStorage.setItem(LEGACY_SESSION_KEY, JSON.stringify({ v: 1, form }))
    migrateStorage()
    expect(readPlanSession()?.form.start_zone).toBe('Newer Zone')
  })

  it('moves v1 saved plans into the v2 list and removes the old key', () => {
    const v1 = [
      { id: 'mabc-12345', savedAt: '2026-12-01T10:00:00.000Z', request: REQ, response: resp() },
      { id: 'mabd-12345', savedAt: '2026-12-02T10:00:00.000Z', request: REQ, response: resp() },
      { id: 'broken' },
    ]
    localStorage.setItem(LEGACY_SAVED_KEY, JSON.stringify(v1))
    migrateStorage()
    expect(localStorage.getItem(LEGACY_SAVED_KEY)).toBeNull()
    const list = listSaved()
    expect(list.map((p) => p.id)).toEqual(['mabd-12345', 'mabc-12345'])
    expect(list[0].name).toBe('19 Dec 2026, from Fixture Town')
  })

  it('drops a corrupt legacy draft', () => {
    sessionStorage.setItem(LEGACY_SESSION_KEY, '{"v":1,"form":{"date":3}}')
    migrateStorage()
    expect(readPlanSession()).toBeNull()
    expect(sessionStorage.getItem(LEGACY_SESSION_KEY)).toBeNull()
  })
})

/* ---------- share codes ---------- */

describe('share links', () => {
  it('round-trips ids, order, times, group and interests', () => {
    const code = encodePlan(REQ, resp())
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(code.length).toBeLessThan(300)
    const d = decodePlan(code)
    expect(d).toEqual({
      ok: true,
      plan: { request: { ...REQ }, stops: [{ id: 'fixture-garden', time: '09:30' }, { id: 'fixture-tower', time: '11:00' }] },
    })
    expect(shareUrl(code, 'https://example.org')).toBe(`https://example.org/share#p=${code}`)
    expect(codeFromHash(`#p=${code}`)).toBe(code)
  })

  it('carries no names, fares or text', () => {
    const text = atob(encodePlan(REQ, resp(undefined, () => 'Secret Name')).replace(/-/g, '+').replace(/_/g, '/'))
    expect(text).not.toMatch(/Secret|fare|Fixture Area|sourced/)
  })

  it.each([
    ['empty', '', 'missing'],
    ['not base64', '!!!***', 'malformed'],
    ['base64 of junk', b64('not json'), 'malformed'],
    ['wrong version', payload({ v: 2 }), 'malformed'],
    ['bad date', payload({ d: '2026-02-30' }), 'malformed'],
    ['end before start', payload({ t: '1800-0900' }), 'malformed'],
    ['bad hours', payload({ t: '2500-2600' }), 'malformed'],
    ['unknown group letter', payload({ g: 'kx' }), 'malformed'],
    ['repeated group', payload({ g: 'kk' }), 'malformed'],
    ['no group', payload({ g: '' }), 'malformed'],
    ['html in interests', payload({ i: ['<img src=x onerror=alert(1)>'] }), 'malformed'],
    ['html in an id', payload({ p: ['<script>@0930'] }), 'malformed'],
    ['path in an id', payload({ p: ['../../admin@0930'] }), 'malformed'],
    ['repeated stop', payload({ p: ['a@0930', 'a@1030'] }), 'malformed'],
    ['no stops', payload({ p: [] }), 'malformed'],
    ['stops not a list', payload({ p: 'a@0930' }), 'malformed'],
    ['zone too long', payload({ z: 'z'.repeat(81) }), 'malformed'],
    ['too many stops', payload({ p: Array.from({ length: MAX_SHARE_STOPS + 1 }, (_, i) => `p${i}@0930`) }), 'too_many'],
    ['too long', 'A'.repeat(5000), 'too_large'],
    ['prototype key', b64('{"__proto__":{"v":1},"v":1}'), 'malformed'],
  ])('rejects %s', (_label, code, error) => {
    expect(decodePlan(code)).toEqual({ ok: false, error })
    expect(({} as Record<string, unknown>).v).toBeUndefined()
  })

  it('accepts exactly 30 stops', () => {
    const d = decodePlan(payload({ p: Array.from({ length: 30 }, (_, i) => `p${i}@0930`) }))
    expect(d.ok && d.plan.stops).toHaveLength(30)
  })
})

/* ---------- plan files ---------- */

describe('plan files', () => {
  it('reads back what it wrote', () => {
    const r = readPlanFile(planFile('Lake day', REQ, resp()))
    expect(r).toEqual({ ok: true, name: 'Lake day', code: encodePlan(REQ, resp()) })
  })

  it.each([
    ['not json', '{oops'],
    ['wrong format', JSON.stringify({ format: 'other', version: 1, share: payload() })],
    ['wrong version', JSON.stringify({ format: 'jamsphere-plan', version: 9, share: payload() })],
    ['broken code', JSON.stringify({ format: 'jamsphere-plan', version: 1, share: '!!' })],
    ['too large', ' '.repeat(70 * 1024)],
  ])('refuses %s', (_label, text) => {
    expect(readPlanFile(text).ok).toBe(false)
  })
})

/* ---------- pages ---------- */

function api(handler: (body: ItineraryRequest) => Response) {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://test')
    if (url.pathname === '/api/itinerary') return handler(JSON.parse(String(init?.body)))
    return json({ status: 'ok' })
  })
  return { client: createApiClient({ fetch: fetch as typeof globalThis.fetch }), fetch }
}

function renderShared(hash: string, handler: (body: ItineraryRequest) => Response = () => json(resp())) {
  const s = api(handler)
  renderWithRouter(<SharedPlanPage client={s.client} />, { path: '/share', at: `/share${hash}` })
  return s
}

describe('shared plan page', () => {
  it('re-times the link through the server and shows only what the server returned', async () => {
    const code = encodePlan(REQ, resp())
    const { fetch } = renderShared(`#p=${code}`, () => json(resp([['fixture-garden', '09:45', '10:45']], () => 'Fixture Garden')))
    expect(await screen.findByRole('link', { name: 'Fixture Garden' })).toBeInTheDocument()
    const sent = JSON.parse(String(fetch.mock.calls.find(([u]) => String(u).includes('itinerary'))![1]!.body))
    expect(sent).toEqual({ ...REQ, place_ids: ['fixture-garden', 'fixture-tower'] })
    expect(screen.getByText(/Some times changed from the link/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save plan' })).toBeInTheDocument()
  })

  it('shows a plain message for a broken link and never calls the server', async () => {
    const { fetch } = renderShared('#p=%%%broken')
    expect(await screen.findByRole('alert')).toHaveTextContent('This plan link is broken or incomplete')
    expect(fetch).not.toHaveBeenCalled()
  })

  it('shows a plain message for a link with no plan', async () => {
    renderShared('')
    expect(await screen.findByRole('alert')).toHaveTextContent('This link has no plan in it')
  })

  it('refuses more than 30 stops', async () => {
    renderShared(`#p=${payload({ p: Array.from({ length: 31 }, (_, i) => `p${i}@0930`) })}`)
    expect(await screen.findByRole('alert')).toHaveTextContent('more than 30 stops')
  })

  it('renders hostile text from the server as text, never as HTML', async () => {
    renderShared(`#p=${payload()}`, () => json(resp([['fixture-garden', '09:30', '10:30']], () => '<img src=x onerror="window.hacked=1">')))
    const link = await screen.findByRole('link', { name: '<img src=x onerror="window.hacked=1">' })
    expect(link.querySelector('img')).toBeNull()
    expect((window as unknown as { hacked?: number }).hacked).toBeUndefined()
  })

  it('a 400 from the server reads as a broken link', async () => {
    renderShared(`#p=${payload()}`, () => json({ error: { code: 'invalid_parameter', message: 'x' } }, 400))
    expect(await screen.findByRole('alert')).toHaveTextContent('broken or incomplete')
  })

  it('a server answer of the wrong shape is not shown', async () => {
    renderShared(`#p=${payload()}`, () => json({ itinerary: { stops: [{ id: 'x' }] } }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong')
  })

  it('works when storage is blocked: the plan shows, Save explains why it cannot', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const user = userEvent.setup()
    renderShared(`#p=${payload()}`)
    await screen.findByRole('region', { name: 'Your plan' })
    await user.click(screen.getByRole('button', { name: 'Save plan' }))
    expect(screen.getByRole('alert')).toHaveTextContent('not letting JamSphere store anything')
  })
})

describe('My plans page', () => {
  it('renames and deletes a plan', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'ok' }))
    savePlan(REQ, resp(), 'Old name')
    const user = userEvent.setup()
    renderApp('/saved')
    await user.click(await screen.findByRole('button', { name: 'Rename Old name' }))
    const field = screen.getByRole('textbox', { name: 'Plan name' })
    await user.clear(field)
    await user.type(field, 'Jubilee Park morning')
    await user.click(screen.getByRole('button', { name: 'Save name' }))
    expect(await screen.findByText('Jubilee Park morning')).toBeInTheDocument()
    expect(screen.getByText(/2 stops/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete Jubilee Park morning' }))
    await user.click(within(screen.getByRole('group', { name: 'Confirm delete' })).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Nothing saved yet')).toBeInTheDocument()
    expect(listSaved()).toEqual([])
  })

  it('says so when storage is blocked', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'ok' }))
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    renderApp('/saved')
    expect(await screen.findByRole('alert')).toHaveTextContent('plans cannot be saved here')
  })

  it('imports a plan file into the shared plan page', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) =>
      String(input).includes('/api/itinerary') ? json(resp([['fixture-garden', '09:30', '10:30']], () => 'Fixture Garden')) : json({ status: 'ok' }),
    )
    const user = userEvent.setup({ applyAccept: false })
    const { router } = renderApp('/saved')
    const input = document.querySelector('input[type=file]') as HTMLInputElement
    await user.upload(input, new File([planFile('Lake day', REQ, resp())], 'plan.json', { type: 'application/json' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/share'))
    expect(await screen.findByRole('heading', { name: 'Lake day' })).toBeInTheDocument()
  })

  it('refuses a file that is not a plan', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'ok' }))
    const user = userEvent.setup({ applyAccept: false })
    renderApp('/saved')
    const input = document.querySelector('input[type=file]') as HTMLInputElement
    await user.upload(input, new File(['{"hello":1}'], 'x.json', { type: 'application/json' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('not a JamSphere plan')
  })
})

describe('lunch in saved and shared plans', () => {
  const withLunch = (): ItineraryResponse => {
    const r = resp([['fixture-garden', '09:30', '12:00'], ['fixture-dosa', '12:30', '13:15'], ['fixture-tower', '13:30', '14:30']])
    r.itinerary.stops[1] = { ...r.itinerary.stops[1], kind: 'lunch' }
    const free = { ...r.itinerary.stops[0], order: 4, kind: 'lunch' as const, id: null, name: 'Lunch break', zone: null, area: null,
      arrive: '14:30', visit_start: '14:30', depart: '15:15', visit_minutes: 45, open_window: null, entry_fee_inr: null, access: null,
      verification: null, last_verified: null, verified_source: null, lat: null, lng: null }
    return { ...r, itinerary: { ...r.itinerary, stops: [...r.itinerary.stops, free] } }
  }

  it('a share link carries place ids only: a lunch place travels, the free slot does not', () => {
    const d = decodePlan(encodePlan(REQ, withLunch()))
    expect(d.ok && d.plan.stops.map((s) => s.id)).toEqual(['fixture-garden', 'fixture-dosa', 'fixture-tower'])
  })

  it('stored plans keep lunch stops, and plans saved before lunch existed read as visits', () => {
    const clean = cleanResponse(JSON.parse(JSON.stringify(withLunch())))!
    expect(clean.itinerary.stops.map((s) => [s.kind, s.id])).toEqual([
      ['visit', 'fixture-garden'], ['lunch', 'fixture-dosa'], ['visit', 'fixture-tower'], ['lunch', null],
    ])
    expect(clean.itinerary.stops[3].name).toBe('Lunch break')
    expect(clean.verification_mix['spot-checked']).toBe(3)
    const old = cleanResponse(JSON.parse(JSON.stringify(resp())))!
    expect(old.itinerary.stops.every((s) => s.kind === 'visit')).toBe(true)
    // A place-less stop is only accepted as the free lunch slot.
    const bad = JSON.parse(JSON.stringify(resp()))
    bad.itinerary.stops[0].id = null
    expect(cleanResponse(bad)).toBeNull()
  })

  it('My plans counts visits, not lunch', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ status: 'ok' }))
    savePlan(REQ, withLunch(), 'Lunch day')
    renderApp('/saved')
    expect(await screen.findByText(/· 2 stops$/)).toBeInTheDocument()
  })
})

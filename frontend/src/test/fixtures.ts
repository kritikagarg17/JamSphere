import type { Chapter, Place, SitePhoto } from '../lib/api'

const week = (...slots: string[]) => Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, slots]))

/** Fictional test place; values are fixtures, not real data. */
export function makePlace(over: Partial<Place> & { id: string }): Place {
  return {
    name: over.id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    category: ['nature'], tags: [], description: 'A fixture place.', lat: 22.8, lng: 86.2, area: 'Fixture Area',
    opening_hours: week('09:00-17:00'), access: 'regular', closed_days: [], avg_visit_minutes: 60, entry_fee_inr: 0,
    best_season: ['dec'], avoid_season: [], kid_friendly: true, senior_friendly: true, walking_effort: 'low',
    needs_cab: false, local_favorite: false, hidden_gem: false, iconic: false, visitor_tip: null,
    last_verified: null, verified_source: null, verification: 'unverified', photos: [], story: null,
    ...over,
  }
}

export { week }

/**
 * A fetch stub that serves /health, /api/places (q and category, naive) and /api/places/:id from a list,
 * plus /api/site-photos and /api/story when those are given.
 */
export function fakeServer(places: Place[], extra: { sitePhotos?: SitePhoto[]; chapters?: Chapter[] } = {}) {
  return async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://test')
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
    if (url.pathname === '/health') return json({ status: 'ok' })
    if (url.pathname === '/api/site-photos' && extra.sitePhotos) return json({ count: extra.sitePhotos.length, photos: extra.sitePhotos })
    if (url.pathname === '/api/story' && extra.chapters) return json({ count: extra.chapters.length, chapters: extra.chapters })
    if (url.pathname === '/api/places') {
      const q = url.searchParams.get('q')?.toLowerCase()
      const cat = url.searchParams.get('category')
      const hit = places.filter(
        (p) => (!q || `${p.name} ${p.area} ${(p.category ?? []).join(' ')}`.toLowerCase().includes(q)) && (!cat || p.category?.includes(cat)),
      )
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const limit = Number(url.searchParams.get('limit') ?? 50)
      const page = hit.slice(offset, offset + limit)
      return json({ count: page.length, total: hit.length, limit, offset, places: page })
    }
    const m = /^\/api\/places\/(.+)$/.exec(url.pathname)
    if (m) {
      const p = places.find((x) => x.id === decodeURIComponent(m[1]))
      return p ? json(p) : json({ error: { code: 'place_not_found', message: 'nope' } }, 404)
    }
    return json({ error: { code: 'not_found', message: 'nope' } }, 404)
  }
}

/// <reference types="node" />
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { routes as appRoutes } from '../../src/routes'
import { DATA_DIR, loadSiteData, SeoDataError } from './data.ts'
import { DEFAULT_SITE_URL, siteUrlFrom } from './html.ts'
import { NOT_FOUND, ROUTES } from './routes.ts'
import { buildSite, CRAWLERS, fileFor, internalLinks } from './site.ts'

const template = readFileSync(join(__dirname, '..', '..', 'index.html'), 'utf8')
const data = loadSiteData()
const DATE = '2026-12-18'
const site = buildSite({ template, data, siteUrl: DEFAULT_SITE_URL, date: DATE })
const byUrl = new Map(site.pages.map((p) => [p.url, p]))
const text = (html: string) => html.slice(html.indexOf('<div id="root">')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const title = (html: string) => unescape(/<title>([^<]*)<\/title>/.exec(html)![1])
const description = (html: string) => unescape(/<meta name="description" content="([^"]*)"/.exec(html)![1])

describe('static pages', () => {
  it('writes a file for every route, every place and every chapter', () => {
    const expected = ['/', '/discover', '/plan', '/ask', '/story', '/about', '/privacy', '/saved', '/share']
      .concat(data.places.map((p) => `/places/${p.id}`))
      .concat(data.chapters.map((c) => `/story/${c.chapter_id}`))
    expect(site.pages.map((p) => p.url).sort()).toEqual(expected.sort())
    for (const url of expected) expect(site.files.has(fileFor(url))).toBe(true)
    expect(data.places.length).toBeGreaterThan(30)
    expect(site.files.has('404.html')).toBe(true)
  })

  it('every page has exactly one h1, a title of 60 or fewer and a description of 160 or fewer', () => {
    for (const [file, html] of site.files) {
      if (!file.endsWith('.html')) continue
      expect(count(html, /<h1[\s>]/g), file).toBe(1)
      expect(count(html, /<title>/g), file).toBe(1)
      expect(count(html, /<meta name="description"/g), file).toBe(1)
      expect(title(html).length, file).toBeLessThanOrEqual(60)
      expect(description(html).length, file).toBeGreaterThan(40)
      expect(description(html).length, file).toBeLessThanOrEqual(160)
    }
  })

  it('titles follow "Page name | JamSphere, Jamshedpur trip planner" and are unique', () => {
    expect(title(byUrl.get('/discover')!.html)).toBe('Discover Jamshedpur | JamSphere, Jamshedpur trip planner')
    const titles = site.pages.filter((p) => p.index).map((p) => title(p.html))
    expect(new Set(titles).size).toBe(titles.length)
    for (const t of titles) expect(t).toMatch(/ \| JamSphere(, Jamshedpur trip planner)?$/)
  })

  it('public pages have one absolute canonical to their own URL and never noindex', () => {
    for (const p of site.pages.filter((x) => x.index)) {
      const canon = [...p.html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((m) => m[1])
      expect(canon, p.url).toEqual([DEFAULT_SITE_URL + (p.url === '/' ? '/' : p.url)])
      expect(p.html, p.url).not.toMatch(/noindex/)
      expect(p.html).toContain(`<meta property="og:url" content="${canon[0]}" />`)
    }
  })

  it('only Home preloads an image: its hero, the same local file the app shows first', () => {
    const preloads = (html: string) => [...html.matchAll(/<link rel="preload" as="image" href="([^"]+)" fetchpriority="high" \/>/g)].map((m) => m[1])
    const hero = data.sitePhotos['jamshedpur-hero']
    expect(preloads(byUrl.get('/')!.html)).toEqual([`/media/${hero.file}`])
    for (const p of site.pages.filter((x) => x.url !== '/')) expect(preloads(p.html), p.url).toEqual([])
    expect(site.files.get('404.html')).not.toContain('rel="preload"')
  })

  it('personal views and the 404 page are noindex, with no canonical', () => {
    for (const html of [byUrl.get('/saved')!.html, byUrl.get('/share')!.html, site.files.get('404.html')!]) {
      expect(html).toContain('<meta name="robots" content="noindex, nofollow" />')
      expect(html).not.toContain('rel="canonical"')
    }
    expect(site.files.get('_headers.noindex')).toMatch(/^\/saved\n {2}X-Robots-Tag: noindex, nofollow$/m)
    expect(site.files.get('_headers.noindex')).toMatch(/^\/saved\/\*\n {2}X-Robots-Tag: noindex, nofollow$/m)
    expect(site.files.get('_headers.noindex')).toMatch(/^\/share\n {2}X-Robots-Tag: noindex, nofollow$/m)
  })

  it('Open Graph and Twitter cards use the site-owned 1200x630 card, never a photo', () => {
    const html = byUrl.get('/places/jubilee-park')!.html
    expect(html).toContain(`<meta property="og:image" content="${DEFAULT_SITE_URL}/og-card.png" />`)
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(html).toContain(`<meta name="twitter:image" content="${DEFAULT_SITE_URL}/og-card.png" />`)
    expect(html).not.toMatch(/og:image" content="[^"]*\/media\//)
    const png = readFileSync(join(__dirname, '..', '..', 'public', 'og-card.png'))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
  })

  it('SITE_URL changes every absolute URL; a bad value fails the build', () => {
    const other = buildSite({ template, data, siteUrl: siteUrlFrom('https://example.org/'), date: DATE })
    expect(other.files.get('discover.html')).toContain('<link rel="canonical" href="https://example.org/discover" />')
    expect(other.files.get('robots.txt')).toContain('Sitemap: https://example.org/sitemap.xml')
    expect(siteUrlFrom(undefined)).toBe('https://jamsphere-jamshedpur.pages.dev')
    expect(() => siteUrlFrom('http://example.org')).toThrow()
    expect(() => siteUrlFrom('https://example.org/app')).toThrow()
  })
})

describe('page text from the repo data', () => {
  it('a place page shows name, area, category, description, hours and its verification status', () => {
    const p = data.places.find((x) => x.id === 'jubilee-park')!
    const t = text(byUrl.get('/places/jubilee-park')!.html)
    for (const s of ['Jubilee Park', 'Sakchi / Northern Town', 'Nature', 'Hours Daily 05:00–21:00', 'Verification Unverified']) expect(t).toContain(s)
    expect(t).toContain(p.description!.slice(0, 60))
    expect(t).toContain('Photo:')
  })

  it('a checked place shows its check date with the status next to it; an unverified one shows no date', () => {
    const checked = data.places.find((x) => x.verification === 'spot-checked' && x.last_verified)!
    expect(text(byUrl.get(`/places/${checked.id}`)!.html)).toMatch(/Verification Spot-checked · Checked \d{1,2} \w{3} \d{4}/)
    const unverified = data.places.find((x) => x.verification === 'unverified' && x.last_verified)
    if (unverified) expect(text(byUrl.get(`/places/${unverified.id}`)!.html)).not.toMatch(/Checked \d/)
  })

  it('exterior_only and event_based places are never shown as open or closed', () => {
    const odd = data.places.filter((p) => p.access === 'exterior_only' || p.access === 'event_based')
    expect(odd.length).toBeGreaterThan(0)
    for (const p of odd) {
      const t = text(byUrl.get(`/places/${p.id}`)!.html)
      expect(t).toMatch(/Hours (Seen from outside only|Opens for events only)/)
      expect(t).not.toMatch(/\b(Open now|Closed now|Daily \d)/)
    }
  })

  it('an unknown value says so and is never filled in', () => {
    const p = data.places.find((x) => x.entry_fee_inr === null)
    if (p) expect(text(byUrl.get(`/places/${p.id}`)!.html)).toContain('Entry Not known yet')
  })

  it('Home, Story and a chapter carry their real text and photo credits', () => {
    expect(text(byUrl.get('/')!.html)).toContain('Build your day in Jamshedpur.')
    expect(text(byUrl.get('/story')!.html)).toContain('A city planned around a steel works')
    const c = data.chapters[0]
    const t = text(byUrl.get(`/story/${c.chapter_id}`)!.html)
    expect(t).toContain(c.title)
    expect(t).toContain(c.history!.slice(0, 60))
    if (c.photos.length) expect(t).toContain(`Photo: ${c.photos[0].credit}`)
  })
})

describe('crawl files', () => {
  it('sitemap lists exactly the public pages, absolute, with the build date', () => {
    const xml = site.files.get('sitemap.xml')!
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
    const pub = site.pages.filter((p) => p.index).map((p) => DEFAULT_SITE_URL + (p.url === '/' ? '/' : p.url))
    expect(locs.sort()).toEqual(pub.sort())
    expect(count(xml, /<lastmod>2026-12-18<\/lastmod>/g)).toBe(locs.length)
    expect(locs.some((l) => /\/(saved|share)/.test(l))).toBe(false)
  })

  it('robots.txt allows every crawler by name and points to the sitemap', () => {
    const robots = site.files.get('robots.txt')!
    for (const bot of [...CRAWLERS, '*']) expect(robots).toContain(`User-agent: ${bot}\nAllow: /\n`)
    expect(robots).not.toMatch(/^Disallow/m)
    expect(robots).toContain(`Sitemap: ${DEFAULT_SITE_URL}/sitemap.xml`)
  })

  it('no sitemap URL or internal link goes through a redirect', () => {
    const served = new Set(site.pages.map((p) => p.url))
    const urls = [...site.files.get('sitemap.xml')!.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].slice(DEFAULT_SITE_URL.length) || '/')
    for (const html of site.files.values()) urls.push(...internalLinks(html))
    for (const u of urls) {
      expect(u, u).not.toMatch(/\.html$|.\/$/) // Pages redirects x.html -> x and x/ -> x
      expect(served.has(u.split(/[?#]/)[0]), u).toBe(true)
    }
  })

  it('_redirects only rewrites dynamic routes without files, and has no catch-all', () => {
    const rules = site.files.get('_redirects')!.split('\n').filter((l) => l && !l.startsWith('#'))
    expect(rules).toEqual(['/saved/* /saved 200'])
  })
})

describe('route list', () => {
  it('every react-router route maps to a generated file, the /saved rewrite or 404.html', () => {
    const paths = (appRoutes[0].children ?? []).map((r) => (r.index ? '/' : `/${r.path}`))
    for (const path of paths) {
      if (path === `/${NOT_FOUND.path}`) continue
      const def = ROUTES.find((r) => r.path === path)
      expect(def, `${path} is not in scripts/seo/routes.ts`).toBeDefined()
      expect(!!def!.pages || !!def!.rewrite, path).toBe(true)
    }
    expect(paths).toContain('/*')
    // and nothing in the list that the app does not route
    for (const r of ROUTES) expect(paths).toContain(r.path)
  })
})

describe('data loading', () => {
  const copy = (skip?: string, edit?: [string, string]) => {
    const dir = mkdtempSync(join(tmpdir(), 'seo-data-'))
    for (const f of ['places.json', 'place_media.csv', 'place_stories.csv', 'story_chapters.csv', 'story_chapter_media.csv']) {
      if (f !== skip) copyFileSync(join(DATA_DIR, f), join(dir, f))
    }
    if (edit) writeFileSync(join(dir, edit[0]), edit[1])
    return dir
  }

  it('fails with a clear message when a data file is missing', () => {
    expect(() => loadSiteData(copy('story_chapters.csv'))).toThrow(SeoDataError)
    expect(() => loadSiteData(copy('places.json'))).toThrow(/data file missing: .*places\.json/)
  })

  it('fails when the data gives zero places or zero chapters', () => {
    expect(() => loadSiteData(copy(undefined, ['places.json', '[]']))).toThrow(/zero places/)
    expect(() => loadSiteData(copy(undefined, ['story_chapters.csv', 'chapter_id,title,history,culture,food_notes,source_url,source_note\n']))).toThrow(/zero chapters/)
  })

  it('skips example rows, as the API does', () => {
    for (const p of data.places) for (const ph of p.photos) expect(ph.credit).not.toMatch(/^EXAMPLE/)
  })
})

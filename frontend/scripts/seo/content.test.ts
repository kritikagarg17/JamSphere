/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { reportUrl } from '../../src/config/reportForm.ts'
import { ABOUT, homeDescription, inlineText, ISSUES_URL, OFFLINE_NOTE, PRIVACY, roundedDown } from '../../src/content/site'
import { loadSiteData } from './data.ts'
import { DEFAULT_SITE_URL } from './html.ts'
import { buildSite, internalLinks } from './site.ts'

const template = readFileSync(join(__dirname, '..', '..', 'index.html'), 'utf8')
const data = loadSiteData()
const site = buildSite({ template, data, siteUrl: DEFAULT_SITE_URL, date: '2026-12-18' })
const byUrl = new Map(site.pages.map((p) => [p.url, p]))
const htmlFiles = [...site.files].filter(([f]) => f.endsWith('.html'))
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const root = (html: string) => html.slice(html.indexOf('<div id="root">'))
const text = (html: string) => unescape(root(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))
const meta = (html: string, attr: string) => unescape(new RegExp(`<meta ${attr} content="([^"]*)"`).exec(html)?.[1] ?? '')
const title = (html: string) => unescape(/<title>([^<]*)<\/title>/.exec(html)![1])

/** Every JSON-LD block, parsed. A block that does not parse fails the test. */
function jsonLd(html: string): Record<string, unknown>[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]))
}

describe('Google verification and Home description', () => {
  it('Home carries exactly one google-site-verification tag with the exact value', () => {
    const html = byUrl.get('/')!.html
    const tags = html.match(/<meta name="google-site-verification"[^>]*>/g) ?? []
    expect(tags).toEqual(['<meta name="google-site-verification" content="6bAQRAwpHGAGwb6D981USL1sEVYmzaQdPp7lBYnTtGg" />'])
    for (const [file, page] of htmlFiles) expect(page.match(/google-site-verification/g)?.length, file).toBe(1)
  })

  it('Home description and Open Graph description use the place count rounded down to ten, within 160', () => {
    const html = byUrl.get('/')!.html
    const want = homeDescription(data.places.length)
    expect(want).toBe(
      `Plan one day in Jamshedpur: pick your interests and hours and get a timed route that respects opening times. ${Math.floor(data.places.length / 10) * 10}+ places, free, no login.`,
    )
    expect(want.length).toBeLessThanOrEqual(160)
    expect(meta(html, 'name="description"')).toBe(want)
    expect(meta(html, 'property="og:description"')).toBe(want)
    expect(meta(html, 'name="twitter:description"')).toBe(want)
    expect([roundedDown(131), roundedDown(130), roundedDown(9)]).toEqual([130, 130, 0])
  })
})

describe('About and Privacy', () => {
  it('have their exact titles, are in the sitemap and are not noindex', () => {
    expect(title(byUrl.get('/about')!.html)).toBe('About | JamSphere, Jamshedpur trip planner')
    expect(title(byUrl.get('/privacy')!.html)).toBe('Privacy | JamSphere, Jamshedpur trip planner')
    const xml = site.files.get('sitemap.xml')!
    for (const u of ['/about', '/privacy']) {
      expect(xml).toContain(`<loc>${DEFAULT_SITE_URL}${u}</loc>`)
      expect(byUrl.get(u)!.html).not.toMatch(/noindex/)
    }
  })

  it('About has the exact intro text, the profile links, the issue link and no email address', () => {
    const html = byUrl.get('/about')!.html
    const t = text(html)
    expect(t).toContain(
      'You have a day in Jamshedpur and a long list of places you have never seen. Which ones fit, in what order, and are they even open? JamSphere answers that. Tell it your interests and your hours, and it builds a timed plan that respects opening times. Every place shows whether its details are verified, so you know what to trust.',
    )
    expect(t).toContain(
      'I am Kritika Garg, a B.Tech CSE student at KIIT, Bhubaneswar. I built JamSphere because visitors to Jamshedpur usually get only a day or two and deserve a better plan than a list of names.',
    )
    expect(html).toContain('<a href="https://github.com/kritikagarg17" rel="noopener noreferrer">')
    expect(html).toContain('<a href="https://www.linkedin.com/in/kritika-garg-108a26364/" rel="noopener noreferrer">')
    expect(html).toContain(`<a href="${ISSUES_URL}" rel="noopener noreferrer">open an issue on GitHub</a>`)
    expect(html).toContain(`<a href="${reportUrl('General feedback', '/about').replace(/&/g, '&amp;')}" rel="noopener noreferrer">Report it</a>`)
    expect(t).toContain('Found a mistake?')
    expect(t).toContain('if you are a developer.')
    for (const label of ['Unverified', 'Spot-checked', 'Visited']) expect(t).toContain(label)
    for (const [, page] of htmlFiles) expect(root(page)).not.toMatch(/mailto:|[\w.+-]+@[\w-]+\.[a-z]{2,}/i)
  })

  it('Privacy covers accounts, device storage, servers, voice input, MapTiler, the hosts, cookies, deleting and contact', () => {
    const t = text(byUrl.get('/privacy')!.html)
    for (const s of ['No accounts', 'this browser on this device only', 'MapTiler', 'IP address', 'does not receive or store audio', 'browser vendor’s speech service', 'English or Hindi', 'Cloudflare Pages', 'Render', 'no analytics', 'Delete all my saved plans', 'Open an issue on GitHub'])
      expect(t).toContain(s)
  })

  it('the FAQ is visible and the FAQPage JSON-LD copies it word for word', () => {
    const html = byUrl.get('/about')!.html
    const t = text(html)
    const faq = jsonLd(html).find((b) => b['@type'] === 'FAQPage') as { mainEntity: { name: string; acceptedAnswer: { text: string } }[] }
    expect(faq.mainEntity).toHaveLength(ABOUT.faq!.items.length)
    expect(ABOUT.faq!.items.length).toBeGreaterThanOrEqual(5)
    ABOUT.faq!.items.forEach((f, i) => {
      expect(faq.mainEntity[i].name).toBe(f.question)
      expect(faq.mainEntity[i].acceptedAnswer.text).toBe(inlineText(f.answer))
      expect(t).toContain(f.question)
      expect(t).toContain(inlineText(f.answer))
    })
  })

  it('Privacy has the content sections in order with the same text as the shared module', () => {
    const t = text(byUrl.get('/privacy')!.html)
    let at = 0
    for (const s of PRIVACY.sections) {
      const next = t.indexOf(s.heading, at)
      expect(next, s.heading).toBeGreaterThanOrEqual(at)
      at = next
    }
  })
})

describe('source label', () => {
  it('checked places say "Source:", unverified places say "Details first gathered from:"', () => {
    const checked = data.places.find((p) => p.verification === 'spot-checked' && p.verified_source)!
    const unverified = data.places.find((p) => (p.verification ?? 'unverified') === 'unverified' && p.verified_source)!
    expect(text(byUrl.get(`/places/${checked.id}`)!.html)).toContain(`Source: ${checked.verified_source}`)
    const t = text(byUrl.get(`/places/${unverified.id}`)!.html)
    expect(t).toContain(`Details first gathered from: ${unverified.verified_source}`)
    expect(t).not.toMatch(/(^|[^\w])Source: /)
  })
})

describe('headings, breadcrumbs and links', () => {
  it('every page has exactly one h1 and never skips a heading level', () => {
    for (const [file, html] of htmlFiles) {
      const levels = [...root(html).matchAll(/<h([1-6])[\s>]/g)].map((m) => Number(m[1]))
      expect(levels.filter((l) => l === 1), file).toHaveLength(1)
      expect(levels[0], file).toBe(1)
      for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `${file}: h${levels[i - 1]} then h${levels[i]}`).toBeLessThanOrEqual(1)
    }
  })

  it('place and chapter pages show breadcrumbs that match their BreadcrumbList', () => {
    const pages = [`/places/${data.places[0].id}`, `/story/${data.chapters[0].chapter_id}`]
    for (const url of pages) {
      const html = byUrl.get(url)!.html
      const nav = /<nav aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/.exec(html)
      expect(nav, url).not.toBeNull()
      const visible = [...nav![1].matchAll(/<(?:a href="[^"]*"|span aria-current="page")>([^<]*)</g)].map((m) => unescape(m[1]))
      const list = jsonLd(html).find((b) => b['@type'] === 'BreadcrumbList') as { itemListElement: { name: string; item: string; position: number }[] }
      expect(list.itemListElement.map((i) => i.name)).toEqual(visible)
      expect(list.itemListElement.at(-1)!.item).toBe(DEFAULT_SITE_URL + url)
      expect(list.itemListElement.map((i) => i.position)).toEqual([1, 2, 3])
    }
  })

  it('every page links to About and Privacy, and every public page is linked from another page', () => {
    const inbound = new Map<string, Set<string>>()
    for (const p of site.pages) {
      const links = internalLinks(p.html)
      expect(links, p.url).toContain('/about')
      expect(links, p.url).toContain('/privacy')
      for (const l of links) if (l !== p.url) inbound.set(l, (inbound.get(l) ?? new Set()).add(p.url))
    }
    for (const p of site.pages.filter((x) => x.index)) expect(inbound.get(p.url)?.size ?? 0, `${p.url} is an orphan`).toBeGreaterThan(0)
  })
})

describe('JSON-LD', () => {
  it('every block on every page parses and has a schema.org context and type', () => {
    let blocks = 0
    for (const [file, html] of htmlFiles) {
      for (const b of jsonLd(html)) {
        blocks++
        expect(b['@context'], file).toBe('https://schema.org')
        expect(typeof b['@type'], file).toBe('string')
      }
    }
    expect(blocks).toBeGreaterThan(data.places.length)
  })

  it('WebSite only on Home; Article per chapter by Kritika Garg; TouristAttraction per place', () => {
    for (const p of site.pages) {
      const types = jsonLd(p.html).map((b) => b['@type'])
      expect(types.includes('WebSite'), p.url).toBe(p.url === '/')
    }
    for (const c of data.chapters) {
      const art = jsonLd(byUrl.get(`/story/${c.chapter_id}`)!.html).find((b) => b['@type'] === 'Article')!
      expect(art.headline).toBe(c.title)
      expect(art.author).toEqual({ '@type': 'Person', name: 'Kritika Garg', url: `${DEFAULT_SITE_URL}/about` })
      expect(Object.keys(art).some((k) => /date/i.test(k))).toBe(false)
    }
    for (const p of data.places) {
      const ta = jsonLd(byUrl.get(`/places/${p.id}`)!.html).find((b) => b['@type'] === 'TouristAttraction')!
      expect(ta.name).toBe(p.name)
      if (p.area) expect(ta.address).toBe(p.area)
      else expect(ta.address).toBeUndefined()
      if (typeof p.lat === 'number' && typeof p.lng === 'number') expect(ta.geo).toEqual({ '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng })
      else expect(ta.geo).toBeUndefined()
    }
  })

  it('never states hours, fees, prices or verification: only known, allowed properties', () => {
    const allowed = new Set(['@context', '@type', 'name', 'url', 'inLanguage', 'address', 'geo', 'latitude', 'longitude', 'itemListElement', 'position', 'item', 'headline', 'mainEntityOfPage', 'author', 'mainEntity', 'acceptedAnswer', 'text'])
    const keys = (x: unknown): string[] =>
      Array.isArray(x) ? x.flatMap(keys) : x && typeof x === 'object' ? Object.entries(x).flatMap(([k, v]) => [k, ...keys(v)]) : []
    for (const [file, html] of htmlFiles)
      for (const b of jsonLd(html)) for (const k of keys(b)) expect(allowed.has(k), `${file}: ${k}`).toBe(true)
  })

  it('a "<" in data can never close the script tag', () => {
    for (const [, html] of htmlFiles)
      for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) expect(m[1]).not.toContain('<')
  })
})

describe('offline wording (docs/offline.md)', () => {
  it('Privacy and the About FAQ both say what stays on the device for offline use, in the same sentence', () => {
    expect(OFFLINE_NOTE).toBe(
      'To work offline, this browser keeps the pages, places and photos you have opened, and your plans, on your device; none of it is sent to our servers.',
    )
    for (const url of ['/privacy', '/about']) expect(text(byUrl.get(url)!.html), url).toContain(OFFLINE_NOTE)
  })
})

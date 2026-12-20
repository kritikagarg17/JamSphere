/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aboutPage, privacyPage } from '../scripts/seo/pages.ts'
import { ApiBanner } from './components/ApiBanner'
import { WHEEL_HINT_KEY } from './components/map/view'
import { ABOUT, PRIVACY } from './content/site'
import { createApiClient, reachability, type Chapter, type Place } from './lib/api'
import { deleteAllPlans, LEGACY_SESSION_KEY, SESSION_KEY } from './lib/planSession'
import { LEGACY_SAVED_KEY, SAVED_KEY } from './lib/savedPlans'
import { PlaceDetail } from './pages/PlaceDetail'
import { StoryChapter } from './pages/StoryChapter'
import { renderApp, renderWithRouter } from './test/render'

const okFetch = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ status: 'ok' })))

/** Text blocks a reader sees, in order, as "TAG:text". Screen-reader-only and decorative parts are left out. */
function blocks(root: Element): string[] {
  const clone = root.cloneNode(true) as Element
  clone.querySelectorAll('.sr-only, [aria-hidden="true"]').forEach((n) => n.remove())
  return [...clone.querySelectorAll('h1, h2, h3, p, li, dt, dd')].map((el) => `${el.tagName}:${(el.textContent ?? '').replace(/\s+/g, ' ').trim()}`)
}
const staticBlocks = (body: string) => blocks(new DOMParser().parseFromString(`<main>${body}</main>`, 'text/html').querySelector('main')!)

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  sessionStorage.clear()
})

describe('About and Privacy read the same in the app and the prerendered page', () => {
  for (const [path, page, snapshot] of [
    ['/about', ABOUT, aboutPage],
    ['/privacy', PRIVACY, privacyPage],
  ] as const) {
    it(`${path}: same headings, paragraphs and list items, one h1`, async () => {
      okFetch()
      renderApp(path)
      expect(await screen.findByRole('heading', { level: 1, name: page.lines.join(' ') })).toBeInTheDocument()
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
      const main = document.querySelector('main')!
      expect(blocks(main)).toEqual(staticBlocks(snapshot().body))
    })
  }

  it('external links open safely; no email address anywhere on About', async () => {
    okFetch()
    renderApp('/about')
    const gh = await screen.findByRole('link', { name: /Kritika on GitHub/ })
    expect(gh).toHaveAttribute('href', 'https://github.com/kritikagarg17')
    expect(gh).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.getByRole('link', { name: /Kritika on LinkedIn/ })).toHaveAttribute('href', 'https://www.linkedin.com/in/kritika-garg-108a26364/')
    const closing = screen.getByText(/if you are a developer/).closest('p')!
    expect(within(closing).getByRole('link', { name: /open an issue on GitHub/ })).toHaveAttribute('href', 'https://github.com/kritikagarg17/JamSphere/issues')
    expect(document.body.innerHTML).not.toMatch(/mailto:|[\w.+-]+@[\w-]+\.[a-z]{2,}/i)
  })
})

describe('footer', () => {
  it('links About and Privacy on every page', async () => {
    okFetch()
    for (const path of ['/about', '/privacy', '/saved', '/no-such-page']) {
      const { unmount } = renderApp(path)
      const footer = await screen.findByRole('navigation', { name: 'Footer' })
      expect(within(footer).getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about')
      expect(within(footer).getByRole('link', { name: 'Privacy' })).toHaveAttribute('href', '/privacy')
      unmount()
    }
  })
})

describe('background picture', () => {
  const CREDIT = 'Background: Jubilee Park, after a photo by Shadab Ali via Wikimedia Commons (CC BY-SA 4.0, https://commons.wikimedia.org/wiki/File:A_green_oasis_in_city_of_steel_Jamshedpur_01.jpg), turned into dots and recoloured; this background is shared under CC BY-SA 4.0.'
  const SOURCE = 'https://commons.wikimedia.org/wiki/File:A_green_oasis_in_city_of_steel_Jamshedpur_01.jpg'

  it('credit, licence and link match the Jubilee Park row in place_media.csv', () => {
    const csv = readFileSync(new URL('../../services/core-api/data/place_media.csv', `file://${__filename}`), 'utf8')
    const row = csv.split('\n').find((l) => l.startsWith('jubilee-park,'))
    expect(row).toContain(`Shadab Ali via Wikimedia Commons,CC BY-SA 4.0,${SOURCE}`)
  })

  it('every page has one hidden, fixed picture layer and the credit line in the footer', async () => {
    okFetch()
    for (const path of ['/', '/about', '/no-such-page']) {
      const { unmount } = renderApp(path)
      const footer = await screen.findByRole('contentinfo')
      const credit = footer.querySelector('[data-background-credit]')
      expect(credit?.textContent?.replace(/ \(opens in a new tab\)/, '')).toBe(CREDIT)
      expect(within(footer).getByRole('link', { name: new RegExp(SOURCE.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')) })).toHaveAttribute('href', SOURCE)
      const layers = document.querySelectorAll('[data-page-picture]')
      expect(layers).toHaveLength(1)
      expect(layers[0]).toHaveAttribute('aria-hidden', 'true')
      expect(layers[0]).toHaveClass('page-picture', 'print:hidden')
      unmount()
    }
  })

  it('the derived picture is recorded in docs/place_media_audit.csv with the same source and licence', () => {
    const csv = readFileSync(new URL('../../docs/place_media_audit.csv', `file://${__filename}`), 'utf8')
    const row = csv.split('\n').find((l) => l.startsWith('page-background,'))
    expect(row).toContain('textures/jubilee-dots-bg.webp')
    expect(row).toMatch(/derived: dotted and recoloured/i)
    expect(row).toContain(`${SOURCE},,Shadab Ali via Wikimedia Commons,CC BY-SA 4.0,`)
  })

  it('About credits carry the same line', () => {
    const credits = ABOUT.sections.find((s) => s.id === 'about-credits')
    expect(JSON.stringify(credits)).toContain('turned into dots and recoloured; this background is shared under CC BY-SA 4.0.')
    expect(JSON.stringify(credits)).toContain(SOURCE)
  })
})

describe('breadcrumbs on deep pages', () => {
  it('a place page shows Home › Discover › place', async () => {
    const place = {
      id: 'fixture-garden', name: 'Fixture Garden', category: ['nature'], tags: [], description: null, lat: null, lng: null, area: 'Fixture Area',
      opening_hours: null, access: 'regular', closed_days: [], avg_visit_minutes: 60, entry_fee_inr: null, best_season: [], avoid_season: [],
      kid_friendly: true, senior_friendly: true, walking_effort: 'low', needs_cab: false, local_favorite: false, hidden_gem: false, iconic: false,
      visitor_tip: null, last_verified: null, verified_source: null, verification: 'unverified',
    } as unknown as Place
    renderWithRouter(<PlaceDetail client={{ place: vi.fn().mockResolvedValue(place) }} />, { path: '/places/:id', at: '/places/fixture-garden' })
    const nav = await screen.findByRole('navigation', { name: 'Breadcrumb' })
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/')
    expect(within(nav).getByRole('link', { name: 'Discover' })).toHaveAttribute('href', '/discover')
    expect(within(nav).getByText('Fixture Garden')).toHaveAttribute('aria-current', 'page')
  })

  it('a Story chapter shows Home › Story › chapter', async () => {
    const chapter = {
      chapter_id: 'ch-1', title: 'Fixture chapter', history: 'Fixture history.', culture: null, food_notes: null,
      source_url: 'https://example.org/a', source_note: 'Fixture source', photos: [],
    } as unknown as Chapter
    renderWithRouter(<StoryChapter client={{ chapter: vi.fn().mockResolvedValue(chapter) }} />, { path: '/story/:chapterId', at: '/story/ch-1' })
    const nav = await screen.findByRole('navigation', { name: 'Breadcrumb' })
    expect(within(nav).getByRole('link', { name: 'Story' })).toHaveAttribute('href', '/story')
    expect(within(nav).getByText('Fixture chapter')).toHaveAttribute('aria-current', 'page')
  })
})

describe('source label on place pages', () => {
  const base = {
    id: 'fixture-garden', name: 'Fixture Garden', category: ['nature'], tags: [], description: null, lat: null, lng: null, area: null,
    opening_hours: null, access: 'regular', closed_days: [], avg_visit_minutes: 60, entry_fee_inr: null, best_season: [], avoid_season: [],
    kid_friendly: true, senior_friendly: true, walking_effort: 'low', needs_cab: false, local_favorite: false, hidden_gem: false, iconic: false,
    visitor_tip: null, verified_source: 'Fixture directory',
  }
  const show = (over: object) =>
    renderWithRouter(<PlaceDetail client={{ place: vi.fn().mockResolvedValue({ ...base, ...over } as unknown as Place) }} />, {
      path: '/places/:id',
      at: '/places/fixture-garden',
    })

  it('an unverified place says where its details were first gathered, never "Source:"', async () => {
    show({ verification: 'unverified', last_verified: null })
    expect(await screen.findByText('Details first gathered from: Fixture directory')).toBeInTheDocument()
    expect(screen.queryByText(/^Source:/)).toBeNull()
  })

  it('a spot-checked place names its Source', async () => {
    show({ verification: 'spot-checked', last_verified: '2026-12-01' })
    expect(await screen.findByText('Source: Fixture directory')).toBeInTheDocument()
    expect(screen.queryByText(/Details first gathered/)).toBeNull()
  })
})

describe('Delete all my saved plans', () => {
  const fill = () => {
    localStorage.setItem(SAVED_KEY, '[]')
    localStorage.setItem(LEGACY_SAVED_KEY, '[]')
    localStorage.setItem(SESSION_KEY, '{"v":1}')
    localStorage.setItem('jamsphere.savedPlans.v9', '[]')
    localStorage.setItem(WHEEL_HINT_KEY, '1')
    localStorage.setItem('other-site-key', 'x')
    sessionStorage.setItem(LEGACY_SESSION_KEY, '{}')
  }

  it('clears every plan key, the kept latest plan included, and leaves other settings', () => {
    fill()
    expect(deleteAllPlans()).toBe(true)
    for (const k of [SAVED_KEY, LEGACY_SAVED_KEY, SESSION_KEY, 'jamsphere.savedPlans.v9']) expect(localStorage.getItem(k), k).toBeNull()
    expect(sessionStorage.getItem(LEGACY_SESSION_KEY)).toBeNull()
    expect(localStorage.getItem(WHEEL_HINT_KEY)).toBe('1')
    expect(localStorage.getItem('other-site-key')).toBe('x')
  })

  it('in My plans, deletes nothing until the visitor confirms', async () => {
    okFetch()
    fill()
    const user = userEvent.setup()
    renderApp('/saved')
    await user.click(await screen.findByRole('button', { name: 'Delete all my saved plans' }))
    const group = screen.getByRole('group', { name: 'Confirm delete all' })
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull()
    await user.click(within(group).getByRole('button', { name: 'Keep them' }))
    expect(localStorage.getItem(SESSION_KEY)).not.toBeNull()
    await user.click(screen.getByRole('button', { name: 'Delete all my saved plans' }))
    await user.click(within(screen.getByRole('group', { name: 'Confirm delete all' })).getByRole('button', { name: 'Delete all plans' }))
    expect(localStorage.getItem(SESSION_KEY)).toBeNull()
    expect(localStorage.getItem(SAVED_KEY)).toBeNull()
    expect(await screen.findByText('All plans deleted from this device.')).toBeInTheDocument()
  })
})

describe('API banner placement', () => {
  afterEach(() => reachability.reset())

  it('floats over the page bottom as a status, so it never pushes content or covers the header', async () => {
    const client = createApiClient({ fetch: vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))) })
    const check = () => client.health()
    renderWithRouter(<ApiBanner check={check} />)
    await check().catch(() => {})
    const banner = await screen.findByRole('status')
    expect(banner).toHaveTextContent('The JamSphere server is not answering')
    expect(banner.className).toMatch(/\bfixed\b/)
    expect(banner.className).toMatch(/\bbottom-/)
    expect(banner.className).not.toMatch(/\btop-/)
    await waitFor(() => expect(banner).toBeVisible())
  })
})

describe('Why this stop disclosure', () => {
  it('Privacy and the About FAQ say what goes to the AI provider and that no visitor text does', async () => {
    renderApp('/privacy')
    const section = (await screen.findByRole('heading', { name: 'Why this stop' })).closest('section')!
    expect(section).toHaveTextContent('the stops’ own data')
    expect(section).toHaveTextContent('Cloudflare Workers AI')
    expect(section).toHaveTextContent('No visitor text is sent for explanations')
    const faq = ABOUT.faq!.items.find((f) => f.question === 'Where does “Why this stop” come from?')!
    expect(faq.answer.join(' ')).toMatch(/stops’ own data is sent to the AI provider.*no visitor text is sent for explanations/)
    expect(PRIVACY.sections.some((s) => s.id === 'privacy-why')).toBe(true)
  })
})

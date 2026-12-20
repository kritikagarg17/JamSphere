import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { MediaImg } from './components/MediaImg'
import { Shell } from './components/Shell'
import type { ApiClient, Chapter, Place, SitePhoto } from './lib/api'
import { BUILD_SITE_PHOTOS, moodCounts, moodLink, teaserPhoto } from './lib/home'
import { MEDIA_SIZES, WEBP_COPIES, mediaSize, webpSrcSet } from './lib/media'
import { Home } from './pages/Home'
import { Story } from './pages/Story'
import type { Corridor } from './story/corridor/scene'
import type { LoadScene } from './story/StoryCorridor'
import { fakeServer, makePlace } from './test/fixtures'
import { renderApp, renderWithRouter } from './test/render'
import { media } from './test/setup'

/** Fictional fixture rows; not real credits. */
const HERO: SitePhoto = {
  id: 'jamshedpur-hero', file: 'jamshedpur-hero.jpg', caption: 'Fixture sunset', credit: 'Fixture Person',
  license: 'CC BY-SA 4.0', source_url: 'https://example.org/hero',
}
const CITY: SitePhoto = {
  id: 'jamshedpur-city-view', file: 'jamshedpur-city-view.jpg', caption: 'Fixture aerial', credit: 'Fixture Other',
  license: 'CC BY-SA 4.0', source_url: 'https://example.org/city',
}
const PLACES: Place[] = [
  makePlace({ id: 'a', name: 'Fixture Lake', category: ['nature', 'family'], iconic: true, verification: 'spot-checked', last_verified: '2026-12-01' }),
  makePlace({ id: 'b', name: 'Fixture Dhaba', category: ['food'] }),
  makePlace({ id: 'c', name: 'Fixture Cafe', category: ['food'] }),
  makePlace({ id: 'd', name: 'Fixture Hill', category: ['nature', 'adventure'] }),
]
const CHAPTER: Chapter = {
  chapter_id: 'chapter-1', title: 'Fixture chapter one', history: 'Fixture history text for the first chapter.', culture: null,
  food_notes: null, source_url: 'https://example.org/s', source_note: 'Fixture source',
  photos: [{ place_id: 'jamshedpur-hero', order: 1, photo: HERO }],
}

function cleanupAndRender(ui: Parameters<typeof renderWithRouter>[0]) {
  cleanup()
  return renderWithRouter(ui)
}

function client(over: Partial<Pick<ApiClient, 'allPlaces' | 'sitePhotos' | 'story'>> = {}) {
  return {
    allPlaces: vi.fn(async () => PLACES),
    sitePhotos: vi.fn(async () => ({ count: 2, photos: [HERO, CITY] })),
    story: vi.fn(async () => ({ count: 1, chapters: [CHAPTER] })),
    ...over,
  }
}

describe('Home: postcard hero', () => {
  it('shows the hero photo from /api/site-photos with credit and licence, high priority and its size', async () => {
    renderWithRouter(<Home client={client()} />)
    const hero = within(await screen.findByTestId('home-photo')).getByRole('img', { name: 'Fixture sunset' })
    expect(hero).toHaveAttribute('src', '/media/jamshedpur-hero.jpg')
    expect(hero).toHaveAttribute('fetchpriority', 'high')
    expect(hero).toHaveAttribute('width', '960')
    expect(hero).toHaveAttribute('height', '359')
    // Wide 7:2 banner, image anchored to the top so the title printed on the photo's lower edge is cropped out.
    expect(hero).toHaveClass('object-cover', 'object-top')
    expect(hero.closest('[class*="aspect-[7/2]"]')).not.toBeNull()
    expect(hero).not.toHaveAttribute('loading')
    expect(hero.parentElement!.className).toContain('grain')
    const credit = screen.getByTestId('hero-credit')
    expect(credit).toHaveTextContent('Photo: Fixture Person · CC BY-SA 4.0')
    expect(credit.closest('.sr-only, [class*="max-md:sr-only"], .hidden')).toBeNull() // never hidden at any width
    expect(within(credit).getByRole('link', { name: /source/ })).toHaveAttribute('href', 'https://example.org/hero')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Build your dayin Jamshedpur.')
    expect(screen.getAllByRole('link', { name: 'Plan my day' })[0]).toHaveAttribute('href', '/plan')
  })

  it('uses the square city view only as the small polaroid, lazy, with its credit; nothing else is high priority', async () => {
    renderWithRouter(<Home client={client()} />)
    const polaroid = await screen.findByTestId('home-polaroid')
    const img = within(polaroid).getByRole('img', { name: 'Fixture aerial' })
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('width', '960')
    expect(polaroid.className).toMatch(/w-32/)
    expect(polaroid).toHaveTextContent('Photo: Fixture Other · CC BY-SA 4.0')
    await screen.findByRole('heading', { name: 'Fixture chapter one' })
    const imgs = screen.getAllByRole('img').filter((i) => i.tagName === 'IMG')
    expect(imgs.filter((i) => i.getAttribute('fetchpriority') === 'high')).toHaveLength(1)
    imgs.filter((i) => i.getAttribute('fetchpriority') !== 'high').forEach((i) => expect(i).toHaveAttribute('loading', 'lazy'))
    imgs.forEach((i) => {
      expect(i).toHaveAttribute('width')
      expect(i).toHaveAttribute('height')
    })
  })

  it('falls back to the pen sketch when site photos do not load and none were built in', async () => {
    renderWithRouter(<Home initialPhotos={null} client={client({ sitePhotos: vi.fn(async () => Promise.reject(new Error('down'))) })} />)
    expect(await screen.findByTestId('home-sketch')).toBeInTheDocument()
    expect(screen.queryByTestId('home-photo')).toBeNull()
  })

  it('builds the site photos in from place_media.csv, the same rows the API serves', () => {
    const csv = readFileSync(join(__dirname, '../../services/core-api/data/place_media.csv'), 'utf8')
    expect(BUILD_SITE_PHOTOS.map((p) => p.id)).toContain('jamshedpur-hero')
    for (const p of BUILD_SITE_PHOTOS) {
      expect(csv).toContain(p.file)
      expect(csv).toContain(p.credit)
      expect(csv).toContain(p.license)
    }
  })

  it('first render: the built-in hero with its credit and licence, before the API answers', () => {
    const pending = client({ sitePhotos: vi.fn(() => new Promise<never>(() => {})) })
    renderWithRouter(<Home initialPhotos={[HERO, CITY]} client={pending} />)
    expect(within(screen.getByTestId('home-photo')).getByRole('img', { name: 'Fixture sunset' })).toHaveAttribute('fetchpriority', 'high')
    expect(screen.getByTestId('hero-credit')).toHaveTextContent('Photo: Fixture Person · CC BY-SA 4.0')
    expect(screen.queryByLabelText('Loading the photo')).toBeNull()
  })

  it('follows the API once it answers: a changed credit replaces the built-in one, a removed hero goes', async () => {
    const changed = { ...HERO, credit: 'Fixture New Person', license: 'CC BY 4.0' }
    renderWithRouter(<Home initialPhotos={[HERO, CITY]} client={client({ sitePhotos: vi.fn(async () => ({ count: 2, photos: [changed, CITY] })) })} />)
    await waitFor(() => expect(screen.getByTestId('hero-credit')).toHaveTextContent('Photo: Fixture New Person · CC BY 4.0'))
    cleanupAndRender(<Home initialPhotos={[HERO, CITY]} client={client({ sitePhotos: vi.fn(async () => ({ count: 1, photos: [CITY] })) })} />)
    expect(await screen.findByTestId('home-sketch')).toBeInTheDocument()
    expect(within(screen.getByTestId('home-welcome')).queryByRole('img', { name: 'Fixture sunset' })).toBeNull()
    expect(screen.queryByTestId('hero-credit')).toBeNull()
  })

  it('keeps the built-in hero and credit when the API fails', async () => {
    const down = vi.fn(async () => Promise.reject(new Error('down')))
    renderWithRouter(<Home initialPhotos={[HERO, CITY]} client={client({ sitePhotos: down })} />)
    await waitFor(() => expect(down).toHaveBeenCalled())
    await screen.findByRole('heading', { name: 'Fixture chapter one' })
    expect(screen.getByTestId('hero-credit')).toHaveTextContent('Photo: Fixture Person · CC BY-SA 4.0')
    expect(screen.queryByTestId('home-sketch')).toBeNull()
  })

  it('reserves the credit line under the banner on phones in every state, so the card never moves', async () => {
    const slot = () => screen.getByTestId('home-welcome').firstElementChild!.lastElementChild!
    const { unmount } = renderWithRouter(<Home initialPhotos={null} client={client({ sitePhotos: vi.fn(() => new Promise<never>(() => {})) })} />)
    expect(slot().className).toContain('max-md:min-h-[2lh]') // loading
    unmount()
    const r2 = renderWithRouter(<Home initialPhotos={[HERO]} client={client()} />)
    expect(slot().className).toContain('max-md:min-h-[2lh]') // photo: its credit
    r2.unmount()
    renderWithRouter(<Home initialPhotos={[]} client={client({ sitePhotos: vi.fn(async () => ({ count: 0, photos: [] })) })} />)
    await screen.findByTestId('home-sketch')
    expect(slot().className).toContain('max-md:min-h-[2lh]') // sketch
  })
})

describe('Home: browse by mood', () => {
  it('counts each place once per category it is in, known categories first', () => {
    expect(moodCounts(PLACES)).toEqual([
      { id: 'food', count: 2 }, { id: 'nature', count: 2 }, { id: 'family', count: 1 }, { id: 'adventure', count: 1 },
    ])
    expect(moodCounts([makePlace({ id: 'x', category: ['food', 'food', 'zzz'] })])).toEqual([{ id: 'food', count: 1 }, { id: 'zzz', count: 1 }])
  })

  it('shows one stamp per category with its real count, linking to Discover with that category', async () => {
    renderWithRouter(<Home client={client()} />)
    const section = (await screen.findByRole('heading', { name: 'What kind of day is it?' })).closest('section')!
    const stamps = await within(section).findAllByRole('link')
    expect(stamps.map((a) => a.textContent)).toEqual(['2Food2 places', '2Nature2 places', '1Family1 place', '1Adventure1 place'])
    expect(stamps.map((a) => a.getAttribute('href'))).toEqual([
      '/discover?category=food', '/discover?category=nature', '/discover?category=family', '/discover?category=adventure',
    ])
    stamps.forEach((a) => {
      expect(a.className).toMatch(/rotate-\[/)
      expect(a.querySelector('.stamp')).not.toBeNull()
    })
    expect(section.textContent).not.toMatch(/score/i)
  })

  it('opening a stamp shows Discover with that category selected', async () => {
    // 02:00 IST: nothing is open, so "Best right now" does not list the fixtures a second time.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-16T20:30:00Z'))
    onTestFinished(() => {
      vi.useRealTimers()
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer(PLACES, { sitePhotos: [HERO, CITY], chapters: [CHAPTER] }))
    const { router } = renderApp('/')
    await userEvent.click(await screen.findByTestId('mood-food'))
    expect(router.state.location.pathname).toBe('/discover')
    expect(new URLSearchParams(router.state.location.search).get('category')).toBe('food')
    expect(moodLink('food')).toBe('/discover?category=food')
    expect(await screen.findByRole('button', { name: /^Food/, pressed: true })).toBeInTheDocument()
    expect(await screen.findByText('Fixture Dhaba')).toBeInTheDocument()
    expect(screen.queryByText('Fixture Hill')).toBeNull()
  })
})

describe('Home: other sections', () => {
  it('has the sections in order, each with its own heading', async () => {
    renderWithRouter(<Home client={client()} />)
    await screen.findByRole('heading', { name: 'Fixture chapter one' })
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'What kind of day is it?', 'The ones people ask about', expect.stringMatching(/^Featured/), 'Three steps, one realistic day',
      'Fixture chapter one', 'What the badges mean',
    ])
  })

  it('reuses the featured stack with iconic places only', async () => {
    renderWithRouter(<Home client={client()} />)
    const stack = await screen.findByRole('list', { name: 'Featured places' })
    const items = within(stack).getAllByRole('button')
    expect(items).toHaveLength(1)
    expect(items[0]).toHaveTextContent(/^Fixture Lake/)
  })

  it('shows the three steps and the primary button to /plan', () => {
    renderWithRouter(<Home client={client()} />)
    const section = screen.getByRole('heading', { name: 'Three steps, one realistic day' }).closest('section')!
    expect(within(section).getAllByRole('listitem').map((li) => li.querySelector('.font-display')?.textContent)).toEqual(['Choose', 'Shape', 'Review'])
    expect(within(section).getByRole('link', { name: 'Start planning' })).toHaveAttribute('href', '/plan')
  })

  it('teaser photo: first chapter photo by order whose file Home does not already show', () => {
    const LAKE = { ...HERO, file: 'dimna-lake.jpg', caption: 'Fixture lake' }
    const ch = (photos: Chapter['photos']) => ({ photos })
    const all = ch([
      { place_id: 'lake', order: 3, photo: LAKE },
      { place_id: 'jamshedpur-hero', order: 1, photo: HERO },
      { place_id: 'missing', order: 2, photo: null },
      { place_id: 'jamshedpur-city-view', order: 4, photo: CITY },
    ])
    expect(teaserPhoto(all, [])).toBe(HERO)
    expect(teaserPhoto(all, [HERO.file])).toBe(LAKE) // skips the shown hero and the row without a photo
    expect(teaserPhoto(all, [HERO.file, LAKE.file])).toBe(CITY)
    expect(teaserPhoto(all, [HERO.file, LAKE.file, CITY.file])).toBeNull()
    expect(teaserPhoto(ch(undefined), [])).toBeNull()
  })

  it('teaser uses a chapter 1 photo not in the hero or polaroid, with its credit, and links to /story', async () => {
    const LAKE = { ...HERO, file: 'dimna-lake.jpg', caption: 'Fixture lake', credit: 'Fixture Lake Person' }
    const chapter = { ...CHAPTER, photos: [
      { place_id: 'jamshedpur-hero', order: 1, photo: HERO },
      { place_id: 'jamshedpur-city-view', order: 2, photo: CITY },
      { place_id: 'lake', order: 3, photo: LAKE },
    ] }
    renderWithRouter(<Home client={client({ story: vi.fn(async () => ({ count: 1, chapters: [chapter] })) })} />)
    const section = (await screen.findByRole('heading', { name: 'Fixture chapter one' })).closest('section')!
    expect(within(section).getByRole('img', { name: 'Fixture lake' })).toHaveAttribute('loading', 'lazy')
    expect(section).toHaveTextContent('Photo: Fixture Lake Person · CC BY-SA 4.0')
    expect(screen.getAllByRole('img', { name: 'Fixture sunset' })).toHaveLength(1) // only the hero
    expect(within(section).getByRole('link', { name: 'Read the story' })).toHaveAttribute('href', '/story')
    expect(document.querySelector('canvas')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Story corridor' })).toBeNull()
  })

  it('teaser falls back to the chapter 1 sketch, labelled, when every chapter photo is already on Home', async () => {
    const chapter = { ...CHAPTER, photos: [
      { place_id: 'jamshedpur-hero', order: 1, photo: HERO },
      { place_id: 'jamshedpur-city-view', order: 2, photo: CITY },
    ] }
    renderWithRouter(<Home client={client({ story: vi.fn(async () => ({ count: 1, chapters: [chapter] })) })} />)
    const section = (await screen.findByRole('heading', { name: 'Fixture chapter one' })).closest('section')!
    expect(within(section).getByTestId('teaser-sketch')).toBeInTheDocument()
    expect(within(section).getByText('Pen sketch, decoration only')).toBeInTheDocument()
    expect(within(section).queryByRole('img', { name: /Fixture/ })).toBeNull()
    expect(within(section).getByText('Fixture history text for the first chapter.')).toBeInTheDocument()
  })

  it('teaser uses the hero file itself when the hero photo did not load (nothing repeats)', async () => {
    renderWithRouter(<Home initialPhotos={null} client={client({ sitePhotos: vi.fn(async () => Promise.reject(new Error('down'))) })} />)
    const section = (await screen.findByRole('heading', { name: 'Fixture chapter one' })).closest('section')!
    expect(within(section).getByRole('img', { name: 'Fixture sunset' })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Fixture sunset' })).toHaveLength(1)
  })

  it('explains the three labels with real counts and says times and fares are approximate', async () => {
    renderWithRouter(<Home client={client()} />)
    const section = screen.getByRole('heading', { name: 'What the badges mean' }).closest('section')!
    expect(within(section).getAllByRole('term').map((t) => t.textContent?.split(/\d/)[0])).toEqual(['Unverified', 'Spot-checked', 'Visited'])
    expect(await within(section).findByTestId('label-count-unverified')).toHaveTextContent('3 of 4 places')
    expect(within(section).getByTestId('label-count-spot-checked')).toHaveTextContent('1 of 4 places')
    expect(within(section).getByTestId('label-count-visited')).toHaveTextContent('0 of 4 places')
    expect(section).toHaveTextContent(/approximate/)
    expect(section.textContent).not.toMatch(/Checked \d/) // no made-up dates in the legend
  })
})

describe('Home: reduced motion', () => {
  it('shows the headline finished with no transform', () => {
    media.reduce = true
    renderWithRouter(<Home client={client()} />)
    const lines = screen.getByRole('heading', { level: 1 }).querySelectorAll('span span')
    expect(lines).toHaveLength(2)
    lines.forEach((l) => expect((l as HTMLElement).style.transform).toBe(''))
  })

  it('with motion on, headline lines start below their clip mask', () => {
    renderWithRouter(<Home client={client()} />)
    const lines = screen.getByRole('heading', { level: 1 }).querySelectorAll('span > span')
    expect((lines[0] as HTMLElement).style.transform).toContain('translateY(110%)')
  })
})

/* ---- Moving navigation and route fade ----------------------------------------------------- */

function Page({ name }: { name: string }) {
  return <h1 tabIndex={-1}>{name}</h1>
}

function fakeScene() {
  const corridor: Corridor = {
    frames: 22, textures: 1, walkBy: vi.fn(), step: vi.fn(), select: vi.fn(() => null), back: vi.fn(() => false),
    resize: vi.fn(), setVisible: vi.fn(), dispose: vi.fn(),
  }
  const create = vi.fn(() => corridor)
  const load: LoadScene = vi.fn(async () => ({ createCorridor: create }))
  return { load, corridor, create }
}

function renderShell(at = '/', load?: LoadScene) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ status: 'ok' })))
  const storyClient = { story: vi.fn(async () => ({ count: 1, chapters: [CHAPTER] })) }
  const router = createMemoryRouter(
    [{
      path: '/', Component: Shell, children: [
        { index: true, element: <Page name="Home page" /> },
        { path: 'discover', element: <Page name="Discover page" /> },
        { path: 'plan', element: <Page name="Plan page" /> },
        { path: 'story', element: <Story client={storyClient} webgl={() => true} loadScene={load} /> },
      ],
    }],
    { initialEntries: [at] },
  )
  return { router, ...render(<RouterProvider router={router} />) }
}
const highlights = (nav: string) => screen.getByRole('navigation', { name: nav }).querySelectorAll('[data-highlight]')
const fadeWrap = () => document.querySelector('[data-route-fade]') as HTMLElement

describe('moving navigation', () => {
  it('one highlight per nav sits on the active item and moves (slides) with the route', async () => {
    const { router } = renderShell()
    await screen.findByRole('heading', { name: 'Home page' })
    for (const nav of ['Main', 'Tabs']) {
      expect(highlights(nav)).toHaveLength(1)
      expect(highlights(nav)[0].getAttribute('data-highlight')).toBe('slide')
      expect(highlights(nav)[0].closest('a')).toHaveTextContent('Home')
    }
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Discover' }))
    expect(router.state.location.pathname).toBe('/discover')
    for (const nav of ['Main', 'Tabs']) {
      expect(highlights(nav)).toHaveLength(1)
      expect(highlights(nav)[0].closest('a')).toHaveTextContent('Discover')
      expect(highlights(nav)[0].closest('a')).toHaveAttribute('aria-current', 'page')
    }
  })

  it('fades the new page in without remounting the wrapper or waiting for the old page', async () => {
    const { router } = renderShell()
    await screen.findByRole('heading', { name: 'Home page' })
    const wrap = fadeWrap()
    expect(wrap.dataset.routeFade).toBe('on')
    expect(wrap).not.toHaveClass('route-fade') // no fade on first load
    await act(() => router.navigate('/plan'))
    // The new page is in the DOM at once; the old one is already gone (no exit wait).
    expect(screen.getByRole('heading', { name: 'Plan page' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Home page' })).toBeNull()
    expect(fadeWrap()).toBe(wrap)
    expect(wrap).toHaveClass('route-fade')
    fireEvent.animationEnd(wrap)
    expect(wrap).not.toHaveClass('route-fade')
    expect(wrap.style.opacity).toBe('') // nothing left behind that could hide the page
  })

  it('keeps focus where the page put it across the fade', async () => {
    const { router } = renderShell()
    await screen.findByRole('heading', { name: 'Home page' })
    await act(() => router.navigate('/plan'))
    const h = screen.getByRole('heading', { name: 'Plan page' })
    h.focus()
    fireEvent.animationEnd(fadeWrap())
    expect(document.activeElement).toBe(h)
  })

  it('mounts and disposes the 3D story cleanly under the fade', async () => {
    const { load, corridor, create } = fakeScene()
    const { router } = renderShell('/', load)
    await screen.findByRole('heading', { name: 'Home page' })
    await act(() => router.navigate('/story'))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    await screen.findByRole('region', { name: 'Story corridor' })
    await act(() => router.navigate('/'))
    await waitFor(() => expect(corridor.dispose).toHaveBeenCalledTimes(1))
    expect(document.querySelector('canvas')).toBeNull()
    await act(() => router.navigate('/story'))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
  })

  it('with reduced motion: static highlights and no route fade', async () => {
    media.reduce = true
    const { router } = renderShell()
    await screen.findByRole('heading', { name: 'Home page' })
    for (const nav of ['Main', 'Tabs']) expect(highlights(nav)[0].getAttribute('data-highlight')).toBe('static')
    expect(fadeWrap().dataset.routeFade).toBe('off')
    await act(() => router.navigate('/discover'))
    expect(fadeWrap()).not.toHaveClass('route-fade')
    for (const nav of ['Main', 'Tabs']) {
      expect(highlights(nav)[0].getAttribute('data-highlight')).toBe('static')
      expect(highlights(nav)[0].closest('a')).toHaveTextContent('Discover')
    }
  })
})

/* ---- Media sizes match the files ------------------------------------------------------------ */

/** Width and height from a JPEG (SOFn marker) or PNG (IHDR) header. */
function imageSize(buf: Buffer): [number, number] {
  if (buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
  let i = 2
  while (i < buf.length) {
    const marker = buf[i + 1]
    const len = buf.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
    i += 2 + len
  }
  throw new Error('no size')
}

describe('media sizes', () => {
  it('MEDIA_SIZES lists every file in public/media with its real size', () => {
    const dir = join(__dirname, '..', 'public', 'media')
    const files = readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort()
    expect(Object.keys(MEDIA_SIZES).sort()).toEqual(files)
    for (const f of files) expect([...MEDIA_SIZES[f]], f).toEqual(imageSize(readFileSync(join(dir, f))))
    expect(mediaSize({ file: 'https://example.org/x.jpg' })).toEqual({})
  })

  it('every WEBP_COPIES photo has its 1x and 2x WebP files, and only those photos get a srcset', () => {
    const dir = join(__dirname, '..', 'public', 'media')
    const webps = readdirSync(dir).filter((f) => f.endsWith('.webp')).sort()
    const expected = [...WEBP_COPIES].flatMap((f) => [1, 2].map((d) => f.replace(/\.[^.]+$/, `-${d}x.webp`))).sort()
    expect(webps).toEqual(expected)
    for (const f of WEBP_COPIES) expect(MEDIA_SIZES[f], f).toBeDefined()
    expect(webpSrcSet({ file: 'jubilee-park.jpg' })).toBe('/media/jubilee-park-1x.webp 1x, /media/jubilee-park-2x.webp 2x')
    expect(webpSrcSet({ file: 'jamshedpur-hero.jpg' })).toBeUndefined()
  })

  it('the polaroid offers WebP first and keeps the original, its size and alt as the fallback', async () => {
    const { container } = renderWithRouter(<MediaImgProbe />)
    const source = container.querySelector('picture source')
    expect(source).toHaveAttribute('type', 'image/webp')
    expect(source).toHaveAttribute('srcset', '/media/jamshedpur-city-view-1x.webp 1x, /media/jamshedpur-city-view-2x.webp 2x')
    const img = container.querySelector('picture img')
    expect(img).toHaveAttribute('src', '/media/jamshedpur-city-view.jpg')
    expect(img).toHaveAttribute('width', '960')
    expect(img).toHaveAttribute('alt', 'Fixture aerial')
  })
})

function MediaImgProbe() {
  return <MediaImg photo={CITY} {...mediaSize(CITY)} alt={CITY.caption ?? ''} />
}

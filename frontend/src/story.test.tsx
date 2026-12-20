import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, type ApiClient, type Chapter, type ChapterPhoto, type Photo } from './lib/api'
import { Story } from './pages/Story'
import { StoryChapter } from './pages/StoryChapter'
import { excerpt, sketchFor } from './story/excerpt'
import { media } from './test/setup'
import { renderApp, renderWithRouter } from './test/render'

/** Fictional fixture chapters; not real history. */
function chapter(n: number, over: Partial<Chapter> = {}): Chapter {
  return {
    chapter_id: `ch-${n}`,
    title: `Fixture chapter ${n}`,
    history: `Fixture history ${n} goes on for a while so that the gallery has to cut it somewhere sensible before the end of the text.`,
    culture: `Fixture culture ${n}.`,
    food_notes: null,
    source_url: `https://example.org/${n}`,
    source_note: `Fixture source ${n}`,
    ...over,
  }
}
const SIX = [1, 2, 3, 4, 5, 6].map((n) => chapter(n))

const storyClient = (chapters: Chapter[] = SIX): Pick<ApiClient, 'story'> => ({
  story: vi.fn(async () => ({ count: chapters.length, chapters })),
})

function renderStory(client = storyClient(), at = '/story') {
  return renderWithRouter(<Story client={client} />, { path: '/story', at })
}

describe('excerpt', () => {
  it('returns short text unchanged and null for empty text', () => {
    expect(excerpt('Short line.')).toBe('Short line.')
    expect(excerpt(null)).toBeNull()
    expect(excerpt('   ')).toBeNull()
  })

  it('cuts long text at a word boundary and only ever uses the text’s own words', () => {
    const text = SIX[0].history!
    const out = excerpt(text, 40)!
    expect(out.endsWith('…')).toBe(true)
    expect(out.length).toBeLessThanOrEqual(41)
    expect(text.startsWith(out.slice(0, -1))).toBe(true)
    expect(text[out.length - 1]).toBe(' ') // cut fell on a space, not mid-word
  })

  it('assigns the existing sketches in turn', () => {
    expect([0, 1, 2, 3].map(sketchFor)).toEqual(['steelworks', 'roundabout', 'dalma', 'steelworks'])
  })
})

describe('/story gallery', () => {
  it('shows a framed card per chapter with its title and a line from its own history', async () => {
    renderStory()
    const region = await screen.findByRole('region', { name: /Story chapters/ })
    const frames = within(region).getAllByRole('listitem')
    expect(frames).toHaveLength(6)
    const first = within(frames[0])
    const link = first.getByRole('link', { name: 'Fixture chapter 1' })
    expect(link).toHaveAttribute('href', '/story/ch-1')
    const line = first.getByText(/^Fixture history 1/).textContent!
    expect(SIX[0].history!.startsWith(line.replace(/…$/, ''))).toBe(true)
    expect(first.getByText('Chapter 1 of 6')).toBeInTheDocument()
  })

  it('treats sketches as decoration: hidden from assistive tech and labelled as decoration', async () => {
    renderStory()
    const region = await screen.findByRole('region', { name: /Story chapters/ })
    const sketches = region.querySelectorAll('svg[data-sketch]')
    expect(sketches).toHaveLength(6)
    sketches.forEach((s) => expect(s).toHaveAttribute('aria-hidden', 'true'))
    expect(within(region).queryAllByRole('img')).toHaveLength(0)
    expect(within(region).getAllByText('Pen sketch, decoration only')).toHaveLength(6)
    expect(region.querySelectorAll('img')).toHaveLength(0) // no photo rows exist for chapters
  })

  it('lets vertical page scrolling through on touch (touch-action pan-y)', async () => {
    renderStory()
    const region = await screen.findByRole('region', { name: /Story chapters/ })
    expect(region.style.touchAction).toBe('pan-y')
    expect(region).toHaveAttribute('tabindex', '0')
  })

  it('moves frame by frame with the arrow buttons and the arrow keys', async () => {
    renderStory()
    const region = await screen.findByRole('region', { name: /Story chapters/ })
    region.querySelectorAll<HTMLElement>('[data-frame]').forEach((f, i) => {
      Object.defineProperty(f, 'offsetLeft', { configurable: true, value: 16 + i * 300 })
    })
    const scrollTo = vi.fn()
    region.scrollTo = scrollTo as unknown as typeof region.scrollTo

    expect(screen.getByRole('button', { name: 'Previous chapter' })).toBeDisabled()
    await userEvent.click(screen.getByRole('button', { name: 'Next chapter' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 300, behavior: 'smooth' })

    region.scrollLeft = 300
    fireEvent.scroll(region)
    expect(await screen.findByText('Frame 2 of 6')).toBeInTheDocument()
    fireEvent.keyDown(region, { key: 'ArrowRight' })
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 600, behavior: 'smooth' })
    fireEvent.keyDown(region, { key: 'ArrowLeft' })
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' })
    fireEvent.keyDown(region, { key: 'End' })
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 1500, behavior: 'smooth' })
    await userEvent.click(screen.getByRole('button', { name: 'Previous chapter' }))
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 0, behavior: 'smooth' })
  })

  it('switches between gallery and list, and keeps the choice in the URL', async () => {
    const { router } = renderStory()
    const gallery = await screen.findByRole('button', { name: 'Gallery' })
    expect(gallery).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('region', { name: /Story chapters/ })).toBeNull()
    const list = screen.getByRole('heading', { name: 'Chapters' }).closest('section')!
    expect(within(list).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(SIX.map((c) => `/story/${c.chapter_id}`))
    expect(router.state.location.search).toBe('?view=list')
  })

  it('defaults to the list when reduced motion is on, without parallax or smooth scrolling', async () => {
    media.reduce = true
    renderStory()
    expect(await screen.findByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('region', { name: /Story chapters/ })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Gallery' }))
    const region = await screen.findByRole('region', { name: /Story chapters/ })
    const scrollTo = vi.fn()
    region.scrollTo = scrollTo as unknown as typeof region.scrollTo
    await userEvent.click(screen.getByRole('button', { name: 'Next chapter' }))
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: 'auto' }))
  })

  it('offers screen reader and keyboard users a first link that switches to the list', async () => {
    renderStory()
    const skip = await screen.findByRole('link', { name: 'Read the chapters as a list' })
    await userEvent.click(skip)
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('link', { name: 'Read the chapters as a list' })).toBeNull()
  })

  it('shows an empty state when there are no chapters', async () => {
    renderStory(storyClient([]))
    expect(await screen.findByRole('heading', { name: 'No chapters up yet' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Gallery' })).toBeNull()
  })

  it('shows an error with a retry that loads again', async () => {
    const client: Pick<ApiClient, 'story'> = {
      story: vi
        .fn()
        .mockRejectedValueOnce(new ApiError('unreachable', 'JamSphere cannot reach its server right now.', 0))
        .mockResolvedValueOnce({ count: 6, chapters: SIX }),
    }
    renderStory(client)
    expect(await screen.findByRole('heading', { name: 'The chapters did not load' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('region', { name: /Story chapters/ })).toBeInTheDocument()
    expect(client.story).toHaveBeenCalledTimes(2)
  })

  it('never shows a number that looks like a score', async () => {
    renderStory()
    await screen.findByRole('region', { name: /Story chapters/ })
    expect(document.body.textContent).not.toMatch(/score|%|\d\.\d{2}/i)
  })
})

describe('/story/:chapterId', () => {
  const chapterClient = (c: Chapter | ApiError): Pick<ApiClient, 'chapter'> => ({
    chapter: vi.fn(async () => {
      if (c instanceof ApiError) throw c
      return c
    }),
  })
  const renderChapter = (client: Pick<ApiClient, 'chapter'>, id = 'ch-1') =>
    renderWithRouter(<StoryChapter client={client} />, { path: '/story/:chapterId', at: `/story/${id}` })

  it('shows title, history, culture, the source note and link, and hides empty food notes', async () => {
    renderChapter(chapterClient(chapter(1)))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fixture chapter 1' })).toBeInTheDocument()
    expect(screen.getByText(SIX[0].history!)).toBeInTheDocument()
    expect(screen.getByText('Fixture culture 1.')).toBeInTheDocument()
    expect(screen.queryByText('Food and authentic things')).toBeNull()
    const source = screen.getByRole('link', { name: /^example\.org/ })
    expect(source).toHaveAttribute('href', 'https://example.org/1')
    expect(source).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByRole('link', { name: /Back to the story gallery/ })).toHaveAttribute('href', '/story')
  })

  it('shows food notes when the chapter has them', async () => {
    renderChapter(chapterClient(chapter(5, { food_notes: 'Fixture food.' })), 'ch-5')
    expect(await screen.findByText('Food and authentic things')).toBeInTheDocument()
    expect(screen.getByText('Fixture food.')).toBeInTheDocument()
  })

  it('says plainly when the chapter does not exist', async () => {
    renderChapter(chapterClient(new ApiError('chapter_not_found', 'nope', 404)), 'nope')
    expect(await screen.findByRole('heading', { name: 'Not in the story' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })

  it('retries after a failed load', async () => {
    const client: Pick<ApiClient, 'chapter'> = {
      chapter: vi.fn().mockRejectedValueOnce(new ApiError('unreachable', 'Server down.', 0)).mockResolvedValueOnce(chapter(2)),
    }
    renderChapter(client, 'ch-2')
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Fixture chapter 2' })).toBeInTheDocument()
  })

  it('falls back to the chapter from GET /api/story when the chapter request fails', async () => {
    const client = { ...chapterClient(new ApiError('core_api_unreachable', 'Offline.', 0)), ...storyClient() }
    renderChapter(client, 'ch-4')
    expect(await screen.findByRole('heading', { level: 1, name: 'Fixture chapter 4' })).toBeInTheDocument()
    expect(client.story).toHaveBeenCalledTimes(1)
  })

  it('offline with nothing cached says the chapter needs a connection and links back to Story', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      const client = {
        ...chapterClient(new ApiError('core_api_unreachable', 'Offline.', 0)),
        story: vi.fn(async () => {
          throw new ApiError('core_api_unreachable', 'Offline.', 0)
        }),
      }
      renderChapter(client, 'ch-4')
      expect(await screen.findByRole('heading', { name: 'This chapter needs a connection' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: /Back to the story gallery/ })).toHaveAttribute('href', '/story')
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
    } finally {
      online.mockRestore()
    }
  })

  it('does not look in the Story list for a chapter the server says does not exist', async () => {
    const client = { ...chapterClient(new ApiError('chapter_not_found', 'nope', 404)), ...storyClient() }
    renderChapter(client, 'ch-1')
    expect(await screen.findByRole('heading', { name: 'Not in the story' })).toBeInTheDocument()
    expect(client.story).not.toHaveBeenCalled()
  })

  it('is routed in the app and calls GET /api/story/:id', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/api/story/ch-3')) return new Response(JSON.stringify(chapter(3)), { status: 200 })
      return new Response(JSON.stringify({ status: 'ok' }), { status: 200 })
    })
    renderApp('/story/ch-3')
    expect(await screen.findByRole('heading', { level: 1, name: 'Fixture chapter 3' })).toBeInTheDocument()
    await waitFor(() => expect(spy.mock.calls.some(([u]) => String(u).endsWith('/api/story/ch-3'))).toBe(true))
  })
})

describe('/story gallery photos', () => {
  /** Fictional fixture credits; not real photos. */
  const pic = (place: string, order: number, over: Partial<Photo> = {}): ChapterPhoto => ({
    place_id: place,
    order,
    photo: { file: `${place}.jpg`, caption: `Caption ${place}`, credit: `Fixture author ${place}`, license: 'CC BY 4.0', source_url: `https://example.org/${place}`, ...over },
  })

  it('shows each chapter’s order-1 photo, cropped in the fixed frame, with credit, licence and source', async () => {
    const chapters = [
      chapter(1, { photos: [pic('second', 2), pic('first', 1)] }),
      chapter(2, { photos: [pic('nosource', 1, { source_url: null })] }),
      chapter(3, { photos: [] }),
      chapter(4, { photos: [{ place_id: 'gone', order: 1, photo: null }, pic('later', 2)] }),
    ]
    renderStory(storyClient(chapters))
    const region = await screen.findByRole('region', { name: /Story chapters/ })
    const frames = within(region).getAllByRole('listitem')

    const img = frames[0].querySelector('img[data-frame-photo]')!
    expect(img).toHaveAttribute('src', '/media/first.jpg')
    expect(img).toHaveClass('object-cover', 'h-full', 'w-full')
    expect(img.closest('.aspect-\\[4\\/3\\]')).not.toBeNull()
    expect(frames[0]).toHaveTextContent('Photo: Fixture author first · CC BY 4.0')
    expect(within(frames[0]).getByRole('link', { name: /source/ })).toHaveAttribute('href', 'https://example.org/first')
    expect(within(frames[0]).queryByText('Pen sketch, decoration only')).not.toBeInTheDocument()
    expect(frames[0].querySelector('svg[data-sketch]')).toBeNull()

    expect(frames[1]).toHaveTextContent('Photo: Fixture author nosource · CC BY 4.0')
    expect(within(frames[1]).queryByRole('link', { name: /source/ })).not.toBeInTheDocument()

    // No photo, or the order-1 photo missing: the sketch and its label stay.
    for (const f of [frames[2], frames[3]]) {
      expect(f.querySelector('img')).toBeNull()
      expect(f.querySelector('svg[data-sketch]')).not.toBeNull()
      expect(within(f).getByText('Pen sketch, decoration only')).toBeInTheDocument()
    }
    // One keyboard and screen-reader link per chapter; the frame's copy is hidden from both.
    expect(within(frames[0]).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['https://example.org/first', '/story/ch-1'])
    expect(frames[0].querySelector('a[aria-hidden="true"]')).toHaveAttribute('tabindex', '-1')
  })
})

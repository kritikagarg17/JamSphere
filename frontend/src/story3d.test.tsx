import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ApiClient, Chapter, ChapterPhoto } from './lib/api'
import { Story } from './pages/Story'
import { StoryChapter } from './pages/StoryChapter'
import { frameItems, missingPhotos } from './story/corridor/frames'
import {
  coverCrop, damp, easeInOutCubic, easeInOutSine, easeOutQuart, focusPose, frameCount, framePlacement, glide,
  nearestStation, nextStation, poseVectors, RING, shortestDelta, slots, SMOOTH_TAU_S, stationAngle, textureSize,
  WALK_RADIUS, walkPose, wrapAngle,
} from './story/corridor/geometry'
import type { Corridor, CorridorOptions } from './story/corridor/scene'
import { canUseWebGL } from './story/corridor/webgl'
import type { LoadScene } from './story/StoryCorridor'
import { media } from './test/setup'
import { renderWithRouter } from './test/render'

const PI = Math.PI
const close = (a: number, b: number, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(eps)

/** Fictional fixture photos and chapters; not real credits. */
const photo = (place: string, order: number): ChapterPhoto => ({
  place_id: place,
  order,
  photo: { file: `${place}.jpg`, caption: `Caption ${place}`, credit: `Fixture author ${place}`, license: 'CC BY 4.0', source_url: `https://example.org/${place}` },
})
function chapter(n: number, photos: ChapterPhoto[] = [photo(`p${n}a`, 1)]): Chapter {
  return {
    chapter_id: `ch-${n}`, title: `Fixture chapter ${n}`, history: `Fixture history ${n}.`, culture: null, food_notes: null,
    source_url: `https://example.org/${n}`, source_note: `Fixture source ${n}`, photos,
  }
}
const SIX = [1, 2, 3, 4, 5, 6].map((n) => chapter(n))
const client = (chapters = SIX): Pick<ApiClient, 'story'> => ({ story: vi.fn(async () => ({ count: chapters.length, chapters })) })

function fakeScene() {
  const opts: { last?: CorridorOptions } = {}
  const corridor: Corridor = {
    frames: 22, textures: 6, walkBy: vi.fn(), step: vi.fn(), select: vi.fn(() => null), back: vi.fn(() => false),
    resize: vi.fn(), setVisible: vi.fn(), dispose: vi.fn(),
  }
  const load: LoadScene = vi.fn(async () => ({
    createCorridor: (_c: HTMLCanvasElement, o: CorridorOptions) => {
      opts.last = o
      return corridor
    },
  }))
  return { load, corridor, opts }
}

function renderStory({ webgl = true, load, at = '/story' }: { webgl?: boolean; load?: LoadScene; at?: string } = {}) {
  return renderWithRouter(<Story client={client()} webgl={() => webgl} loadScene={load} />, { path: '/story', at })
}
const pressed = () => screen.getAllByRole('button', { pressed: true }).map((b) => b.textContent)

describe('corridor angle maths', () => {
  it('wraps angles into (-π, π] and finds the short way round', () => {
    close(wrapAngle(3 * PI), PI)
    close(wrapAngle(-PI), PI)
    close(wrapAngle(2 * PI + 0.5), 0.5)
    close(shortestDelta(0.1, 2 * PI - 0.1), -0.2)
    close(shortestDelta(-PI + 0.1, PI - 0.1), -0.2)
  })

  it('repeats the items round the ring to a modest frame count, alternating walls', () => {
    expect(frameCount(11)).toBe(22)
    expect(frameCount(6)).toBe(24)
    expect(frameCount(40)).toBe(40)
    expect(frameCount(0)).toBe(0)
    const s = slots(4)
    expect(s.map((x) => x.wall)).toEqual(['outer', 'inner', 'outer', 'inner'])
    s.forEach((x, i) => close(x.angle, (i * PI) / 2))
  })

  it('hangs outer frames facing the middle and inner frames facing out', () => {
    const [outer, inner] = slots(2)
    const o = framePlacement(outer)
    expect(o.x).toBeCloseTo(RING.outer - 0.06)
    expect([o.lookX, o.lookZ]).toEqual([0, 0])
    const i = framePlacement(inner) // angle π
    expect(i.x).toBeCloseTo(-(RING.inner + 0.04))
    expect(i.lookX).toBeLessThan(i.x) // looks further out than it sits
  })

  it('puts the walking camera on the centre line looking along the ring', () => {
    const v = poseVectors(walkPose(0))
    close(v.x, WALK_RADIUS)
    close(v.z, 0)
    close(v.dirX, 0)
    close(v.dirZ, 1) // tangent at θ = 0
    const side = poseVectors({ theta: 0, radius: 7, yaw: PI / 2 })
    close(side.dirX, 1) // facing the outer wall
  })

  it('stands in front of a frame, facing its wall, and unwraps to the nearest turn', () => {
    const [outer, inner] = slots(2)
    const p = focusPose(outer, 4 * PI + 0.2)
    close(p.theta, 4 * PI)
    expect(p.radius).toBeCloseTo(RING.outer - RING.focusDistance)
    expect(p.yaw).toBeCloseTo(PI / 2)
    const q = focusPose(inner, 0)
    expect(Math.abs(q.theta)).toBeCloseTo(PI)
    expect(q.yaw).toBeCloseTo(-PI / 2)
    close(stationAngle(outer), -RING.lead)
  })

  it('snaps to the next station ahead or behind, wrapping round the ring', () => {
    const st = [0, 1, 2, 3]
    close(nextStation(0, st, 1), 1)
    close(nextStation(0.5, st, -1), 0)
    close(nextStation(3.5, st, 1), 2 * PI) // wraps to station 0 one turn on
    close(nextStation(0, st, -1), -2 * PI + 3)
    close(nextStation(10 * PI + 1, st, 1), 10 * PI + 2) // works on an unwrapped angle
    expect(nextStation(1, [], 1)).toBe(1)
    expect(nearestStation(2 * PI - 0.1, st)).toBe(0)
    expect(nearestStation(2.6, st)).toBe(3)
  })

  it('follows with a 0.36 s time constant, independent of frame rate', () => {
    close(damp(0, 1, SMOOTH_TAU_S), 1 - Math.exp(-1))
    let a = 0
    for (let i = 0; i < 10; i++) a = damp(a, 1, SMOOTH_TAU_S / 10)
    close(a, damp(0, 1, SMOOTH_TAU_S), 1e-12)
  })

  it('glides with a different ease per axis and lands exactly', () => {
    const from = { theta: 0, radius: 6.75, yaw: 0 }
    const to = { theta: 1, radius: 6, yaw: PI / 2 }
    expect(glide(from, to, 0)).toEqual(from)
    expect(glide(from, to, 1)).toEqual(to)
    expect(glide(from, to, 2)).toEqual(to)
    const mid = glide(from, to, 0.25)
    close(mid.theta, easeInOutCubic(0.25))
    close((mid.radius - 6.75) / -0.75, easeOutQuart(0.25))
    close(mid.yaw / (PI / 2), easeInOutSine(0.25))
    expect(easeOutQuart(0.25)).toBeGreaterThan(easeInOutSine(0.25)) // the step leads, the turn follows
  })

  it('draws photos no wider than 1024 px and crops them like cover', () => {
    expect(textureSize(3864, 2576)).toEqual({ width: 1024, height: 683 })
    expect(textureSize(800, 600)).toEqual({ width: 800, height: 600 })
    expect(textureSize(0, 10)).toEqual({ width: 0, height: 0 })
    expect(coverCrop(4000, 2000, 4 / 3)).toEqual({ sx: (4000 - 2000 * (4 / 3)) / 2, sy: 0, sw: 2000 * (4 / 3), sh: 2000 })
    expect(coverCrop(900, 1200, 4 / 3)).toEqual({ sx: 0, sy: (1200 - 675) / 2, sw: 900, sh: 675 })
  })
})

describe('chapter-to-photo mapping', () => {
  it('lists chapters in order with their photos in CSV order, labelled n of total', () => {
    const items = frameItems([
      chapter(1, [photo('b', 2), photo('a', 1)]),
      chapter(2, [photo('c', 1)]),
    ])
    expect(items.map((i) => [i.chapterNumber, i.chapterTotal, i.placeId])).toEqual([[1, 2, 'a'], [1, 2, 'b'], [2, 2, 'c']])
    expect(items[0].photo?.credit).toBe('Fixture author a')
  })

  it('uses the chapter’s sketch for a missing photo and for a chapter with none, and reports the missing id', () => {
    const items = frameItems([
      chapter(1, [{ place_id: 'gone', order: 1, photo: null }]),
      chapter(2, []),
      { ...chapter(3), photos: undefined },
    ])
    expect(items.map((i) => [i.photo, i.sketch])).toEqual([[null, 'steelworks'], [null, 'roundabout'], [null, 'dalma']])
    expect(missingPhotos(items)).toEqual(['gone'])
  })
})

describe('WebGL probe', () => {
  it('is false without WebGL2 (as in jsdom) and true when a context can be made', () => {
    expect(canUseWebGL()).toBe(false)
    const lose = vi.fn()
    vi.stubGlobal('WebGL2RenderingContext', function WebGL2RenderingContext() {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension: () => ({ loseContext: lose }) } as never)
    expect(canUseWebGL()).toBe(true)
    expect(lose).toHaveBeenCalled()
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(canUseWebGL()).toBe(false)
    vi.unstubAllGlobals()
  })
})

describe('/story view toggle and 3D fallback', () => {
  it('defaults to 3D when WebGL works, hides the canvas from screen readers and keeps a skip link', async () => {
    const { load, opts } = fakeScene()
    renderStory({ load })
    await screen.findByRole('region', { name: 'Story corridor' })
    expect(pressed()).toEqual(['3D'])
    expect(document.querySelector('[data-corridor] canvas')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.getByRole('link', { name: 'Read the chapters as a list' })).toBeInTheDocument()
    await waitFor(() => expect(opts.last).toBeDefined())
    expect(opts.last!.maxPixelRatio).toBe(2)
    expect(opts.last!.items).toHaveLength(6)
  })

  it('caps the pixel ratio at 1.5 on phones and shows the swipe hint', async () => {
    media.coarse = true
    const { load, opts } = fakeScene()
    renderStory({ load })
    await waitFor(() => expect(opts.last).toBeDefined())
    expect(opts.last!.maxPixelRatio).toBe(1.5)
    expect(screen.getByText(/Drag sideways to walk\. Swipe up to scroll\./)).toBeInTheDocument()
  })

  it('arrow buttons snap to the next or previous frame', async () => {
    const { load, corridor } = fakeScene()
    renderStory({ load })
    await waitFor(() => expect(load).toHaveBeenCalled())
    await userEvent.click(await screen.findByRole('button', { name: 'Next frame' }))
    await waitFor(() => expect(corridor.step).toHaveBeenCalledWith(1))
    await userEvent.click(screen.getByRole('button', { name: 'Previous frame' }))
    expect(corridor.step).toHaveBeenCalledWith(-1)
  })

  it('falls back to the gallery without a 3D option when WebGL is missing', async () => {
    const { load } = fakeScene()
    renderStory({ webgl: false, load })
    await screen.findByRole('region', { name: /Story chapters/ })
    expect(pressed()).toEqual(['Gallery'])
    expect(screen.queryByRole('button', { name: '3D' })).not.toBeInTheDocument()
    expect(load).not.toHaveBeenCalled()
  })

  it('falls back to the gallery with a note when three.js or the WebGL context fails to start', async () => {
    const load: LoadScene = vi.fn(async () => ({
      createCorridor: () => {
        throw new Error('Error creating WebGL context.')
      },
    }))
    renderStory({ load })
    await screen.findByRole('region', { name: /Story chapters/ })
    expect(screen.getByRole('status')).toHaveTextContent('The 3D corridor could not start on this device')
    expect(screen.queryByRole('button', { name: '3D' })).not.toBeInTheDocument()
  })

  it('also falls back when ?view=3d is asked for but WebGL is missing', async () => {
    renderStory({ webgl: false, at: '/story?view=3d' })
    await screen.findByRole('region', { name: /Story chapters/ })
    expect(pressed()).toEqual(['Gallery'])
  })

  it('defaults to the list under reduced motion even with WebGL, but 3D can still be chosen', async () => {
    media.reduce = true
    const { load } = fakeScene()
    renderStory({ load })
    await screen.findByRole('heading', { name: /chapters/i, level: 2 })
    expect(pressed()).toEqual(['List'])
    expect(load).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: '3D' }))
    await screen.findByRole('region', { name: 'Story corridor' })
  })

  it('switches 3D, Gallery and List, and disposes the scene on leaving 3D', async () => {
    const { load, corridor } = fakeScene()
    renderStory({ load })
    await waitFor(() => expect(load).toHaveBeenCalled())
    await screen.findByRole('button', { name: 'Next frame' })
    await userEvent.click(screen.getByRole('button', { name: 'Gallery' }))
    expect(pressed()).toEqual(['Gallery'])
    await waitFor(() => expect(corridor.dispose).toHaveBeenCalled())
    await userEvent.click(screen.getByRole('button', { name: 'List' }))
    expect(pressed()).toEqual(['List'])
    await userEvent.click(screen.getByRole('button', { name: '3D' }))
    expect(pressed()).toEqual(['3D'])
    await screen.findByRole('region', { name: 'Story corridor' })
  })
})

describe('/story/:id photos', () => {
  it('shows each chapter photo with caption, credit, licence and source', async () => {
    const c = chapter(5, [photo('bistupur', 1), photo('sakchi', 2), { place_id: 'gone', order: 3, photo: null }])
    renderWithRouter(<StoryChapter client={{ chapter: vi.fn(async () => c) }} />, { path: '/story/:chapterId', at: '/story/ch-5' })
    const list = await screen.findByRole('list', { name: 'Photos of Fixture chapter 5' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Photo: Fixture author bistupur · CC BY 4.0')
    expect(within(items[1]).getByRole('link', { name: /source/ })).toHaveAttribute('href', 'https://example.org/sakchi')
  })
})

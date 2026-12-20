import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ICON } from '../components/icons'
import { SketchPlaceholder, type SketchVariant } from '../components/SketchPlaceholder'
import type { Chapter } from '../lib/api'
import { photoSrc } from '../lib/media'
import { useMediaQuery } from '../lib/useMediaQuery'
import { frameItems, type FrameItem } from './corridor/frames'
import type { Corridor, CorridorState } from './corridor/scene'

export type LoadScene = () => Promise<Pick<typeof import('./corridor/scene'), 'createCorridor'>>
const loadScene: LoadScene = () => import('./corridor/scene')

const DRAG_PX = 6
const WHEEL_RAD_PER_PX = 0.0012
const DRAG_RAD_PER_PX = 0.0035
const KEY_RAD = 0.09
const PHONE = '(pointer: coarse), (max-width: 767px)'

/** Serialises a hidden sketch to standalone SVG markup the scene can draw to a texture. */
function sketchMarkup(root: HTMLElement | null, variant: SketchVariant): string | null {
  const svg = root?.querySelector(`svg[data-sketch="${variant}"]`)
  if (!svg) return null
  const clone = svg.cloneNode(true) as SVGElement
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', '1024')
  clone.setAttribute('height', '512')
  clone.setAttribute('style', 'color:#6B5B45;background:#FAF5EA')
  return new XMLSerializer().serializeToString(clone)
}

/**
 * The story as a walk round a ring-shaped corridor. Decoration over the same content as the list:
 * the canvas is aria-hidden, and the controls and the caption below are ordinary buttons and links.
 * Calls onFail when three.js or WebGL cannot start, so the page can fall back to the 2D gallery.
 */
export function StoryCorridor({ chapters, onFail, load = loadScene }: { chapters: Chapter[]; onFail: () => void; load?: LoadScene }) {
  const items = useMemo(() => frameItems(chapters), [chapters])
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const sketches = useRef<HTMLDivElement>(null)
  const corridor = useRef<Corridor | null>(null)
  const failRef = useRef(onFail)
  const drag = useRef<{ id: number; x: number; y: number; lastX: number; moved: boolean } | null>(null)
  const [state, setState] = useState<CorridorState | null>(null)
  const navigate = useNavigate()
  const phone = useMediaQuery(PHONE)

  useEffect(() => {
    failRef.current = onFail
  }, [onFail])

  useEffect(() => {
    const el = canvas.current
    const box = stage.current
    if (!el || !box || items.length === 0) return
    let alive = true
    let c: Corridor | null = null
    let ro: ResizeObserver | null = null
    const onVisibility = () => c?.setVisible(document.visibilityState === 'visible')
    const onWheel = (e: WheelEvent) => {
      if (!c) return
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1
      c.walkBy((e.deltaY + e.deltaX) * unit * WHEEL_RAD_PER_PX)
    }
    load()
      .then((mod) => {
        if (!alive) return
        const phoneNow = window.matchMedia?.(PHONE).matches ?? false
        c = mod.createCorridor(el, {
          items,
          maxPixelRatio: phoneNow ? 1.5 : 2,
          src: (it: FrameItem) => (it.photo ? photoSrc(it.photo) : null),
          sketchSvg: (it: FrameItem) => sketchMarkup(sketches.current, it.sketch),
          onChange: setState,
          onContextLost: () => failRef.current(),
        })
        corridor.current = c
        const fit = () => c?.resize(box.clientWidth, box.clientHeight)
        fit()
        ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit)
        ro?.observe(box)
        document.addEventListener('visibilitychange', onVisibility)
        box.addEventListener('wheel', onWheel, { passive: false })
      })
      .catch(() => {
        if (alive) failRef.current()
      })
    return () => {
      alive = false
      ro?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      box.removeEventListener('wheel', onWheel)
      c?.dispose()
      corridor.current = null
    }
  }, [items, load])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    stage.current?.focus({ preventScroll: true })
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX, moved: false }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > DRAG_PX) {
      d.moved = true
      stage.current?.setPointerCapture?.(e.pointerId)
    }
    if (d.moved) {
      corridor.current?.walkBy(-(e.clientX - d.lastX) * DRAG_RAD_PER_PX)
      d.lastX = e.clientX
    }
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    if (!d || d.id !== e.pointerId || d.moved || !stage.current) return
    const r = stage.current.getBoundingClientRect()
    const hit = corridor.current?.select(e.clientX - r.left, e.clientY - r.top)
    if (hit && 'open' in hit) navigate(`/story/${encodeURIComponent(hit.open)}`)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const c = corridor.current
    if (!c) return
    const walk = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (walk) c.walkBy(walk * KEY_RAD)
    else if (e.key === 'Escape') {
      if (!c.back()) return
    } else return
    e.preventDefault()
  }

  const current = state && state.item >= 0 ? items[state.item] : items[0]
  const missingSketches = [...new Set(items.filter((it) => !it.photo).map((it) => it.sketch))]

  return (
    <section aria-labelledby="corridor-h" className="flex flex-col gap-3" onKeyDown={onKeyDown}>
      <h2 id="corridor-h" className="sr-only">
        Story corridor
      </h2>
      <div
        ref={stage}
        tabIndex={-1}
        data-corridor
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        className="relative -mx-4 h-[58vh] min-h-[20rem] max-h-[38rem] cursor-grab touch-pan-y select-none overflow-hidden bg-paper outline-none active:cursor-grabbing md:mx-0 md:rounded-[1.75rem] md:border md:border-sepia/15 md:shadow-soft"
      >
        <canvas ref={canvas} aria-hidden="true" className="block h-full w-full" />
        {!state && (
          <p className="pointer-events-none absolute inset-0 grid place-items-center font-mono text-sm text-sepia" aria-hidden="true">
            Hanging the frames…
          </p>
        )}
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          {current && (
            <div className="on-picture -ml-2">
              <p className="font-mono text-xs uppercase tracking-[0.12em] text-sepia">
                Chapter {current.chapterNumber} of {current.chapterTotal}
              </p>
              <Link
                to={`/story/${encodeURIComponent(current.chapterId)}`}
                className="inline-flex min-h-11 items-center font-display text-lg font-bold leading-tight tracking-[-0.02em] text-leaf-deep underline decoration-leaf/30 underline-offset-4 hover:decoration-leaf"
              >
                {current.title}
              </Link>
            </div>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          {state && state.mode !== 'walk' && (
            <button
              type="button"
              onClick={() => corridor.current?.back()}
              className="inline-flex size-11 items-center justify-center rounded-full border border-sepia/20 bg-card text-leaf-deep hover:bg-leaf-soft"
              aria-label="Step back from the frame"
            >
              <Undo2 {...ICON} />
            </button>
          )}
          <button
            type="button"
            onClick={() => corridor.current?.step(-1)}
            className="inline-flex size-11 items-center justify-center rounded-full border border-sepia/20 bg-card text-leaf-deep hover:bg-leaf-soft"
            aria-label="Previous frame"
          >
            <ChevronLeft {...ICON} />
          </button>
          <button
            type="button"
            onClick={() => corridor.current?.step(1)}
            className="inline-flex size-11 items-center justify-center rounded-full bg-leaf text-white shadow-soft hover:bg-leaf-deep"
            aria-label="Next frame"
          >
            <ChevronRight {...ICON} />
          </button>
        </div>
      </div>
      <p className="on-picture -ml-2 font-mono text-xs text-sepia" data-corridor-hint>
        {phone
          ? 'Drag sideways to walk. Swipe up to scroll.'
          : 'Scroll, drag or use the arrow keys to walk. Click a frame to look closer, again to open it. Esc steps back.'}
      </p>
      {missingSketches.length > 0 && (
        <div ref={sketches} hidden>
          {missingSketches.map((v) => (
            <SketchPlaceholder key={v} variant={v} />
          ))}
        </div>
      )}
    </section>
  )
}

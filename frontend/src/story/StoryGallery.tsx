import { ChevronLeft, ChevronRight } from 'lucide-react'
import { motion, useScroll, useTransform, type PanInfo } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Link } from 'react-router'
import { ICON } from '../components/icons'
import { PhotoCredit } from '../components/PhotoCredit'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import type { Chapter } from '../lib/api'
import { photoSrc, printedTextCropStyle } from '../lib/media'
import { useReducedMotion } from '../lib/motion'
import { excerpt, firstPhoto, sketchFor } from './excerpt'

const DRAG_CLICK_PX = 6

/** A wire hanger from a picture-rail nail to the frame's top corners. Decoration only. */
function Hanger() {
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="mx-auto block h-6 w-2/3 text-sepia/50" aria-hidden="true">
      <path d="M 2 24 L 50 3 L 98 24" fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <circle cx="50" cy="3" r="2.2" className="fill-sepia" />
    </svg>
  )
}

function Frame({ chapter, index, total, scroller, still }: {
  chapter: Chapter; index: number; total: number; scroller: RefObject<HTMLDivElement | null>; still: boolean
}) {
  const ref = useRef<HTMLLIElement>(null)
  const { scrollXProgress } = useScroll({ container: scroller, target: ref, axis: 'x', offset: ['start end', 'end start'] })
  // Gentle parallax: the photo or sketch drifts a few pixels inside its mat, the plaque a little the other way.
  const sketchX = useTransform(scrollXProgress, [0, 1], [18, -18])
  const plaqueX = useTransform(scrollXProgress, [0, 1], [-6, 6])
  const titleId = `frame-${chapter.chapter_id}`
  const line = excerpt(chapter.history)
  const photo = firstPhoto(chapter)
  const to = `/story/${encodeURIComponent(chapter.chapter_id)}`
  return (
    <li ref={ref} data-frame className="w-[78vw] max-w-[21rem] shrink-0 md:w-[22rem] md:max-w-none">
      <Hanger />
      {/* The frame repeats the plaque's link for pointer users; it is skipped by keyboard and screen readers. */}
      <Link
        to={to}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        className="group block rounded-[10px] outline-offset-4"
      >
        <div className="rounded-[10px] bg-sepia p-2.5 shadow-soft transition-transform duration-200 group-hover:-translate-y-0.5">
          <div className="bg-white p-3 md:p-4">
            <div className="relative aspect-[4/3] overflow-hidden bg-card">
              <motion.div className="absolute inset-[-8%]" style={still ? undefined : { x: sketchX }}>
                {photo ? (
                  <img
                    src={photoSrc(photo)}
                    alt=""
                    loading={index < 2 ? 'eager' : 'lazy'}
                    draggable={false}
                    data-frame-photo
                    style={printedTextCropStyle(photo)}
                    className="h-full w-full object-cover object-center"
                  />
                ) : (
                  <SketchPlaceholder variant={sketchFor(index)} fit="cover" className="h-full w-full" />
                )}
              </motion.div>
            </div>
          </div>
        </div>
      </Link>
      {photo ? (
        <p className="on-picture mx-auto mt-2 text-center font-mono text-[0.7rem] text-sepia">
          {photo.caption && <span className="sr-only">{photo.caption}. </span>}
          <PhotoCredit photo={photo} />
        </p>
      ) : (
        <p className="on-picture mx-auto mt-2 text-center font-mono text-[0.7rem] uppercase tracking-[0.12em] text-sepia" aria-hidden="true">
          Pen sketch, decoration only
        </p>
      )}
      {/* The link is the title, stretched over the whole plaque, so its name matches its visible label. */}
      <motion.div className="group paper-card relative mx-3 mt-3 rounded-2xl border border-sepia/15 p-4 shadow-soft" style={still ? undefined : { x: plaqueX }}>
        <p className="font-mono text-xs text-sepia">
          Chapter {index + 1} of {total}
        </p>
        <h3 id={titleId} className="mt-1 font-display text-xl font-bold leading-tight tracking-[-0.02em] text-leaf-deep">
          <Link
            to={to}
            draggable={false}
            className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-[''] group-hover:underline focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-volt"
          >
            {chapter.title}
          </Link>
        </h3>
        {line && <p className="mt-2 text-sm leading-relaxed text-ink">{line}</p>}
      </motion.div>
    </li>
  )
}

/** Framed chapters on a paper wall. Scroll sideways, drag, use the arrow keys or the arrow buttons. */
export function StoryGallery({ chapters }: { chapters: Chapter[] }) {
  const scroller = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const dragged = useRef(false)
  const [pos, setPos] = useState({ index: 0, atStart: true, atEnd: false })

  const frames = useCallback(() => Array.from(scroller.current?.querySelectorAll<HTMLElement>('[data-frame]') ?? []), [])

  /** Index of the last frame whose left edge has reached the scroll position, and the frame nearest to it. */
  const locate = useCallback(() => {
    const el = scroller.current
    const list = frames()
    if (!el || list.length === 0) return { floor: 0, nearest: 0, between: false }
    const lefts = list.map((f) => f.offsetLeft - list[0].offsetLeft)
    let floor = 0
    // Only frames further right than the last one count, so frames without layout yet all read as frame 1.
    lefts.forEach((l, i) => {
      if (l > lefts[floor] && l <= el.scrollLeft + 8) floor = i
    })
    const next = lefts[floor + 1]
    const nearest = next !== undefined && el.scrollLeft - lefts[floor] > (next - lefts[floor]) / 2 ? floor + 1 : floor
    return { floor, nearest, between: el.scrollLeft > lefts[floor] + 8 }
  }, [frames])


  const measure = useCallback(() => {
    const el = scroller.current
    if (!el) return
    const left = el.scrollLeft
    const atEnd = el.scrollWidth > el.clientWidth && left + el.clientWidth >= el.scrollWidth - 4
    setPos({ index: atEnd ? chapters.length - 1 : locate().floor, atStart: left <= 4, atEnd })
  }, [locate, chapters.length])

  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])

  const goTo = useCallback(
    (i: number) => {
      const el = scroller.current
      const list = frames()
      if (!el || list.length === 0) return
      const target = list[Math.max(0, Math.min(list.length - 1, i))]
      const left = target.offsetLeft - list[0].offsetLeft
      if (typeof el.scrollTo === 'function') el.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' })
      else el.scrollLeft = left
    },
    [frames, reduce],
  )

  const prev = () => {
    const { floor, between } = locate()
    goTo(between ? floor : floor - 1)
  }
  const next = () => goTo(locate().floor + 1)

  const onKeyDown = (e: KeyboardEvent) => {
    const action = { ArrowRight: next, ArrowLeft: prev, Home: () => goTo(0), End: () => goTo(chapters.length - 1) }[e.key]
    if (!action) return
    e.preventDefault()
    action()
  }

  const onPan = (_: PointerEvent, info: PanInfo) => {
    const el = scroller.current
    if (!el) return
    if (Math.abs(info.offset.x) > DRAG_CLICK_PX) dragged.current = true
    el.scrollLeft -= info.delta.x
  }

  const onPanEnd = (_: PointerEvent, info: PanInfo) => {
    // Settle on a frame: a quick flick moves on one, otherwise the nearest frame wins.
    const { floor, nearest } = locate()
    goTo(info.velocity.x < -300 ? floor + 1 : info.velocity.x > 300 ? floor : nearest)
  }

  return (
    <section aria-labelledby="gallery-h" className="flex flex-col gap-3">
      <h2 id="gallery-h" className="sr-only">
        Story gallery
      </h2>
      <div className="relative -mx-4 md:-mx-6">
        {/* Picture rail along the wall. */}
        <div className="pointer-events-none absolute inset-x-0 top-[2px] border-t-2 border-sepia/25" aria-hidden="true" />
        <motion.div
          ref={scroller}
          role="region"
          aria-roledescription="gallery"
          aria-label="Story chapters. Use the left and right arrow keys to move between frames."
          tabIndex={0}
          onKeyDown={onKeyDown}
          onScroll={measure}
          onPointerDownCapture={() => {
            dragged.current = false
          }}
          onClickCapture={(e) => {
            if (dragged.current) {
              e.preventDefault()
              e.stopPropagation()
              dragged.current = false
            }
          }}
          onPan={onPan}
          onPanEnd={onPanEnd}
          style={{ touchAction: 'pan-y', position: 'relative' }}
          className="no-scrollbar relative cursor-grab select-none overflow-x-auto overscroll-x-contain px-4 pb-6 active:cursor-grabbing md:px-6"
        >
          <ol className="flex w-max gap-6 md:gap-10">
            {chapters.map((c, i) => (
              <Frame key={c.chapter_id} chapter={c} index={i} total={chapters.length} scroller={scroller} still={reduce} />
            ))}
          </ol>
        </motion.div>
      </div>
      <div className="flex items-center justify-between gap-4">
        <p className="on-picture -ml-2 font-mono text-sm text-sepia" aria-live="polite">
          Frame {pos.index + 1} of {chapters.length}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={prev}
            disabled={pos.atStart}
            aria-label="Previous chapter"
            className="inline-flex size-11 items-center justify-center rounded-full border border-leaf/50 bg-card text-leaf-deep hover:bg-leaf-soft disabled:opacity-40"
          >
            <ChevronLeft {...ICON} />
          </button>
          <button
            type="button"
            onClick={next}
            disabled={pos.atEnd || pos.index >= chapters.length - 1}
            aria-label="Next chapter"
            className="inline-flex size-11 items-center justify-center rounded-full bg-leaf text-white shadow-soft hover:bg-leaf-deep disabled:opacity-40"
          >
            <ChevronRight {...ICON} />
          </button>
        </div>
      </div>
    </section>
  )
}

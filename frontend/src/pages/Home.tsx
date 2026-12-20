import { BookOpen, Landmark, Mountain, Route, TreePine, Users, UtensilsCrossed, type LucideIcon } from 'lucide-react'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { FeaturedStack } from '../components/FeaturedStack'
import { MediaImg } from '../components/MediaImg'
import { ICON } from '../components/icons'
import { FadeUp, RevealHeadline } from '../components/motion'
import { VERIFICATION_LABELS } from '../content/site'
import { PhotoCredit } from '../components/PhotoCredit'
import { Postmark } from '../components/Postmark'
import { Skeleton } from '../components/Skeleton'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import { TypewriterFact, TypewriterFacts } from '../components/TypewriterFact'
import { VerificationBadge } from '../components/VerificationBadge'
import { api as defaultApi, type ApiClient, type Chapter, type Place, type SitePhoto, type Verification } from '../lib/api'
import { categoryLabel } from '../lib/categories'
import { BUILD_SITE_PHOTOS, CITY_VIEW_ID, HERO_ID, moodCounts, moodLink, sitePhotosNow, teaserPhoto } from '../lib/home'
import { mediaSize, photoSrc } from '../lib/media'
import { excerpt, sketchFor } from '../story/excerpt'


type HomeClient = Pick<ApiClient, 'allPlaces' | 'sitePhotos' | 'story'>

/** Loads one thing for the page; null while loading, an Error when it failed. */
function useOnce<T>(load: (client: HomeClient, signal: AbortSignal) => Promise<T>, client: HomeClient) {
  const [value, setValue] = useState<T | Error | null>(null)
  const run = useEffectEvent((signal: AbortSignal) => load(client, signal))
  useEffect(() => {
    const ctrl = new AbortController()
    run(ctrl.signal).then(
      (v) => setValue(() => v),
      (e) => {
        if (!ctrl.signal.aborted) setValue(e instanceof Error ? e : new Error(String(e)))
      },
    )
    return () => ctrl.abort()
  }, [client])
  return value
}
const ok = <T,>(v: T | Error | null): T | null => (v === null || v instanceof Error ? null : v)

/* ---- 1. Postcard hero ------------------------------------------------------------------ */

/**
 * Banner frame. The steel city photo is 960x359 with its title printed across the lower right; a 7:2 frame with
 * the image anchored to the top keeps about the upper 76 % of it, so the printed text falls outside the frame
 * at every width. Phones get it edge to edge.
 */
const BANNER = 'relative -mx-4 aspect-[7/2] overflow-hidden bg-steel-soft md:mx-0 md:rounded-[1.75rem] md:shadow-soft'

/**
 * The credit line under the banner on phones. It always takes two lines' height (what the credit wraps to on a
 * phone), with or without a photo, so the card below never moves when the photo, its credit or the fallback swaps.
 */
const CREDIT = 'z-20 font-mono text-[0.7rem] leading-snug max-md:min-h-[2lh]'
const CreditSpace = () => <div aria-hidden="true" className={`${CREDIT} md:hidden`} />

function HeroBanner({ photo, failed }: { photo: SitePhoto | null; failed: boolean }) {
  if (!photo && !failed) {
    return (
      <div className="flex flex-col gap-1.5">
        <Skeleton className={`${BANNER} !rounded-none md:!rounded-[1.75rem]`} label="Loading the photo" />
        <CreditSpace />
      </div>
    )
  }
  if (!photo) {
    return (
      <div className="flex flex-col gap-1.5">
        <figure className={`${BANNER} flex items-end gap-4 border-y border-leaf/15 !bg-leaf-soft px-4 md:border md:px-8`} data-testid="home-sketch">
          <SketchPlaceholder variant="steelworks" className="h-full min-w-0 flex-1" />
          <figcaption className="max-w-[12rem] pb-3 font-mono text-xs text-ink md:pb-6 md:text-sm">No photo yet: the steel works, drawn in pen.</figcaption>
        </figure>
        <CreditSpace />
      </div>
    )
  }
  return (
    <figure className="flex flex-col gap-1.5" data-testid="home-photo">
      <div className={BANNER}>
        <div className="grain absolute inset-0">
          <img
            src={photoSrc(photo)}
            {...mediaSize(photo)}
            alt={photo.caption ?? `Photo: ${photo.credit}`}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-top"
          />
        </div>
      </div>
      {/* Credit and licence always visible: under the banner on phones, on its top edge from md up. */}
      <figcaption className={`${CREDIT} text-sepia max-md:on-picture max-md:-ml-2 md:absolute md:left-4 md:top-4 md:max-w-[calc(100%-2rem)] md:rounded-2xl md:bg-card/95 md:px-3 md:py-1 md:text-ink`}>
        {photo.caption && <span className="max-md:sr-only">{photo.caption} · </span>}
        <span data-testid="hero-credit">
          <PhotoCredit photo={photo} />
        </span>
      </figcaption>
    </figure>
  )
}

/** The small tilted print on the paper panel. Square source, so it never runs full width. */
function Polaroid({ photo }: { photo: SitePhoto }) {
  return (
    <figure className="w-32 shrink-0 -rotate-[4deg] bg-white p-1.5 pb-1 shadow-lift md:w-44 md:p-2 md:pb-1.5" data-testid="home-polaroid">
      <div className="grain aspect-square overflow-hidden">
        <MediaImg photo={photo} {...mediaSize(photo)} alt={photo.caption ?? `Photo: ${photo.credit}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      </div>
      <figcaption className="pt-1.5 font-mono text-[0.62rem] leading-snug text-sepia">
        <PhotoCredit photo={photo} />
      </figcaption>
    </figure>
  )
}

/**
 * Wide banner across the top, the paper panel overlapping its lower edge from md up (directly below it on phones).
 * Headline, lead and Plan my day come first in the panel so the button stays above the fold.
 */
function Hero({ hero, cityView, photosFailed }: { hero: SitePhoto | null; cityView: SitePhoto | null; photosFailed: boolean }) {
  return (
    <section aria-label="Welcome" data-testid="home-welcome" className="relative flex flex-col gap-3 md:gap-0">
      <HeroBanner photo={hero} failed={photosFailed} />
      <Card className="relative z-10 grid gap-5 !p-5 md:mx-6 md:-mt-10 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-8 md:!p-9 lg:mx-10">
        <div className="flex flex-col gap-4 md:col-start-2 md:row-start-1">
          <RevealHeadline
            lines={['Build your day', 'in Jamshedpur.']}
            className="font-display text-[2.6rem] font-extrabold leading-[0.92] tracking-[-0.045em] text-leaf-deep sm:text-6xl xl:text-7xl"
          />
          <FadeUp step={2}>
            <p className="max-w-xl text-lg text-ink">
              Say how long you have and who is with you. We line up the stops, the autos between them and roughly what each leg costs.
            </p>
          </FadeUp>
          <FadeUp step={3}>
            <Button to="/plan" icon={<Route {...ICON} />}>
              Plan my day
            </Button>
          </FadeUp>
        </div>
        <div className="flex items-start justify-between gap-4 md:contents">
          {cityView ? (
            <div className="md:col-start-1 md:row-start-1 md:-mt-20">
              <Polaroid photo={cityView} />
            </div>
          ) : (
            <span className="md:hidden" />
          )}
          <Postmark cancel size={72} tilt={-8} className="shrink-0 md:col-start-3 md:row-start-1 md:h-[104px] md:w-auto" />
        </div>
        <FadeUp step={4} className="flex flex-col gap-3 md:col-span-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-t border-dashed border-sepia/30 pt-3 font-mono text-sm text-ink">
            <p>Jamshedpur, Jharkhand</p>
            <p lang="hi">इस्पात · उद्योग · आधुनिकता</p>
          </div>
          <TypewriterFacts className="!grid-cols-3 !gap-x-4">
            <TypewriterFact label="Arrive at" value="Tatanagar Jn" />
            <TypewriterFact label="Best months" value="Oct to Mar" />
            <TypewriterFact label="Get around" value="Shared autos" />
          </TypewriterFacts>
        </FadeUp>
      </Card>
    </section>
  )
}

/* ---- 2. Browse by mood ----------------------------------------------------------------- */

const MOOD_ICON: Record<string, LucideIcon> = {
  food: UtensilsCrossed, heritage: Landmark, nature: TreePine, family: Users, adventure: Mountain,
}
const STAMP_FACE = ['bg-leaf-soft', 'bg-card', 'bg-steel-soft', 'bg-paper', 'bg-leaf-soft']
const TILT = ['-rotate-[3deg]', 'rotate-[2deg]', '-rotate-[1.5deg]', 'rotate-[3deg]', '-rotate-[2deg]', 'rotate-[1.5deg]']

function MoodStamps({ places }: { places: Place[] | null }) {
  const moods = places ? moodCounts(places) : null
  return (
    <section aria-labelledby="mood-h" className="flex flex-col gap-5">
      <SectionHead id="mood-h" kicker="Browse by mood" title="What kind of day is it?" />
      {!moods ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-40" label={i === 0 ? 'Loading moods' : undefined} />)}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-x-4 gap-y-6 px-1 sm:grid-cols-3 lg:grid-cols-5 lg:gap-6">
          {moods.map(({ id, count }, i) => {
            const Icon = MOOD_ICON[id] ?? Landmark
            return (
              <li key={id} className={i % 2 ? 'lg:mt-6' : ''}>
                <Link
                  to={moodLink(id)}
                  data-testid={`mood-${id}`}
                  className={`stamp-shadow group block ${TILT[i % TILT.length]} transition-transform duration-200 hover:rotate-0 focus-visible:rotate-0 motion-reduce:transition-none`}
                >
                  <span className="stamp block">
                    <span className={`relative flex min-h-32 flex-col justify-between gap-3 border border-sepia/25 p-3 ${STAMP_FACE[i % STAMP_FACE.length]}`}>
                      <span className="flex items-start justify-between gap-2">
                        <Icon {...ICON} size={26} className="text-leaf-deep" />
                        <span className="text-right font-display text-3xl font-extrabold leading-none tracking-[-0.04em] text-ink">
                          {count}
                        </span>
                      </span>
                      <span className="flex flex-col">
                        <span className="font-display text-xl font-bold leading-tight text-leaf-deep group-hover:underline">{categoryLabel(id)}</span>
                        <span className="font-mono text-[0.7rem] uppercase tracking-[0.12em] text-sepia">
                          {count === 1 ? '1 place' : `${count} places`}
                        </span>
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/* ---- shared bits --------------------------------------------------------------------- */

function SectionHead({ id, kicker, title, onLeaf = false }: { id: string; kicker: string; title: string; onLeaf?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <p className={`font-mono text-xs uppercase tracking-[0.16em] ${onLeaf ? 'text-leaf-soft' : 'on-picture -ml-2 text-sepia'}`}>{kicker}</p>
      <h2 id={id} className={`font-display text-3xl font-extrabold leading-none tracking-[-0.035em] md:text-4xl ${onLeaf ? 'text-white' : 'text-leaf-deep'}`}>
        {title}
      </h2>
    </div>
  )
}

/* ---- 3. Iconic places ------------------------------------------------------------------ */

function Iconic({ places }: { places: Place[] | null }) {
  const iconic = useMemo(() => places?.filter((p) => p.iconic) ?? [], [places])
  if (places && iconic.length === 0) return null
  return (
    <section aria-labelledby="iconic-h" className="flex flex-col gap-5">
      <SectionHead id="iconic-h" kicker="Iconic places" title="The ones people ask about" />
      {places ? <FeaturedStack places={iconic} /> : <Skeleton className="h-72 w-full rounded-[1.75rem]" label="Loading iconic places" />}
    </section>
  )
}

/* ---- 4. Plan my day in three steps ----------------------------------------------------- */

const STEPS = [
  { n: 1, title: 'Choose', text: 'Pick the area, what you like, who is with you and how many hours you have.' },
  { n: 2, title: 'Shape', text: 'We order the stops around opening hours, time at each place and travel between them.' },
  { n: 3, title: 'Review', text: 'See the timeline with each travel leg, its rough fare and a reason for every stop. Save it for later.' },
]

function ThreeSteps() {
  return (
    <section aria-labelledby="steps-h" className="on-leaf overflow-hidden rounded-[1.75rem] bg-leaf p-6 text-white shadow-soft md:p-10">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <SectionHead id="steps-h" kicker="Plan my day" title="Three steps, one realistic day" onLeaf />
        <Link
          to="/plan"
          className="inline-flex min-h-11 items-center gap-2 self-start rounded-full bg-white px-5 text-[0.95rem] font-semibold text-leaf-deep shadow-soft transition-colors hover:bg-leaf-soft md:self-auto"
        >
          <Route {...ICON} />
          Start planning
        </Link>
      </div>
      <ol className="mt-8 grid gap-6 md:grid-cols-3 md:gap-0">
        {STEPS.map((s, i) => (
          <li key={s.n} className="relative flex gap-4 md:flex-col md:pr-8">
            {i < STEPS.length - 1 && (
              <span aria-hidden="true" className="absolute left-5 top-11 bottom-[-1.5rem] border-l-2 border-dotted border-leaf-soft/60 md:left-11 md:right-0 md:top-5 md:bottom-auto md:border-l-0 md:border-t-2" />
            )}
            <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-spark font-mono text-sm font-bold text-ink">{s.n}</span>
            <span className="flex flex-col gap-1">
              <span className="font-display text-2xl font-bold">{s.title}</span>
              <span className="max-w-xs text-leaf-soft">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

/* ---- 5. Story teaser ------------------------------------------------------------------- */

/**
 * Chapter 1 with its first photo that Home does not already show (see teaserPhoto), else the chapter 1 pen sketch.
 * Only text and a picture: the 3D view lives on /story and is never loaded here.
 * shownFiles is null while the site photos load, so the teaser never swaps its picture after showing one.
 */
function StoryTeaser({ chapter, shownFiles }: { chapter: Chapter | null | undefined; shownFiles: string[] | null }) {
  if (chapter === null) return null
  if (chapter === undefined || shownFiles === null) return <Skeleton className="h-72 w-full rounded-[1.75rem]" label="Loading the story" />
  const photo = teaserPhoto(chapter, shownFiles)
  return (
    <section aria-labelledby="story-h" className="grid items-center gap-4 md:grid-cols-[1.2fr_1fr] md:gap-0">
      <figure className="flex flex-col gap-2 md:pr-0">
        {photo ? (
          <div className="grain aspect-[16/10] overflow-hidden rounded-[1.75rem] bg-steel-soft shadow-soft">
            <MediaImg photo={photo} {...mediaSize(photo)} alt={photo.caption ?? chapter.title} loading="lazy" decoding="async" className="h-full w-full object-cover object-[50%_35%] sepia-[0.2]" />
          </div>
        ) : (
          <div className="aspect-[16/10] rounded-[1.75rem] bg-leaf-soft p-6" data-testid="teaser-sketch">
            <SketchPlaceholder variant={sketchFor(0)} className="h-full w-full" />
          </div>
        )}
        {photo ? (
          <figcaption className="on-picture font-mono text-[0.7rem] text-sepia">
            <PhotoCredit photo={photo} />
          </figcaption>
        ) : (
          <figcaption className="on-picture font-mono text-[0.7rem] uppercase tracking-[0.12em] text-sepia">Pen sketch, decoration only</figcaption>
        )}
      </figure>
      <Card className="relative flex flex-col gap-4 md:-ml-16 md:rotate-[1deg]">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-sepia">The Jamshedpur story · Chapter 1</p>
        <h2 id="story-h" className="font-display text-3xl font-extrabold leading-[0.95] tracking-[-0.035em] text-leaf-deep">
          {chapter.title}
        </h2>
        {excerpt(chapter.history, 180) && <p className="text-ink">{excerpt(chapter.history, 180)}</p>}
        <Button to="/story" variant="secondary" icon={<BookOpen {...ICON} />} className="self-start">
          Read the story
        </Button>
        <p className="text-sm text-sepia">Opens as a 3D walk-through where your device supports it, otherwise as framed chapters or a list.</p>
      </Card>
    </section>
  )
}

/* ---- 6. How we label information ------------------------------------------------------- */

/** Shared with About, so both explain the labels in the same words. */
const LABELS = VERIFICATION_LABELS

function LabelGuide({ places }: { places: Place[] | null }) {
  const counts = useMemo(() => {
    const m = new Map<Verification, number>()
    for (const p of places ?? []) m.set(p.verification ?? 'unverified', (m.get(p.verification ?? 'unverified') ?? 0) + 1)
    return m
  }, [places])
  return (
    <section aria-labelledby="labels-h" className="rounded-[1.75rem] border-2 border-dashed border-sepia/30 bg-paper/95 p-6 md:p-10">
      <div className="grid gap-8 md:grid-cols-[1fr_1.6fr]">
        <div className="flex flex-col gap-3">
          <SectionHead id="labels-h" kicker="How we label information" title="What the badges mean" />
          <p className="text-ink">
            Every place shows how sure we are about it. Travel times in a plan are estimates from the distance between
            areas, and fares are ranges from published auto and cab rates or our own estimate. Both are approximate:
            check a maps app or the driver before you travel.
          </p>
        </div>
        <dl className="flex flex-col divide-y divide-dashed divide-sepia/25">
          {LABELS.map(({ status, text }) => (
            <div key={status} className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-5">
              <dt className="flex shrink-0 flex-col gap-1 sm:w-40">
                <VerificationBadge status={status} lastVerified={null} withDate={false} />
                {places && (
                  <span className="font-mono text-xs text-sepia" data-testid={`label-count-${status}`}>
                    {counts.get(status) ?? 0} of {places.length} places
                  </span>
                )}
              </dt>
              <dd className="text-ink">{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

/* ---- page -------------------------------------------------------------------------------- */

/**
 * initialPhotos: the site photos built into the app from place_media.csv (see vite.config), shown on first render
 * with their credit so the hero needs no API round trip. The API's answer replaces them when it arrives; if the
 * API fails they stay. null: wait for the API, as before.
 */
export function Home({ client = defaultApi, initialPhotos = BUILD_SITE_PHOTOS }: { client?: HomeClient; initialPhotos?: SitePhoto[] | null }) {
  const photos = useOnce((c, s) => c.sitePhotos(s), client)
  const placesRes = useOnce((c, s) => c.allPlaces({}, s), client)
  const storyRes = useOnce((c, s) => c.story(s), client)

  const sitePhotos = sitePhotosNow(photos, initialPhotos)
  const hero = sitePhotos?.find((p) => p.id === HERO_ID) ?? null
  const cityView = sitePhotos?.find((p) => p.id === CITY_VIEW_ID) ?? null
  const photosDone = sitePhotos !== null
  const places = ok(placesRes)
  const chapters = ok(storyRes)?.chapters
  // undefined while loading, null when there is no chapter to show.
  const chapter = storyRes === null ? undefined : (chapters?.[0] ?? null)

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-14 overflow-x-clip px-4 pt-3 md:gap-20 md:px-6 md:pt-4">
      <Hero hero={hero} cityView={cityView} photosFailed={photosDone && !hero} />
      {placesRes instanceof Error ? null : <MoodStamps places={places} />}
      {placesRes instanceof Error ? null : <Iconic places={places} />}
      <ThreeSteps />
      <StoryTeaser chapter={chapter} shownFiles={photosDone ? [hero, cityView].flatMap((p) => (p ? [p.file] : [])) : null} />
      <LabelGuide places={places} />
    </div>
  )
}

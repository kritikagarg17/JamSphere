import { ArrowLeft, RotateCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { PhotoGallery } from '../components/PhotoGallery'
import { ICON } from '../components/icons'
import { Skeleton } from '../components/Skeleton'
import { StorySection } from '../components/StorySection'
import { chapterCrumbs } from '../content/site'
import { api as defaultApi, ApiError, type ApiClient, type Chapter } from '../lib/api'
import { CHAPTER_OFFLINE, isOffline } from '../lib/online'
import { Page } from './Page'

type Loaded = { id: string; attempt: number } & (
  | { status: 'ok'; chapter: Chapter }
  | { status: 'error'; error: ApiError }
  | { status: 'offline' }
)

type Client = Pick<ApiClient, 'chapter'> & Partial<Pick<ApiClient, 'story'>>

const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError('unknown', String(e), 0))

/**
 * GET /api/story/<id>; when that fails for any reason but "no such chapter", the chapter from GET /api/story (offline,
 * the service worker answers that from its cache). With neither and no connection: 'offline'.
 */
async function loadChapter(client: Client, id: string, signal: AbortSignal): Promise<{ status: 'ok'; chapter: Chapter } | { status: 'error'; error: ApiError } | { status: 'offline' }> {
  let error: ApiError
  try {
    return { status: 'ok', chapter: await client.chapter(id, signal) }
  } catch (e) {
    error = asApiError(e)
  }
  if (error.code === 'chapter_not_found' || signal.aborted) return { status: 'error', error }
  const fromList = await client
    .story?.(signal)
    .then((body) => (Array.isArray(body?.chapters) ? body.chapters.find((c) => c.chapter_id === id) : undefined))
    .catch(() => undefined)
  if (fromList) return { status: 'ok', chapter: fromList }
  return isOffline() ? { status: 'offline' } : { status: 'error', error }
}

const back = (
  <Link to="/story" className="on-picture -ml-2 inline-flex min-h-11 items-center gap-2 self-start font-medium text-leaf hover:underline">
    <ArrowLeft {...ICON} /> Back to the story gallery
  </Link>
)

/** One chapter: its photos with credits, title, history, culture, food notes when present, and its source. */
export function StoryChapter({ client = defaultApi }: { client?: Client }) {
  const { chapterId = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    void loadChapter(client, chapterId, ctrl.signal).then((result) => {
      if (!ctrl.signal.aborted) setLoaded({ id: chapterId, attempt, ...result })
    })
    return () => ctrl.abort()
  }, [client, chapterId, attempt])

  const state = loaded?.id === chapterId && loaded.attempt === attempt ? loaded : null
  if (!state) {
    return (
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-10 md:px-6" aria-busy="true">
        <Skeleton className="h-14 w-3/4 md:w-1/2" label="Loading chapter" />
        <Skeleton className="h-48 w-full rounded-[1.75rem]" />
      </div>
    )
  }

  if (state.status === 'offline') {
    return (
      <Page lines={['You are', 'offline']}>
        <EmptyState sketch="roundabout" title={CHAPTER_OFFLINE}>
          <p className="text-ink">It was not opened on this device before. The chapters you have seen still open offline.</p>
          {back}
        </EmptyState>
      </Page>
    )
  }

  if (state.status === 'error') {
    const missing = state.error.code === 'chapter_not_found'
    return (
      <Page lines={missing ? ['No such chapter'] : ['That chapter did', 'not load']}>
        <EmptyState sketch="roundabout" title={missing ? 'Not in the story' : 'Try again in a moment'}>
          <p className="text-ink">{missing ? 'The story has no chapter at this address.' : state.error.message}</p>
          {!missing && (
            <Button onClick={() => setAttempt((n) => n + 1)} icon={<RotateCw {...ICON} size={18} />} className="self-start">
              Try again
            </Button>
          )}
          {back}
        </EmptyState>
      </Page>
    )
  }

  const c = state.chapter
  return (
    <Page lines={[c.title]} crumbs={chapterCrumbs(c)}>
      {/* Photos use the full page width (a grid from md up, so none is cut off); the text keeps a reading column. */}
      <div className="flex flex-col gap-4">
        {back}
        {(c.photos?.length ?? 0) > 0 && (
          <section aria-labelledby="chapter-photos-h" className="flex flex-col gap-3">
            <h2 id="chapter-photos-h" className="sr-only">
              Photos for this chapter
            </h2>
            <PhotoGallery
              grid
              place={{ name: c.title, category: null, photos: (c.photos ?? []).flatMap((f) => (f.photo ? [f.photo] : [])) }}
            />
          </section>
        )}
        <div className="max-w-3xl">
          <StorySection story={c} heading="The chapter" emptyText="This chapter has no text yet." />
        </div>
      </div>
    </Page>
  )
}

import { GalleryHorizontalEnd, List, RotateCw } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { Skeleton } from '../components/Skeleton'
import { api as defaultApi, type ApiClient } from '../lib/api'
import { useReducedMotion } from '../lib/motion'
import { StoryGallery } from '../story/StoryGallery'
import { StoryList } from '../story/StoryList'
import { useChapters } from '../story/useChapters'
import { Page } from './Page'

type View = 'gallery' | 'list'

function ViewToggle({ view, onChange }: { view: View; onChange: (v: View) => void }) {
  const opt = (v: View, label: string, Icon: typeof List) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => onChange(v)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${
        view === v ? 'bg-leaf text-white shadow-soft' : 'text-leaf-deep hover:bg-leaf-soft'
      }`}
    >
      <Icon {...ICON} size={18} />
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="View" className="inline-flex self-start rounded-full border border-sepia/15 bg-card p-1">
      {opt('gallery', 'Gallery', GalleryHorizontalEnd)}
      {opt('list', 'List', List)}
    </div>
  )
}

/** The city's story as framed chapters on a paper wall, or as a plain list. */
export function Story({ client = defaultApi }: { client?: Pick<ApiClient, 'story'> }) {
  const { state, retry } = useChapters(client)
  const reduce = useReducedMotion()
  const [params, setParams] = useSearchParams()
  const asked = params.get('view')
  const view: View = asked === 'gallery' || asked === 'list' ? asked : reduce ? 'list' : 'gallery'

  const setView = (v: View) => setParams((p) => {
    const next = new URLSearchParams(p)
    next.set('view', v)
    return next
  }, { replace: true })

  const toList = () => {
    setView('list')
    requestAnimationFrame(() => document.getElementById('list-h')?.focus())
  }

  let body
  if (state.status === 'loading') {
    body = (
      <div className="flex gap-6 overflow-hidden" aria-busy="true">
        <Skeleton className="h-80 w-[78vw] max-w-[21rem] shrink-0 rounded-[10px]" label="Loading the story chapters" />
        <Skeleton className="h-80 w-[78vw] max-w-[21rem] shrink-0 rounded-[10px]" />
        <Skeleton className="hidden h-80 w-[21rem] shrink-0 rounded-[10px] md:block" />
      </div>
    )
  } else if (state.status === 'error') {
    body = (
      <EmptyState sketch="dalma" title="The chapters did not load">
        <p className="text-ink">{state.error.message}</p>
        <Button onClick={retry} icon={<RotateCw {...ICON} size={18} />} className="self-start">
          Try again
        </Button>
      </EmptyState>
    )
  } else if (state.chapters.length === 0) {
    body = (
      <EmptyState sketch="steelworks" title="No chapters up yet">
        <p className="text-ink">Short notes on how Sakchi became Jamshedpur go up here once each one has a source.</p>
      </EmptyState>
    )
  } else {
    body = (
      <div className="flex flex-col gap-5">
        {view === 'gallery' && (
          <a
            href="#list-h"
            onClick={(e) => {
              e.preventDefault()
              toList()
            }}
            className="sr-only focus:not-sr-only focus:self-start focus:rounded-full focus:bg-card focus:px-4 focus:py-2 focus:text-leaf-deep"
          >
            Read the chapters as a list
          </a>
        )}
        <ViewToggle view={view} onChange={setView} />
        {view === 'gallery' ? <StoryGallery chapters={state.chapters} /> : <StoryList chapters={state.chapters} />}
      </div>
    )
  }

  return (
    <Page lines={['A city planned', 'around a steel works']} lead="Short chapters on how the city came to be, each with the source it comes from.">
      {body}
    </Page>
  )
}

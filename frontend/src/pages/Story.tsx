import { Box, GalleryHorizontalEnd, List, RotateCw } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { Skeleton } from '../components/Skeleton'
import { api as defaultApi, type ApiClient } from '../lib/api'
import { useReducedMotion } from '../lib/motion'
import { StoryGallery } from '../story/StoryGallery'
import { canUseWebGL } from '../story/corridor/webgl'
import { StoryCorridor, type LoadScene } from '../story/StoryCorridor'
import { StoryList } from '../story/StoryList'
import { useChapters } from '../story/useChapters'
import { Page } from './Page'

type View = '3d' | 'gallery' | 'list'
const VIEWS: View[] = ['3d', 'gallery', 'list']

function ViewToggle({ view, onChange, with3d }: { view: View; onChange: (v: View) => void; with3d: boolean }) {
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
      {with3d && opt('3d', '3D', Box)}
      {opt('gallery', 'Gallery', GalleryHorizontalEnd)}
      {opt('list', 'List', List)}
    </div>
  )
}

/**
 * The city's story as a walk-through 3D corridor, framed chapters on a paper wall, or a plain list.
 * 3D is the default only when WebGL works and reduced motion is off; if it fails to start, the gallery takes over.
 */
export function Story({ client = defaultApi, webgl = canUseWebGL, loadScene }: {
  client?: Pick<ApiClient, 'story'>
  webgl?: () => boolean
  loadScene?: LoadScene
}) {
  const { state, retry } = useChapters(client)
  const reduce = useReducedMotion()
  const [params, setParams] = useSearchParams()
  const [hasWebGL] = useState(webgl)
  const [failed, setFailed] = useState(false)
  const can3d = hasWebGL && !failed
  const asked = params.get('view') as View | null
  const flat: View = reduce ? 'list' : 'gallery'
  const view: View = asked && VIEWS.includes(asked) ? (asked === '3d' && !can3d ? flat : asked) : can3d && !reduce ? '3d' : flat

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
        {view !== 'list' && (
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
        <ViewToggle view={view} onChange={setView} with3d={can3d} />
        {failed && view !== 'list' && (
          <p className="on-picture -ml-2 font-mono text-xs text-sepia" role="status">
            The 3D corridor could not start on this device, so here is the gallery.
          </p>
        )}
        {view === '3d' ? (
          <StoryCorridor chapters={state.chapters} onFail={() => setFailed(true)} load={loadScene} />
        ) : view === 'gallery' ? (
          <StoryGallery chapters={state.chapters} />
        ) : (
          <StoryList chapters={state.chapters} />
        )}
      </div>
    )
  }

  return (
    <Page lines={['A city planned', 'around a steel works']} lead="Short chapters on how the city came to be, each with the source it comes from.">
      {body}
    </Page>
  )
}

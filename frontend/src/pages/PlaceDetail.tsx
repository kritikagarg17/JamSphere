import { ArrowLeft, Flag, MapPin, Share2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Chip } from '../components/Chip'
import { EmptyState } from '../components/EmptyState'
import { Feature } from '../components/Feature'
import { ICON } from '../components/icons'
import { PlaceMap } from '../components/map/lazy'
import { ReportLink } from '../components/ReportLink'
import { PhotoGallery } from '../components/PhotoGallery'
import { Postmark } from '../components/Postmark'
import { Skeleton } from '../components/Skeleton'
import { StorySection } from '../components/StorySection'
import { TypewriterFact, TypewriterFacts } from '../components/TypewriterFact'
import { VerificationBadge } from '../components/VerificationBadge'
import { placeCrumbs } from '../content/site'
import { api as defaultApi, ApiError, type ApiClient, type Place } from '../lib/api'
import { categoryLabel } from '../lib/categories'
import { formatFee, formatMinutes } from '../lib/format'
import { cameFromPlan } from '../lib/planSession'
import { hoursSummary, openState, type OpenState } from '../lib/hours'
import { Page } from './Page'

type Loaded = { id: string } & ({ status: 'ok'; place: Place } | { status: 'error'; error: ApiError })

const MONTH = (m: string) => m[0].toUpperCase() + m.slice(1)

/** Right now, in IST. exterior_only and event_based places are never called open or closed. */
function nowText(s: OpenState): string | null {
  if (s.kind === 'open') return `Open till ${s.until} IST`
  if (s.kind === 'closed') return 'Closed now (IST)'
  if (s.kind === 'not-applicable') return 'No regular opening hours'
  return null
}

export const PLACE_REPORT_LABEL = 'Report a problem with this place'

/** Place detail: photos with credits, practical facts, the sourced story and the Last verified postmark. */
export function PlaceDetail({ client = defaultApi, now: nowProp }: { client?: Pick<ApiClient, 'place'>; now?: Date }) {
  const { id = '' } = useParams()
  const location = useLocation()
  const fromPlan = cameFromPlan(location.state)
  const pathname = location.pathname
  const [now] = useState(() => nowProp ?? new Date())
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => {
    const ctrl = new AbortController()
    client
      .place(id, ctrl.signal)
      .then((place) => setLoaded({ id, status: 'ok', place }))
      .catch((error) => {
        if (!ctrl.signal.aborted)
          setLoaded({ id, status: 'error', error: error instanceof ApiError ? error : new ApiError('unknown', String(error), 0) })
      })
    return () => ctrl.abort()
  }, [client, id])

  // A result for another id (the user navigated) counts as still loading.
  const state = loaded?.id === id ? loaded : null
  if (!state) {
    return (
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 pt-10 md:px-6" aria-busy="true">
        <Skeleton className="h-14 w-3/4 md:w-1/2" label="Loading place" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-40 w-full rounded-[1.75rem]" />
      </div>
    )
  }

  if (state.status === 'error') {
    const missing = state.error.code === 'place_not_found'
    return (
      <Page lines={missing ? ['We do not know', 'that place'] : ['That place did', 'not load']}>
        <EmptyState sketch="dalma" title={missing ? 'Not in our list' : 'Try again in a moment'}>
          <p className="text-ink">
            {missing ? 'We only list places we have data for, and this one is not among them.' : state.error.message}
          </p>
          <Button to="/discover" className="self-start">
            Browse places
          </Button>
        </EmptyState>
      </Page>
    )
  }

  const p = state.place
  const checked = p.verification === 'visited' || p.verification === 'spot-checked'
  const season = p.best_season?.length ? `${MONTH(p.best_season[0])} to ${MONTH(p.best_season[p.best_season.length - 1])}` : null
  return (
    <Page lines={[p.name]} crumbs={placeCrumbs(p)} lead={p.area ? <span className="inline-flex items-center gap-1.5"><MapPin {...ICON} size={18} />{p.area}</span> : undefined}>
      {fromPlan && (
        <Link to="/plan" className="mb-4 inline-flex min-h-11 items-center gap-2 font-medium text-leaf hover:underline">
          <ArrowLeft {...ICON} /> Back to my plan
        </Link>
      )}
      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr] md:items-start">
        <div className="flex flex-col gap-4">
          <PhotoGallery place={p} />
          <Card className="flex flex-col gap-5">
            <div className="flex flex-wrap gap-2">
              {p.iconic && <Chip tone="leaf">Iconic</Chip>}
              {p.local_favorite && <Chip tone="spark">Local favourite</Chip>}
              {p.hidden_gem && <Chip tone="steel">Hidden gem</Chip>}
              {p.category?.map((c) => <Chip key={c}>{categoryLabel(c)}</Chip>)}
              <span className="md:hidden">
                <VerificationBadge status={p.verification} lastVerified={p.last_verified} />
              </span>
            </div>
            {p.description && <p className="text-lg leading-relaxed text-ink">{p.description}</p>}
            <TypewriterFacts>
              <TypewriterFact label="Entry" value={formatFee(p.entry_fee_inr)} />
              <TypewriterFact label="Time to spend" value={formatMinutes(p.avg_visit_minutes)} />
              <TypewriterFact label="Best months" value={season} />
              <TypewriterFact label="Hours" value={hoursSummary(p)} />
              <TypewriterFact label="Right now" value={nowText(openState(p, now))} />
            </TypewriterFacts>
            {p.visitor_tip && <p className="border-l-2 border-leaf pl-4 text-ink">{p.visitor_tip}</p>}
          </Card>
          <StorySection story={p.story} />
        </div>
        <Card className="flex flex-col items-center gap-4 text-center md:sticky md:top-24">
          <Postmark lastVerified={p.last_verified} status={p.verification} size={150} />
          <VerificationBadge status={p.verification} lastVerified={p.last_verified} />
          {p.verified_source && (
            <p className="font-mono text-xs text-sepia">
              {/* Checked places name what they were checked against; for unverified ones it is only where the details came from. */}
              {checked ? 'Source' : 'Details first gathered from'}: {p.verified_source}
            </p>
          )}
          <PlaceMap place={p} />
          {!checked && (
            <p role="note" className="rounded-2xl border border-steel/30 bg-steel-soft px-4 py-3 text-sm text-ink">
              Unverified: nobody has checked these details yet. Confirm the hours and fee before you go.
            </p>
          )}
          <ReportLink type="Wrong or outdated place detail" context={pathname} label={PLACE_REPORT_LABEL} />
          <Feature name="report">
            <Button variant="secondary" icon={<Flag {...ICON} />}>
              Report a change
            </Button>
          </Feature>
          <Feature name="share">
            <Button variant="secondary" icon={<Share2 {...ICON} />}>
              Share
            </Button>
          </Feature>
        </Card>
      </div>
    </Page>
  )
}

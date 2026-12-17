import { Flag, MapPin } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Chip } from '../components/Chip'
import { EmptyState } from '../components/EmptyState'
import { Feature } from '../components/Feature'
import { ICON } from '../components/icons'
import { Postmark } from '../components/Postmark'
import { Skeleton } from '../components/Skeleton'
import { TypewriterFact, TypewriterFacts } from '../components/TypewriterFact'
import { VerificationBadge } from '../components/VerificationBadge'
import { api as defaultApi, ApiError, type ApiClient, type Place } from '../lib/api'
import { formatFee, formatMinutes } from '../lib/format'
import { hoursSummary } from '../lib/hours'
import { Page } from './Page'

type Loaded = { id: string } & ({ status: 'ok'; place: Place } | { status: 'error'; error: ApiError })

const MONTH = (m: string) => m[0].toUpperCase() + m.slice(1)

/** Place detail v0: practical info and the Last verified postmark. Photos and the full layout come in S3-2. */
export function PlaceDetail({ client = defaultApi }: { client?: Pick<ApiClient, 'place'> }) {
  const { id = '' } = useParams()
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
  const season = p.best_season?.length ? `${MONTH(p.best_season[0])} to ${MONTH(p.best_season[p.best_season.length - 1])}` : null
  return (
    <Page lines={[p.name]} lead={p.area ? <span className="inline-flex items-center gap-1.5"><MapPin {...ICON} size={18} />{p.area}</span> : undefined}>
      <div className="grid gap-4 md:grid-cols-[1.5fr_1fr]">
        <Card className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-2">
            {p.iconic && <Chip tone="leaf">Iconic</Chip>}
            {p.local_favorite && <Chip tone="spark">Local favourite</Chip>}
            {p.hidden_gem && <Chip tone="steel">Hidden gem</Chip>}
            {p.category?.map((c) => <Chip key={c}>{c}</Chip>)}
          </div>
          {p.description && <p className="text-lg leading-relaxed text-ink">{p.description}</p>}
          <TypewriterFacts>
            <TypewriterFact label="Entry" value={formatFee(p.entry_fee_inr)} />
            <TypewriterFact label="Time to spend" value={formatMinutes(p.avg_visit_minutes)} />
            <TypewriterFact label="Best months" value={season} />
            <TypewriterFact label="Hours" value={hoursSummary(p)} />
          </TypewriterFacts>
          {p.visitor_tip && <p className="border-l-2 border-leaf pl-4 text-ink">{p.visitor_tip}</p>}
        </Card>
        <Card className="flex flex-col items-center gap-4 text-center">
          <Postmark lastVerified={p.last_verified} status={p.verification} size={150} />
          <VerificationBadge status={p.verification} lastVerified={p.last_verified} />
          {p.verified_source && <p className="font-mono text-xs text-sepia">Source: {p.verified_source}</p>}
          {p.verification !== 'visited' && p.verification !== 'spot-checked' && (
            <p className="text-sm text-ink">Not checked in person yet. Confirm the hours before you go.</p>
          )}
          <Feature name="report">
            <Button variant="secondary" icon={<Flag {...ICON} />}>
              Report a change
            </Button>
          </Feature>
        </Card>
      </div>
    </Page>
  )
}

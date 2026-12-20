import { CloudOff, Route, RotateCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { PlanActions } from '../components/planner/PlanActions'
import { MissingPlaces, PlanNotes, SourceNote, Timeline } from '../components/planner/Timeline'
import { Skeleton } from '../components/Skeleton'
import { api as defaultApi, ApiError, UNREACHABLE, type ApiClient, type ItineraryRequest, type ItineraryResponse } from '../lib/api'
import { cleanResponse } from '../lib/planSchema'
import { cleanName, defaultName } from '../lib/savedPlans'
import { codeFromHash, decodePlan, SHARE_ERROR, type SharedPlan } from '../lib/share'
import { isPlaceStop } from '../lib/stops'
import { Page } from './Page'

type State =
  | { kind: 'loading' }
  | { kind: 'broken'; message: string }
  | { kind: 'failed'; message: string }
  | { kind: 'done'; request: ItineraryRequest; data: ItineraryResponse; moved: boolean }

function Broken({ message }: { message: string }) {
  return (
    <EmptyState sketch="roundabout" title="This plan link does not work">
      <p role="alert" className="text-ink">
        {message}
      </p>
      <Button to="/plan" icon={<Route {...ICON} />} className="self-start">
        Plan my day
      </Button>
    </EmptyState>
  )
}

/** True when the server moved any stop from the time in the link. */
function timesMoved(plan: SharedPlan, data: ItineraryResponse) {
  const sent = new Map(plan.stops.map((s) => [s.id, s.time]))
  const places = data.itinerary.stops.filter(isPlaceStop)  // the free lunch slot is never in a link
  return places.some((s) => sent.get(s.id) !== s.visit_start) || places.length !== plan.stops.length
}

/**
 * Opens a plan from a share link (/share#p=CODE) or an imported file. The code is decoded and checked
 * here, then the stops are re-timed by core-api, which drops ids it does not know. Only the server's
 * answer is shown, so a hand-made link cannot put invented places, times or fares on screen.
 */
export function SharedPlanPage({ client = defaultApi }: { client?: Pick<ApiClient, 'itinerary'> }) {
  const { hash, state: navState } = useLocation()
  // Each answer is kept with the hash it belongs to, so a new link shows loading until its own answer arrives.
  const [answer, setAnswer] = useState<{ hash: string; state: State } | null>(null)
  const [saved, setSaved] = useState<{ hash: string; id: string } | null>(null)
  // Try again after a failure: a new attempt re-runs the request.
  const [attempt, setAttempt] = useState(0)
  const importedName = cleanName((navState as { name?: unknown } | null)?.name)
  const decoded = useMemo(() => decodePlan(codeFromHash(hash)), [hash])

  useEffect(() => {
    if (!decoded.ok) return
    const plan = decoded.plan
    const request = { ...plan.request, place_ids: plan.stops.map((s) => s.id) }
    const ctl = new AbortController()
    const settle = (state: State) => setAnswer({ hash, state })
    client
      .itinerary(request, ctl.signal)
      .then((raw) => {
        const data = cleanResponse(raw)
        if (!data) throw new Error('bad response')
        settle({ kind: 'done', request: plan.request, data, moved: timesMoved(plan, data) })
      })
      .catch((e: unknown) => {
        if ((e as Error)?.name === 'AbortError') return
        if (e instanceof ApiError && e.status === 400) {
          settle({ kind: 'broken', message: SHARE_ERROR.malformed })
          return
        }
        const offline = e instanceof ApiError && e.code === UNREACHABLE
        const busy = e instanceof ApiError && e.status === 429
        settle({
          kind: 'failed',
          message: offline
            ? 'JamSphere cannot reach its server, and a shared plan has to be checked against it before it opens. Try again when you are online.'
            : busy
              ? 'Too many requests from this connection just now. Wait a minute and try again.'
              : 'Something went wrong while opening this plan. Try again in a moment.',
        })
      })
    return () => ctl.abort()
  }, [decoded, hash, client, attempt])

  const state: State = !decoded.ok
    ? { kind: 'broken', message: SHARE_ERROR[decoded.error] }
    : answer?.hash === hash
      ? answer.state
      : { kind: 'loading' }
  const savedId = saved?.hash === hash ? saved.id : null

  if (state.kind === 'broken')
    return (
      <Page lines={['A shared plan']}>
        <Broken message={state.message} />
      </Page>
    )

  const name = state.kind === 'done' ? (importedName ?? defaultName(state.request)) : 'A shared plan'
  return (
    <Page lines={['A shared plan']} lead="Someone shared this day in Jamshedpur with you. Save it to keep it on this device.">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4" aria-live="polite" aria-busy={state.kind === 'loading'}>
        {state.kind === 'loading' && (
          <div role="status" className="flex flex-col gap-3">
            <span className="sr-only">Opening the shared plan</span>
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}
        {state.kind === 'failed' && (
          <div className="flex flex-col gap-3">
            <p role="alert" className="flex gap-2 rounded-2xl border border-signal/30 bg-card p-4 text-ink">
              <CloudOff {...ICON} className="mt-0.5 shrink-0 text-signal" />
              {state.message}
            </p>
            <Button
              onClick={() => {
                setAnswer(null)
                setAttempt((n) => n + 1)
              }}
              icon={<RotateCw {...ICON} size={18} />}
              className="self-start"
            >
              Try again
            </Button>
          </div>
        )}
        {state.kind === 'done' && (
          <>
            <h2 className="font-display text-2xl font-bold tracking-[-0.02em] text-leaf-deep">{name}</h2>
            {state.moved && (
              <p className="rounded-2xl border border-steel/30 bg-steel-soft p-3 text-sm text-ink">
                Some times changed from the link: they were re-checked against today's opening hours and travel times.
              </p>
            )}
            <PlanActions request={state.request} response={state.data} name={name} savedId={savedId} onSaved={(p) => setSaved({ hash, id: p.id })} note="Press Save plan to keep a named copy on this device." />
            <SourceNote source={state.data.source} />
            {state.data.itinerary.stops.length ? (
              <Timeline data={state.data} />
            ) : (
              <p className="rounded-2xl border border-sepia/15 bg-card p-4 text-ink">None of the places in this link fit that day any more.</p>
            )}
            <PlanNotes data={state.data} />
            <MissingPlaces data={state.data} />
          </>
        )}
      </div>
    </Page>
  )
}

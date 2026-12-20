import { CloudOff, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { BottomSheet } from '../components/BottomSheet'
import { ICON } from '../components/icons'
import { DescribeDay } from '../components/planner/DescribeDay'
import { JourneyBar, type Step } from '../components/planner/JourneyBar'
import { LATEST_NOTE, PlanActions } from '../components/planner/PlanActions'
import { PlanForm } from '../components/planner/PlanForm'
import { MissingPlaces, PlanNotes, SourceNote, Timeline } from '../components/planner/Timeline'
import { TripIdeas } from '../components/planner/TripIdeas'
import { Skeleton } from '../components/Skeleton'
import { PlanMap } from '../components/map/lazy'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import { api as defaultApi, ApiError, UNREACHABLE, type ApiClient, type ItineraryRequest, type ItineraryResponse, type LatLng, type Zone } from '../lib/api'
import { formatDate } from '../lib/format'
import { DEFAULT_ZONE, defaultForm, interestChips, mapApiError, toRequest, TRIP_IDEAS, validate, type FieldErrors, type PlanForm as Form } from '../lib/planForm'
import { useReducedMotion } from '../lib/motion'
import { clearPlanSession, FROM_PLAN, readPlanSession, writePlanSession } from '../lib/planSession'
import { defaultName } from '../lib/savedPlans'
import { useMediaQuery } from '../lib/useMediaQuery'
import { useInterests } from '../lib/useInterests'
import { useMyLocation } from '../lib/useMyLocation'
import { isOffline, PLAN_OFFLINE, useOnline } from '../lib/online'
import { Page } from './Page'

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; data: ItineraryResponse; request: ItineraryRequest; savedId: string | null }
  | { kind: 'failed'; message: string }

const STEP: Record<Status['kind'], Step> = { idle: 0, failed: 0, loading: 1, done: 2 }

function NewPlanButton({ onClick, light = false }: { onClick: () => void; light?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 font-semibold ${
        light ? 'border border-white/40 text-white hover:bg-white/10' : 'border border-leaf/30 bg-card text-leaf hover:bg-leaf-soft'
      }`}
    >
      <RotateCcw {...ICON} size={18} />
      New plan
    </button>
  )
}

function ShapingSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-2xl border border-sepia/15 bg-card p-4">
      <SketchPlaceholder variant="steelworks" className="w-full max-w-sm self-center" />
      <span className="sr-only">Shaping your route</span>
      <p aria-hidden="true" className="text-center font-mono text-sm text-sepia">
        Checking opening hours and travel times…
      </p>
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-20 w-full" />
    </div>
  )
}

function EmptyPlan() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-sepia/15 bg-card p-5">
      <SketchPlaceholder variant="roundabout" className="w-full max-w-xs self-center" />
      <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-leaf-deep">No places fit this day</h2>
      <p className="text-ink">Nothing on our list matched these hours, this group and these interests together. Try one of these:</p>
      <ul className="list-disc pl-5 text-ink">
        <li>Widen the time window, a morning start helps most.</li>
        <li>Add another interest or two.</li>
        <li>Check the list below to see what was left out and why.</li>
      </ul>
    </div>
  )
}

function MapPanel({
  data,
  zones,
  activeId,
  onSelect,
  here,
  onRemoveHere,
  className = '',
}: {
  data: ItineraryResponse | null
  zones: Zone[] | null
  activeId: string | null
  onSelect: (id: string) => void
  here: LatLng | null
  onRemoveHere: () => void
  className?: string
}) {
  const it = data?.itinerary
  return (
    <section aria-label="Map" className={`paper-card flex flex-col print:hidden gap-3 rounded-[1.75rem] border border-sepia/10 p-3 shadow-soft ${className}`}>
      <PlanMap
        stops={it?.stops ?? []}
        zones={zones}
        startZone={it?.start_zone ?? ''}
        endZone={it?.end_zone ?? ''}
        activeId={activeId}
        onSelect={onSelect}
        here={here}
        onRemoveHere={onRemoveHere}
        className="min-h-[18rem] flex-1"
      />
      {!it?.stops.length && (
        <p className="px-2 pb-1 text-center text-sm text-sepia">
          {it ? 'No stops to draw for this day.' : 'Your route is drawn here once you build your day.'}
        </p>
      )}
    </section>
  )
}

/** Which trip idea the plan on screen came from, with where to change it. */
function ShowingIdea({ title, wide }: { title: string; wide: boolean }) {
  return (
    <p className="rounded-2xl border border-leaf/25 bg-leaf/5 px-4 py-3 text-ink">
      <span className="font-semibold text-leaf-deep">Showing: {title}.</span>{' '}
      {wide ? 'Change anything on the left and build again.' : 'Tap Edit plan to change anything and build again.'}
    </p>
  )
}

function Results({
  status,
  activeId,
  onSelect,
  idea,
  wide,
  onSaved,
}: {
  status: Status
  activeId: string | null
  onSelect: (id: string) => void
  idea: string | null
  wide: boolean
  onSaved: (id: string) => void
}) {
  if (status.kind === 'idle') return null
  if (status.kind === 'loading') return <ShapingSkeleton />
  if (status.kind === 'failed')
    return (
      <p role="alert" className="flex gap-2 rounded-2xl border border-signal/30 bg-card p-4 text-ink">
        <CloudOff {...ICON} className="mt-0.5 shrink-0 text-signal" />
        {status.message}
      </p>
    )
  const { data, request, savedId } = status
  const ideaTitle = TRIP_IDEAS.find((t) => t.id === idea)?.title
  return (
    <div className="flex flex-col gap-4">
      {ideaTitle && <ShowingIdea title={ideaTitle} wide={wide} />}
      <SourceNote source={data.source} />
      <PlanActions request={request} response={data} name={ideaTitle ?? defaultName(request)} savedId={savedId} onSaved={(p) => onSaved(p.id)} note={LATEST_NOTE} />
      {data.itinerary.stops.length ? <Timeline data={data} activeId={activeId} onSelect={onSelect} linkState={FROM_PLAN} /> : <EmptyPlan />}
      <PlanNotes data={data} />
      <MissingPlaces data={data} linkState={FROM_PLAN} />
    </div>
  )
}

export function Plan({ client = defaultApi, now }: { client?: Pick<ApiClient, 'zones' | 'itinerary'> & Partial<Pick<ApiClient, 'interests' | 'parseQuery'>>; now?: Date }) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const online = useOnline()
  const reduce = useReducedMotion()
  // Read once: the form and latest plan this tab had when the visitor left /plan.
  const [restored] = useState(readPlanSession)
  const [form, setForm] = useState<Form>(() => restored?.form ?? defaultForm(now))
  const [zones, setZones] = useState<Zone[] | null>(null)
  const interestsAnswer = useInterests(client)
  // The position stays in memory on this page; only the chosen zone goes into the form and the request.
  // The trip idea the form was last filled from; any edit to the form clears it.
  const [ideaId, setIdeaId] = useState<string | null>(() => restored?.idea ?? null)
  const pickZone = useCallback((zone: string) => {
    setForm((f) => ({ ...f, start_zone: zone }))
    setIdeaId(null)
  }, [])
  const myLocation = useMyLocation(zones, pickZone)
  const [zonesFailed, setZonesFailed] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [summary, setSummary] = useState<string[]>([])
  const [status, setStatus] = useState<Status>(() =>
    restored?.result ? { kind: 'done', data: restored.result, request: restored.request ?? toRequest(restored.form), savedId: restored.savedId } : { kind: 'idle' },
  )
  // The last finished plan: a plan that is loading or failed never replaces it in the stored draft.
  const lastGood = useRef<{ data: ItineraryResponse; request: ItineraryRequest; savedId: string | null } | null>(
    restored?.result ? { data: restored.result, request: restored.request ?? toRequest(restored.form), savedId: restored.savedId } : null,
  )
  const [sheetOpen, setSheetOpen] = useState(false)
  const [announce, setAnnounce] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const summaryRef = useRef<HTMLDivElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const inflight = useRef<AbortController | null>(null)

  useEffect(() => {
    const ctl = new AbortController()
    client
      .zones(ctl.signal)
      .then((r) => {
        const list = Array.isArray(r?.zones) ? r.zones : []
        if (!list.length) throw new Error('no zones')
        setZones(list)
        setForm((f) => (f.start_zone ? f : { ...f, start_zone: list.some((z) => z.name === DEFAULT_ZONE) ? DEFAULT_ZONE : '' }))
      })
      .catch((e: unknown) => {
        if ((e as Error)?.name !== 'AbortError') setZonesFailed(true)
      })
    return () => ctl.abort()
  }, [client])

  useEffect(() => () => inflight.current?.abort(), [])

  // Keep this tab's form and latest plan. Only form fields go in: never the shared position.
  useEffect(() => {
    if (status.kind === 'done') lastGood.current = { data: status.data, request: status.request, savedId: status.savedId }
    const good = lastGood.current
    writePlanSession({ form, result: good?.data ?? null, request: good?.request ?? null, savedId: good?.savedId ?? null, idea: ideaId })
  }, [form, status, ideaId])

  function newPlan() {
    inflight.current?.abort()
    lastGood.current = null
    clearPlanSession()
    const zone = zones?.some((z) => z.name === DEFAULT_ZONE) ? DEFAULT_ZONE : ''
    setForm(defaultForm(now, zone))
    setStatus({ kind: 'idle' })
    setActiveId(null)
    setErrors({})
    setSummary([])
    setIdeaId(null)
    myLocation.clear()
    setAnnounce('Started a new plan. The form is back to its defaults.')
  }

  // Errors stay until the next submit, but the summary moves into view when they appear.
  useEffect(() => {
    if (summary.length || Object.keys(errors).length) summaryRef.current?.focus()
  }, [summary, errors])

  function pickIdea(id: string) {
    const idea = TRIP_IDEAS.find((t) => t.id === id)
    if (!idea) return
    // Keeps the date and start area already in the form, and builds straight away.
    const next = { ...form, ...idea.values }
    setForm(next)
    setIdeaId(idea.id)
    setAnnounce(`Building your day: ${idea.title}.`)
    void submit(next)
  }

  /** From "Describe your day": fills the form only. The visitor checks it, then builds. */
  function fillFromWords(next: Form, message: string) {
    setForm(next)
    setIdeaId(null)
    setErrors({})
    setSummary([])
    setAnnounce(message)
    if (!wide) setSheetOpen(true)
  }

  /** A visitor's own edit: the plan no longer matches the trip idea. */
  function editForm(next: Form) {
    setForm(next)
    setIdeaId(null)
  }

  async function submit(f: Form = form) {
    if (isOffline()) {
      setStatus({ kind: 'failed', message: PLAN_OFFLINE })
      return
    }
    const found = validate(f, zones?.map((z) => z.name) ?? [], now)
    setSummary([])
    setErrors(found)
    if (Object.keys(found).length) {
      // The field message lives in the form, which is in the sheet on phones.
      if (!wide) setSheetOpen(true)
      return
    }
    inflight.current?.abort()
    const ctl = new AbortController()
    inflight.current = ctl
    const request = toRequest(f)
    setStatus({ kind: 'loading' })
    setActiveId(null)
    setSheetOpen(false)
    try {
      const data = await client.itinerary(request, ctl.signal)
      setStatus({ kind: 'done', data, request, savedId: null })
      results.current?.focus({ preventScroll: true })
      // On phones the results sit below the map: bring them into view.
      if (!wide) results.current?.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return
      if (e instanceof ApiError && e.status === 400) {
        const { field, message } = mapApiError(e.message)
        if (field) setErrors({ [field]: message })
        else setSummary([message])
        setStatus({ kind: 'idle' })
        if (!wide) setSheetOpen(true)
        return
      }
      const message = isOffline()
        ? PLAN_OFFLINE
        : e instanceof ApiError && e.code === UNREACHABLE
          ? 'JamSphere cannot reach its server right now. Your choices are kept; try again in a moment.'
          : e instanceof ApiError && e.status === 429
            ? 'That was a lot of plans in a short time. Wait a minute, then build again; your choices are kept.'
            : 'Something went wrong while planning. Your choices are kept; try again.'
      setStatus({ kind: 'failed', message })
    }
  }

  /** From a timeline stop: highlight its pin. */
  function selectStop(id: string) {
    setActiveId(id)
  }

  /** From a pin: highlight it and bring its timeline stop into view. */
  function selectPin(id: string) {
    setActiveId(id)
    document.getElementById(`stop-${id}`)?.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }

  const formEl = (
    <PlanForm
      form={form}
      onChange={editForm}
      zones={zones}
      zonesFailed={zonesFailed}
      interests={interestChips(interestsAnswer, form.interests)}
      errors={errors}
      summary={summary}
      summaryRef={summaryRef}
      busy={status.kind === 'loading'}
      offline={!online}
      onSubmit={submit}
      location={{ state: myLocation.state, locate: myLocation.locate }}
    />
  )
  const describeEl = (
    <DescribeDay client={client.parseQuery ? (client as Pick<ApiClient, 'parseQuery'>) : defaultApi} form={form} onApply={fillFromWords} />
  )
  const data = status.kind === 'done' ? status.data : null
  const resultsEl = (
    <div ref={results} tabIndex={-1} aria-live="polite" aria-busy={status.kind === 'loading'} className={`scroll-mt-28 focus:outline-none ${status.kind === 'idle' ? '' : 'rounded-[1.75rem] bg-paper p-3 print:bg-transparent print:p-0'}`}
    >
      <Results
        status={status}
        activeId={activeId}
        onSelect={selectStop}
        idea={ideaId}
        wide={wide}
        onSaved={(id) => setStatus((s) => (s.kind === 'done' ? { ...s, savedId: id } : s))}
      />
    </div>
  )

  return (
    <Page lines={['Plan my day']} lead="Your hours, your group, what you enjoy. You get timed stops, the ride between them and a fare range for each leg.">
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {wide ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[20rem_minmax(0,1fr)_27rem] items-start gap-4 print:block">
            <aside aria-label="Plan details" className="sticky top-24 flex print:hidden flex-col gap-4 rounded-[1.75rem] bg-leaf p-5 text-white shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold tracking-[-0.02em]">Your day</h2>
                <NewPlanButton onClick={newPlan} light />
              </div>
              {formEl}
            </aside>
            <MapPanel data={data} zones={zones} activeId={activeId} onSelect={selectPin} here={myLocation.position} onRemoveHere={myLocation.clear} className="sticky top-24 h-[min(40rem,calc(100dvh-7rem))]" />
            <div className="flex flex-col gap-5">
              {describeEl}
              <TripIdeas onPick={pickIdea} active={ideaId} compact={status.kind !== 'idle'} />
              {resultsEl}
            </div>
          </div>
          <JourneyBar step={STEP[status.kind]} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <JourneyBar step={STEP[status.kind]} />
          <div className="paper-card flex items-center justify-between gap-3 rounded-[1.75rem] border border-sepia/10 p-4 shadow-soft print:hidden">
            <p className="flex min-w-0 flex-col font-mono text-sm text-ink">
              <span>{formatDate(form.date) ?? 'No date'}</span>
              <span>
                {form.start_time}–{form.end_time}
              </span>
              <span className="text-sepia">from {form.start_zone || 'an area you choose'}</span>
            </p>
            <button
              ref={editButton}
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-leaf px-4 font-semibold text-white shadow-soft hover:bg-leaf-deep"
            >
              <SlidersHorizontal {...ICON} />
              Edit plan
            </button>
          </div>
          {status.kind !== 'idle' && (
            <div className="-mt-2 flex justify-end print:hidden">
              <NewPlanButton onClick={newPlan} />
            </div>
          )}
          {describeEl}
          <TripIdeas onPick={pickIdea} active={ideaId} compact />
          <MapPanel data={data} zones={zones} activeId={activeId} onSelect={selectPin} here={myLocation.position} onRemoveHere={myLocation.clear} className={data ? 'h-[28rem]' : myLocation.position ? 'h-[20rem]' : 'h-[16rem]'} />
          {status.kind === 'idle' && (
            <p className="on-picture mx-auto text-center text-sepia print:hidden">Describe your day, pick a trip idea or tap Edit plan, then build your day.</p>
          )}
          {resultsEl}
          <BottomSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Your day" returnFocus={editButton}>
            {formEl}
          </BottomSheet>
        </div>
      )}
    </Page>
  )
}

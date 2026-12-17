import { Bookmark, CloudOff, SlidersHorizontal } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { BottomSheet } from '../components/BottomSheet'
import { ICON } from '../components/icons'
import { JourneyBar, type Step } from '../components/planner/JourneyBar'
import { PlanForm } from '../components/planner/PlanForm'
import { MissingPlaces, PlanNotes, SourceNote, Timeline } from '../components/planner/Timeline'
import { TripIdeas } from '../components/planner/TripIdeas'
import { Skeleton } from '../components/Skeleton'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import { api as defaultApi, ApiError, UNREACHABLE, type ApiClient, type ItineraryResponse, type Zone } from '../lib/api'
import { formatDate } from '../lib/format'
import { DEFAULT_ZONE, defaultForm, mapApiError, toRequest, TRIP_IDEAS, validate, type FieldErrors, type PlanForm as Form } from '../lib/planForm'
import { savePlan } from '../lib/savedPlans'
import { useMediaQuery } from '../lib/useMediaQuery'
import { Page } from './Page'

type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; data: ItineraryResponse; saved: boolean }
  | { kind: 'failed'; message: string }

const STEP: Record<Status['kind'], Step> = { idle: 0, failed: 0, loading: 1, done: 2 }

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

function MapPanel({ data, className = '' }: { data: ItineraryResponse | null; className?: string }) {
  const stops = data?.itinerary.stops ?? []
  return (
    <section aria-label="Map" className={`paper-card flex flex-col gap-4 rounded-[1.75rem] border border-sepia/10 p-5 shadow-soft ${className}`}>
      <SketchPlaceholder variant="dalma" className="w-full max-w-[14rem] self-center opacity-90 lg:max-w-md" />
      <div className="flex flex-col gap-1 text-center">
        <p className="font-display text-lg font-bold tracking-[-0.02em] text-leaf-deep">The map is on its way</p>
        <p className="text-sm text-sepia">{stops.length ? 'Your stops, in visiting order:' : 'Your route will be drawn here. For now the plan reads as a list.'}</p>
      </div>
      {stops.length > 0 && (
        <ol className="flex flex-wrap justify-center gap-2">
          {stops.map((s) => (
            <li key={s.id} className="inline-flex items-center gap-2 rounded-full border border-sepia/15 bg-card py-1 pl-1 pr-3 text-sm text-ink">
              <span className="grid size-7 place-items-center rounded-full border border-ink/20 bg-spark font-mono text-xs font-bold text-ink">{s.order}</span>
              {s.name}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function Results({ status }: { status: Status }) {
  if (status.kind === 'idle') return null
  if (status.kind === 'loading') return <ShapingSkeleton />
  if (status.kind === 'failed')
    return (
      <p role="alert" className="flex gap-2 rounded-2xl border border-signal/30 bg-card p-4 text-ink">
        <CloudOff {...ICON} className="mt-0.5 shrink-0 text-signal" />
        {status.message}
      </p>
    )
  const { data, saved } = status
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SourceNote source={data.source} />
        {saved && (
          <Link to="/saved" className="inline-flex min-h-11 items-center gap-1.5 font-mono text-xs text-leaf hover:underline">
            <Bookmark {...ICON} size={14} /> Saved on this device
          </Link>
        )}
      </div>
      {data.itinerary.stops.length ? <Timeline data={data} /> : <EmptyPlan />}
      <PlanNotes data={data} />
      <MissingPlaces data={data} />
    </div>
  )
}

export function Plan({ client = defaultApi, now }: { client?: Pick<ApiClient, 'zones' | 'itinerary'>; now?: Date }) {
  const wide = useMediaQuery('(min-width: 1024px)')
  const [form, setForm] = useState<Form>(() => defaultForm(now))
  const [zones, setZones] = useState<Zone[] | null>(null)
  const [zonesFailed, setZonesFailed] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [summary, setSummary] = useState<string[]>([])
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [sheetOpen, setSheetOpen] = useState(false)
  const [announce, setAnnounce] = useState('')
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

  // Errors stay until the next submit, but the summary moves into view when they appear.
  useEffect(() => {
    if (summary.length || Object.keys(errors).length) summaryRef.current?.focus()
  }, [summary, errors])

  function pickIdea(id: string) {
    const idea = TRIP_IDEAS.find((t) => t.id === id)
    if (!idea) return
    setForm((f) => ({ ...f, ...idea.values }))
    setErrors({})
    setSummary([])
    setAnnounce(`Filled in: ${idea.title}. Check the date and starting area, then build your day.`)
    if (!wide) setSheetOpen(true)
  }

  async function submit() {
    const found = validate(form, zones?.map((z) => z.name) ?? [])
    setSummary([])
    setErrors(found)
    if (Object.keys(found).length) return
    inflight.current?.abort()
    const ctl = new AbortController()
    inflight.current = ctl
    const request = toRequest(form)
    setStatus({ kind: 'loading' })
    setSheetOpen(false)
    try {
      const data = await client.itinerary(request, ctl.signal)
      const saved = data.itinerary.stops.length > 0 && savePlan(request, data) !== null
      setStatus({ kind: 'done', data, saved })
      results.current?.focus({ preventScroll: wide })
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
      const message =
        e instanceof ApiError && e.code === UNREACHABLE
          ? 'JamSphere cannot reach its server right now. Your choices are kept; try again in a moment.'
          : 'Something went wrong while planning. Your choices are kept; try again.'
      setStatus({ kind: 'failed', message })
    }
  }

  const formEl = (
    <PlanForm
      form={form}
      onChange={setForm}
      zones={zones}
      zonesFailed={zonesFailed}
      errors={errors}
      summary={summary}
      summaryRef={summaryRef}
      busy={status.kind === 'loading'}
      onSubmit={submit}
    />
  )
  const data = status.kind === 'done' ? status.data : null
  const resultsEl = (
    <div ref={results} tabIndex={-1} aria-live="polite" aria-busy={status.kind === 'loading'} className="focus:outline-none">
      <Results status={status} />
    </div>
  )

  return (
    <Page lines={['Plan my day']} lead="Your hours, your group, what you enjoy. You get timed stops, the ride between them and a fare range for each leg.">
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      {wide ? (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-[20rem_minmax(0,1fr)_27rem] items-start gap-4">
            <aside aria-label="Plan details" className="sticky top-24 flex flex-col gap-4 rounded-[1.75rem] bg-leaf p-5 text-white shadow-soft">
              <h2 className="font-display text-xl font-bold tracking-[-0.02em]">Your day</h2>
              {formEl}
            </aside>
            <MapPanel data={data} className="sticky top-24 min-h-[34rem] justify-center" />
            <div className="flex flex-col gap-5">
              <TripIdeas onPick={pickIdea} compact={status.kind !== 'idle'} />
              {resultsEl}
            </div>
          </div>
          <JourneyBar step={STEP[status.kind]} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <JourneyBar step={STEP[status.kind]} />
          <div className="paper-card flex items-center justify-between gap-3 rounded-[1.75rem] border border-sepia/10 p-4 shadow-soft">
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
          <TripIdeas onPick={pickIdea} compact />
          <MapPanel data={data} />
          {status.kind === 'idle' && (
            <p className="text-center text-sepia">Pick a trip idea or tap Edit plan, then build your day.</p>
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

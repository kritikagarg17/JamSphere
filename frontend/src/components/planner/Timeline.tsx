import { AlarmClock, Car, CarTaxiFront, ChevronDown, CircleDashed, Clock, FileText, Footprints, House, Info, Sparkles, TriangleAlert, UsersRound, Utensils } from 'lucide-react'
import { Link } from 'react-router'
import type { ItineraryResponse, Leg, Stop, Why } from '../../lib/api'
import { fareRange, formatFee, formatMinutes, minutesRange } from '../../lib/format'
import { dropReason, filterLine, modeLabel, sentence } from '../../lib/planForm'
import { isFreeLunch, isLunch, pinNumbers } from '../../lib/stops'
import { Feature } from '../Feature'
import { ICON } from '../icons'
import { VerificationBadge } from '../VerificationBadge'

const MODE_ICON: Record<string, typeof Car> = { walk: Footprints, shared_auto: UsersRound, reserved_auto: CarTaxiFront, cab: Car }


function LegLine({ leg, label }: { leg: Leg; label: string }) {
  const Icon = MODE_ICON[leg.mode] ?? Car
  const mins = minutesRange(leg.minutes)
  const fare = fareRange(leg.fare_inr)
  const reason = sentence(leg.mode_reason)
  return (
    <div className="flex gap-3 py-2 pl-1" aria-label={label}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-sepia/25 bg-card text-leaf-deep">
        <Icon {...ICON} size={18} />
      </span>
      <div className="flex min-w-0 flex-col gap-0.5 text-sm">
        <p className="font-mono text-[0.8rem] text-ink">
          <span className="font-semibold">{modeLabel(leg.mode)}</span>
          {' · '}
          {mins ?? 'time not known'}
          {' · '}
          {fare ?? 'fare not known'}
          {leg.fare_note ? ` ${leg.fare_note}` : ''}
          {leg.verification === 'estimated' && !leg.fare_note && <span className="text-sepia"> · rough estimate</span>}
        </p>
        {reason && <p className="text-sepia">{reason}</p>}
      </div>
    </div>
  )
}

/**
 * Why this stop, with an honest label for where the words came from. Rendered with the stop, never loaded
 * later, so it causes no layout shift. Plans without reasons (older servers, saved plans) show nothing.
 */
/** "14–27 min" stays on one line: a word joiner after the en dash stops the browser breaking there. */
export const keepRanges = (text: string) => text.replace(/(\d)–(\d)/g, '$1–\u2060$2')

export function WhyThisStop({ why, stopName }: { why?: Why | null; stopName: string }) {
  if (!why?.text) return null
  const ai = why.source === 'ai'
  return (
    <section aria-label={`Why ${stopName}`} data-slot="why-this-stop" className="mt-3 border-l-2 border-leaf/40 pl-3">
      <p className="font-mono text-[0.7rem] uppercase tracking-[0.14em] text-sepia">Why this stop</p>
      <p className="mt-0.5 text-sm text-ink">{keepRanges(why.text)}</p>
      <p className="mt-1 flex items-center gap-1.5 font-mono text-[0.7rem] text-steel">
        {ai ? <Sparkles {...ICON} size={12} aria-hidden="true" /> : <FileText {...ICON} size={12} aria-hidden="true" />}
        {ai ? 'AI-assisted, checked against our place data' : 'Written from our place data'}
      </p>
    </section>
  )
}

/** linkState goes on place links as router state (set by /plan so the place page can link back). */
type Select = { activeId?: string | null; onSelect?: (id: string) => void; linkState?: object }

/** A tag on the lunch stop when it is a real food place. */
function LunchTag() {
  return (
    <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-leaf/25 bg-leaf-soft px-3 py-0.5 text-xs font-semibold text-leaf-deep">
      <Utensils {...ICON} size={14} /> Lunch stop
    </span>
  )
}

/**
 * The free lunch slot: no food place on the list fits, so the time is kept free. It names no venue and has
 * no pin, number, travel, fee or verification, because it is not a place. When the stop before (or the day's
 * start) ends before 12:30, the gap is shown as free time, from when that stop and its travel end.
 */
function FreeLunchCard({ stop, near }: { stop: Stop; near: string }) {
  return (
    <li id="stop-lunch" className="relative scroll-mt-24 pl-12">
      <span aria-hidden="true" className="absolute bottom-0 left-[1.05rem] top-0 border-l-2 border-dotted border-volt/70" />
      <article className="relative mt-1 rounded-2xl border border-dashed border-leaf/40 bg-leaf-soft/50 p-4">
        <span aria-hidden="true" className="absolute -left-[2.6rem] top-4 grid size-8 place-items-center rounded-full border border-leaf/30 bg-leaf-soft text-leaf-deep">
          <Utensils {...ICON} size={16} />
        </span>
        <p className="font-mono text-sm text-ink">
          <span className="sr-only">Free time. </span>
          <time>{stop.visit_start}</time>
          {' – '}
          <time>{stop.depart}</time>
        </p>
        <h3 className="mt-1 font-display text-lg font-bold leading-tight tracking-[-0.02em] text-leaf-deep">{stop.name}</h3>
        <p className="mt-1 text-sm text-ink">
          {formatMinutes(stop.visit_minutes)} kept free to eat near {near}. No food place on your list fits this hour, so we have not picked one.
        </p>
        {stop.wait_minutes > 0 && (
          <p className="mt-2 font-mono text-xs text-ink">
            Free time <time>{stop.arrive}</time>–<time>{stop.visit_start}</time> ({formatMinutes(stop.wait_minutes)}) before lunch.
          </p>
        )}
      </article>
    </li>
  )
}

function StopCard({ stop, num: shown, leg, activeId, onSelect, linkState }: { stop: Stop; num: number; leg?: Leg } & Select) {
  const id = stop.id as string
  const fee = formatFee(stop.entry_fee_inr)
  const active = activeId === id
  const lunch = isLunch(stop)
  const num = 'grid size-8 place-items-center rounded-full border font-mono text-sm font-bold text-ink'
  return (
    <li id={`stop-${id}`} className="relative scroll-mt-24 pl-12">
      <span aria-hidden="true" className="absolute bottom-0 left-[1.05rem] top-0 border-l-2 border-dotted border-volt/70" />
      {leg && leg.mode !== 'none' && <LegLine leg={leg} label={`Getting to ${stop.name}`} />}
      <article
        onClick={(e) => {
          // The whole card highlights its pin; links inside still just navigate.
          if (onSelect && !(e.target as HTMLElement).closest('a,button')) onSelect(id)
        }}
        className={`relative rounded-2xl border bg-card p-4 shadow-soft transition-colors ${
          active ? 'border-volt ring-2 ring-volt/40' : 'border-sepia/15'
        } ${onSelect ? 'cursor-pointer' : ''}`}
      >
        {onSelect ? (
          <button
            type="button"
            aria-pressed={active}
            aria-label={`Show stop ${shown}, ${stop.name}, on the map`}
            onClick={() => onSelect(id)}
            className="absolute -left-[2.975rem] top-2.5 grid size-11 place-items-center rounded-full"
          >
            <span aria-hidden="true" className={`${num} ${active ? 'border-ink bg-spark ring-2 ring-volt ring-offset-2 ring-offset-paper' : 'border-ink/20 bg-spark'}`}>
              {shown}
            </span>
          </button>
        ) : (
          <span aria-hidden="true" className={`absolute -left-[2.6rem] top-4 ${num} border-ink/20 bg-spark`}>
            {shown}
          </span>
        )}
        <p className="font-mono text-sm text-ink">
          <span className="sr-only">Stop {shown}{lunch ? ', lunch' : ''}. </span>
          <time>{stop.arrive}</time>
          {' – '}
          <time>{stop.depart}</time>
        </p>
        <h3 className="mt-1 font-display text-lg font-bold leading-tight tracking-[-0.02em] text-leaf-deep">
          <Link to={`/places/${id}`} state={linkState} className="inline-flex min-h-11 items-center hover:underline">
            {stop.name}
          </Link>
        </h3>
        <p className="text-sm text-sepia">{stop.area ?? stop.zone}</p>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.8rem] text-ink">
          <li className="flex items-center gap-1">
            <Clock {...ICON} size={14} /> {formatMinutes(stop.visit_minutes)} {lunch ? 'for lunch' : 'visit'}
          </li>
          {lunch && stop.open_window && <li>Open {stop.open_window.replace('-', '–')}</li>}
          {stop.wait_minutes > 0 && (
            <li className="flex items-center gap-1">
              <AlarmClock {...ICON} size={14} /> wait {formatMinutes(stop.wait_minutes)}, opens {stop.visit_start}
            </li>
          )}
          <li>{fee ? `Entry ${fee}` : 'Entry fee not recorded'}</li>
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {lunch && <LunchTag />}
          {stop.access === 'exterior_only' && (
            <span className="inline-flex min-h-7 items-center rounded-full border border-steel/30 bg-steel-soft px-3 py-0.5 text-xs font-medium text-ink">
              Seen from outside only
            </span>
          )}
          <VerificationBadge status={stop.verification} lastVerified={stop.last_verified} />
        </div>
        <Feature name="whyThisStop">
          <WhyThisStop why={stop.why} stopName={stop.name} />
        </Feature>
      </article>
    </li>
  )
}

export function SourceNote({ source }: { source: ItineraryResponse['source'] }) {
  return (
    <p className="flex items-center gap-1.5 font-mono text-xs text-steel">
      {source === 'recommender' ? <Sparkles {...ICON} size={14} /> : <CircleDashed {...ICON} size={14} />}
      {source === 'recommender'
        ? 'Ranked with the AI recommender'
        : source === 'shared'
          ? 'Stops as shared, re-timed against our data'
          : 'Basic ranking used (AI service unavailable)'}
    </p>
  )
}

/** Approximate-times note, unverified warning, and the API's other notes. */
export function PlanNotes({ data }: { data: ItineraryResponse }) {
  const unverified = data.verification_mix?.unverified ?? 0
  const others = (data.notes ?? []).filter((n) => !/approximate|unverified/i.test(n))
  return (
    <div className="flex flex-col gap-2 text-sm">
      {unverified > 0 && (
        <p className="flex gap-2 rounded-2xl border border-steel/30 bg-steel-soft p-3 text-ink">
          <TriangleAlert {...ICON} size={18} className="mt-0.5 shrink-0" />
          <span>
            {unverified === 1 ? '1 stop is' : `${unverified} stops are`} not yet checked by us. Confirm opening hours before you go.
          </span>
        </p>
      )}
      <p className="flex gap-2 text-sepia">
        <Info {...ICON} size={18} className="mt-0.5 shrink-0" />
        <span>{data.note || 'Times and fares are approximate.'}</span>
      </p>
      {others.map((n) => (
        <p key={n} className="flex gap-2 text-sepia">
          <Info {...ICON} size={18} className="mt-0.5 shrink-0" />
          <span>{n}</span>
        </p>
      ))}
    </div>
  )
}

export function MissingPlaces({ data, linkState }: { data: ItineraryResponse; linkState?: object }) {
  const counts = Object.entries(data.filtered_counts ?? {}).filter(([, n]) => n > 0)
  if (!data.dropped.length && !counts.length) return null
  return (
    <details className="group rounded-2xl border border-sepia/15 bg-card p-4">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold text-ink [&::-webkit-details-marker]:hidden">
        Why some places are missing
        <ChevronDown {...ICON} className="transition-transform group-open:rotate-180" />
      </summary>
      {data.dropped.length > 0 && (
        <ul className="mt-2 flex flex-col divide-y divide-sepia/10">
          {data.dropped.map((d) => (
            <li key={d.id} className="py-2 text-sm">
              <Link to={`/places/${d.id}`} state={linkState} className="inline-flex min-h-11 items-center font-medium text-leaf hover:underline">
                {d.name}
              </Link>
              <p className="text-ink">{dropReason(d.reason)}</p>
              {d.detail && <p className="text-sepia">{sentence(d.detail)}</p>}
            </li>
          ))}
        </ul>
      )}
      {counts.length > 0 && (
        <div className="mt-3 border-t border-sepia/15 pt-3 text-sm">
          <p className="font-medium text-ink">Not considered for your group or date</p>
          <ul className="mt-1 list-disc pl-5 text-sepia">
            {counts.map(([code, n]) => (
              <li key={code}>{filterLine(code, n)}</li>
            ))}
          </ul>
        </div>
      )}
    </details>
  )
}

/** Where the free lunch happens: the place before it, or the start point. */
function nearLunch(stops: Stop[], i: number, startZone: string): string {
  const before = stops.slice(0, i).reverse().find((s) => s.id !== null)
  return before ? before.name : startZone
}

/** The timed plan: stops with the leg into each, then the way back and the totals. */
export function Timeline({ data, activeId, onSelect, linkState }: { data: ItineraryResponse } & Select) {
  const it = data.itinerary
  const back = it.legs[it.stops.length]
  const numbers = pinNumbers(it.stops)
  const fare = fareRange(it.total_fare_inr)
  return (
    <section aria-label="Your plan" className="flex flex-col gap-4">
      {it.suggested_departure && it.suggested_departure !== it.start && (
        <p role="note" className="flex gap-2 rounded-2xl border border-leaf/30 bg-leaf-soft p-3 text-ink">
          <AlarmClock {...ICON} className="mt-0.5 shrink-0 text-leaf-deep" />
          <span>
            Leave at <strong className="font-mono">{it.suggested_departure}</strong>, not {it.start}. The first stop opens later.
          </span>
        </p>
      )}

      <p className="font-mono text-sm text-sepia">
        {it.stops[0] && isFreeLunch(it.stops[0])
          ? `Lunch near ${it.start_zone} first, then leave at ${it.suggested_departure ?? it.start}`
          : `From ${it.start_zone} at ${it.suggested_departure ?? it.start}`}
      </p>

      <ol className="flex flex-col gap-1">
        {it.stops.map((s, i) =>
          isFreeLunch(s) ? (
            <FreeLunchCard key={`lunch-${s.order}`} stop={s} near={nearLunch(it.stops, i, it.start_zone)} />
          ) : (
            <StopCard
              key={s.id}
              stop={s}
              num={numbers.get(s.order) ?? s.order}
              leg={it.legs[i]}
              activeId={activeId}
              onSelect={onSelect}
              linkState={linkState}
            />
          ),
        )}
        <li className="relative pl-12">
          <span aria-hidden="true" className="absolute left-[1.05rem] top-0 h-6 border-l-2 border-dotted border-volt/70" />
          {back && <LegLine leg={back} label={`Back to ${it.end_zone}`} />}
          <p className="relative flex items-center gap-2 font-medium text-ink">
            <span aria-hidden="true" className="absolute -left-[2.6rem] grid size-8 place-items-center rounded-full border border-ink/20 bg-card text-leaf-deep">
              <House {...ICON} size={16} />
            </span>
            Back at {it.end_zone}
            {it.finish && (
              <>
                {' by '}
                <time className="font-mono">{it.finish}</time>
              </>
            )}
          </p>
        </li>
      </ol>

      <dl className="grid gap-3 rounded-2xl sm:grid-cols-2 border border-sepia/15 bg-card p-4 font-mono">
        <div>
          <dt className="text-[0.7rem] uppercase tracking-[0.14em] text-sepia">Estimated travel cost</dt>
          <dd className="text-base text-ink">{fare ?? 'Not known'}</dd>
        </div>
        <div>
          <dt className="text-[0.7rem] uppercase tracking-[0.14em] text-sepia">Finish</dt>
          <dd className="text-base text-ink">{it.finish ? `${it.finish}, ${it.end_zone}` : 'Not known'}</dd>
        </div>
      </dl>
    </section>
  )
}

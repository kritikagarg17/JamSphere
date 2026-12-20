import { CalendarDays, Check, CircleAlert, Clock, CloudOff, Compass, Heart, ListOrdered, LocateFixed, MapPin, Route, Users } from 'lucide-react'
import { PLAN_OFFLINE } from '../../lib/online'
import { useId, type ReactNode, type RefObject } from 'react'
import type { Zone } from '../../lib/api'
import { formatDateLong } from '../../lib/format'
import { LOCATE_MESSAGES, SECURE_NOTE, type LocateState } from '../../lib/useMyLocation'
import { GROUPS, interestChips, MAX_STOPS, type Field, type InterestChip, type FieldErrors, type PlanForm as Form } from '../../lib/planForm'
import { ICON } from '../icons'

type Props = {
  form: Form
  onChange: (next: Form) => void
  zones: Zone[] | null
  zonesFailed: boolean
  /** Interest chips in display order; the built-in list when left out. */
  interests?: InterestChip[]
  errors: FieldErrors
  summary: string[]
  summaryRef?: RefObject<HTMLDivElement | null>
  busy: boolean
  /** Offline: Build my day is off and says it needs a connection. */
  offline?: boolean
  onSubmit: () => void
  /** "Use my location": asks the browser once per click; only the nearest zone is used. */
  location?: { state: LocateState; locate: () => void }
}

function LocateStatus({ state }: { state: LocateState }) {
  if (state.kind === 'idle') return null
  const text =
    state.kind === 'locating'
      ? 'Finding your position…'
      : state.kind === 'found'
        ? LOCATE_MESSAGES.found(state.zone)
        : state.kind === 'outside'
          ? LOCATE_MESSAGES.outside
          : state.message
  const plain = state.kind === 'locating' || state.kind === 'found'
  return (
    <p className={`mt-1.5 flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-sm ${plain ? 'bg-leaf-deep text-white' : 'bg-white font-medium text-ink'}`}>
      {plain ? <LocateFixed {...ICON} size={16} className="mt-0.5 shrink-0" /> : <CircleAlert {...ICON} size={16} className="mt-0.5 shrink-0 text-signal" />}
      {text}
    </p>
  )
}

const input =
  'min-h-11 w-full min-w-0 rounded-xl border border-white/0 bg-white px-2.5 text-ink aria-[invalid=true]:border-signal aria-[invalid=true]:border-2'

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-white px-2.5 py-1.5 text-sm font-medium text-signal">
      <CircleAlert {...ICON} size={16} className="mt-0.5 shrink-0" />
      {message}
    </p>
  )
}

function Label({ icon, children, htmlFor, id }: { icon: ReactNode; children: ReactNode; htmlFor?: string; id?: string }) {
  const cls = 'mb-1.5 flex items-center gap-2 font-semibold text-white'
  return htmlFor ? (
    <label htmlFor={htmlFor} className={cls}>
      {icon}
      {children}
    </label>
  ) : (
    <span id={id} className={cls}>
      {icon}
      {children}
    </span>
  )
}

function ToggleChip({ selected, onToggle, children }: { selected: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
        selected ? 'border-white bg-white text-leaf-deep' : 'border-white/70 text-white hover:bg-leaf-deep'
      }`}
    >
      {selected && <Check {...ICON} size={16} />}
      {children}
    </button>
  )
}

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item]
}

/** The planner form, drawn on a leaf panel (the rail on desktop, the bottom sheet on mobile). */
export function PlanForm({ form, onChange, zones, zonesFailed, interests, errors, summary, summaryRef, busy, offline = false, onSubmit, location }: Props) {
  const uid = useId()
  const secureId = useId()
  const id = (f: Field) => `${uid}-${f}`
  const err = (f: Field) => `${uid}-${f}-error`
  const a11y = (f: Field) => ({ 'aria-invalid': !!errors[f], 'aria-describedby': errors[f] ? err(f) : undefined })
  const set = (patch: Partial<Form>) => onChange({ ...form, ...patch })
  const zone = zones?.find((z) => z.name === form.start_zone)
  const fieldCount = Object.values(errors).filter(Boolean).length

  return (
    <form
      noValidate
      aria-label="Plan your day"
      className="on-leaf flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {(summary.length > 0 || fieldCount > 0) && (
        <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-2xl bg-white p-3.5 text-sm text-ink">
          <p className="flex items-center gap-2 font-semibold text-signal">
            <CircleAlert {...ICON} size={18} />
            {summary.length ? 'The planner could not use this request' : 'A few things to fix'}
          </p>
          <ul className="mt-1.5 flex flex-col gap-1 pl-7">
            {summary.map((m) => (
              <li key={m}>{m}</li>
            ))}
            {fieldCount > 0 && <li>{fieldCount === 1 ? 'One field below needs a look.' : `${fieldCount} fields below need a look.`}</li>}
          </ul>
        </div>
      )}

      <div>
        <Label icon={<CalendarDays {...ICON} />} htmlFor={id('date')}>
          Date
        </Label>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <input id={id('date')} type="date" className={`${input} max-w-[12rem]`} value={form.date} onChange={(e) => set({ date: e.target.value })} {...a11y('date')} />
          <output htmlFor={id('date')} aria-live="polite" className="font-mono text-sm">
            {formatDateLong(form.date) ?? 'No date picked'}
          </output>
        </div>
        <FieldError id={err('date')} message={errors.date} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label icon={<Clock {...ICON} />} htmlFor={id('start_time')}>
            Start
          </Label>
          <input id={id('start_time')} type="time" className={input} value={form.start_time} onChange={(e) => set({ start_time: e.target.value })} {...a11y('start_time')} />
        </div>
        <div>
          <Label icon={<Clock {...ICON} />} htmlFor={id('end_time')}>
            End
          </Label>
          <input id={id('end_time')} type="time" className={input} value={form.end_time} onChange={(e) => set({ end_time: e.target.value })} {...a11y('end_time')} />
        </div>
        <div className="col-span-2 -mt-1 empty:hidden">
          <FieldError id={err('start_time')} message={errors.start_time} />
          <FieldError id={err('end_time')} message={errors.end_time} />
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-end justify-between gap-x-2">
          <Label icon={<MapPin {...ICON} />} htmlFor={id('start_zone')}>
            Start and end in
          </Label>
          {location && (
            <button
              type="button"
              onClick={location.locate}
              disabled={location.state.kind === 'locating'}
              aria-describedby={secureId}
              className="mb-0.5 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/60 px-3 text-sm font-semibold text-white hover:bg-leaf-deep disabled:opacity-70"
            >
              <LocateFixed {...ICON} size={16} />
              Use my location
            </button>
          )}
        </div>
        <select
          id={id('start_zone')}
          className={input}
          value={form.start_zone}
          disabled={!zones}
          onChange={(e) => set({ start_zone: e.target.value })}
          {...a11y('start_zone')}
        >
          <option value="">{zones ? 'Choose an area' : zonesFailed ? 'Areas did not load' : 'Loading areas…'}</option>
          {zones?.map((z) => (
            <option key={z.name} value={z.name}>
              {z.name}
            </option>
          ))}
        </select>
        {zone && zone.areas.length > 0 && (
          <p className="mt-1.5 text-sm text-white">
            Covers {zone.areas.slice(0, 3).join(', ')}
            {zone.areas.length > 3 ? ` and ${zone.areas.length - 3} more` : ''}
          </p>
        )}
        <FieldError id={err('start_zone')} message={errors.start_zone ?? (zonesFailed ? 'Starting areas did not load. Check your connection and reload.' : undefined)} />
        {location && (
          <>
            <div aria-live="polite">
              <LocateStatus state={location.state} />
            </div>
            <p id={secureId} className="mt-1.5 font-mono text-xs text-white">
              {SECURE_NOTE}
            </p>
          </>
        )}
      </div>

      <fieldset aria-describedby={errors.group ? err('group') : undefined}>
        <legend className="contents">
          <Label icon={<Users {...ICON} />}>Who is coming</Label>
        </legend>
        <div className="flex flex-wrap gap-2">
          {GROUPS.map((g) => (
            <ToggleChip key={g.id} selected={form.group.includes(g.id)} onToggle={() => set({ group: toggle(form.group, g.id) })}>
              {g.label}
            </ToggleChip>
          ))}
        </div>
        <FieldError id={err('group')} message={errors.group} />
      </fieldset>

      <fieldset aria-describedby={errors.interests ? err('interests') : undefined}>
        <legend className="contents">
          <Label icon={<Heart {...ICON} />}>What you enjoy</Label>
        </legend>
        <div className="flex flex-wrap gap-2">
          {(interests ?? interestChips(null)).map((i) => (
            <ToggleChip key={i.id} selected={form.interests.includes(i.id)} onToggle={() => set({ interests: toggle(form.interests, i.id) })}>
              {i.label}
            </ToggleChip>
          ))}
        </div>
        <FieldError id={err('interests')} message={errors.interests} />
      </fieldset>

      <div>
        <Label icon={<ListOrdered {...ICON} />} htmlFor={id('max_stops')}>
          Most stops
        </Label>
        <input
          id={id('max_stops')}
          type="number"
          inputMode="numeric"
          min={MAX_STOPS.min}
          max={MAX_STOPS.max}
          className={`${input} max-w-28`}
          value={form.max_stops}
          onChange={(e) => set({ max_stops: e.target.value })}
          {...a11y('max_stops')}
        />
        <FieldError id={err('max_stops')} message={errors.max_stops} />
      </div>

      <button
        type="submit"
        disabled={busy || offline}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-white px-5 font-semibold text-leaf-deep shadow-soft hover:bg-leaf-soft disabled:opacity-70"
      >
        {busy ? <Compass {...ICON} /> : <Route {...ICON} />}
        {busy ? 'Shaping your day…' : 'Build my day'}
      </button>
      {offline && (
        <p role="status" className="flex items-start gap-2 rounded-lg bg-white px-2.5 py-1.5 text-sm font-medium text-ink">
          <CloudOff {...ICON} size={16} className="mt-0.5 shrink-0 text-signal" />
          {PLAN_OFFLINE}
        </p>
      )}
    </form>
  )
}

import { ArrowLeft, Route } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { MissingPlaces, PlanNotes, SourceNote, Timeline } from '../components/planner/Timeline'
import { formatDate } from '../lib/format'
import { getSaved, listSaved, SAVED_LIMIT, type SavedPlan } from '../lib/savedPlans'
import { Page } from './Page'

function title(p: SavedPlan) {
  return `${formatDate(p.request.date) ?? p.request.date}, from ${p.request.start_zone}`
}

function Empty() {
  return (
    <EmptyState sketch="roundabout" title="Nothing saved yet">
      <p className="text-ink">Every plan you build is kept on this device, the last {SAVED_LIMIT} of them, and opens without a connection.</p>
      <Button to="/plan" icon={<Route {...ICON} />} className="self-start">
        Plan my day
      </Button>
    </EmptyState>
  )
}

export function Saved() {
  const plans = listSaved()
  return (
    <Page lines={['Saved trips']} lead={plans.length ? `Your last ${SAVED_LIMIT} plans stay on this device and open offline.` : undefined}>
      {plans.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {plans.map((p) => {
            const stops = p.response.itinerary.stops
            return (
              <li key={p.id}>
                <Link to={`/saved/${p.id}`} className="paper-card flex h-full flex-col gap-1 rounded-[1.5rem] border border-sepia/10 p-5 shadow-soft hover:border-leaf">
                  <span className="font-display text-lg font-bold tracking-[-0.02em] text-leaf-deep">{title(p)}</span>
                  <span className="font-mono text-sm text-ink">
                    {p.request.start_time}–{p.request.end_time} · {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · {p.request.group.join(', ')}
                  </span>
                  <span className="text-sm text-sepia">{stops.map((s) => s.name).join(' → ')}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <Empty />
      )}
    </Page>
  )
}

export function SavedPlanPage() {
  const { id = '' } = useParams()
  const plan = getSaved(id)
  if (!plan) {
    return (
      <Page lines={['Plan not found']}>
        <EmptyState sketch="roundabout" title="This plan is not on this device">
          <p className="text-ink">Saved plans live in this browser only. It may have been replaced by newer ones.</p>
          <Button to="/saved" variant="secondary" icon={<ArrowLeft {...ICON} />} className="self-start">
            All saved trips
          </Button>
        </EmptyState>
      </Page>
    )
  }
  return (
    <Page lines={[title(plan)]} lead={`Planned ${formatDate(plan.savedAt.slice(0, 10)) ?? ''}. Times are as they were then.`}>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <Link to="/saved" className="inline-flex min-h-11 items-center gap-2 self-start font-medium text-leaf hover:underline">
          <ArrowLeft {...ICON} /> All saved trips
        </Link>
        <SourceNote source={plan.response.source} />
        <Timeline data={plan.response} />
        <PlanNotes data={plan.response} />
        <MissingPlaces data={plan.response} />
      </div>
    </Page>
  )
}

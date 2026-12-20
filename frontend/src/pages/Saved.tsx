import { ArrowLeft, FileUp, Pencil, Route, Trash2 } from 'lucide-react'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { PlanActions } from '../components/planner/PlanActions'
import { MissingPlaces, PlanNotes, SourceNote, Timeline } from '../components/planner/Timeline'
import { formatDate } from '../lib/format'
import { deletePlan, getSaved, listSaved, NAME_MAX, renamePlan, SAVED_LIMIT, storageAvailable, type SavedPlan } from '../lib/savedPlans'
import { deleteAllPlans } from '../lib/planSession'
import { readPlanFile, SHARE_PATH } from '../lib/share'
import { visitCountLabel } from '../lib/stops'
import { Page } from './Page'

const small =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold text-leaf-deep hover:bg-leaf-soft'
const MAX_IMPORT_BYTES = 64 * 1024

function stopCount(p: SavedPlan) {
  return visitCountLabel(p.response.itinerary.stops)
}

function StorageBlocked() {
  return (
    <p role="alert" className="rounded-2xl border border-signal/30 bg-card p-4 text-ink">
      This browser is not letting JamSphere store anything (private mode or blocked storage), so plans cannot be saved here.
      Share links and Download still work.
    </p>
  )
}

function Import() {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_IMPORT_BYTES) {
      setError('This file is too large to be a JamSphere plan. Nothing was imported.')
      return
    }
    const result = readPlanFile(await file.text())
    if (!result.ok) {
      setError(result.message)
      return
    }
    setError('')
    navigate(`${SHARE_PATH}#p=${result.code}`, { state: { name: result.name } })
  }

  return (
    <div className="flex flex-col gap-2">
      <input ref={input} type="file" accept=".json,application/json" onChange={onFile} className="sr-only" tabIndex={-1} aria-hidden="true" />
      <Button variant="secondary" icon={<FileUp {...ICON} size={18} />} onClick={() => input.current?.click()} className="self-start">
        Import a plan file
      </Button>
      {error && (
        <p role="alert" className="rounded-2xl border border-signal/30 bg-card p-3 text-sm text-ink">
          {error}
        </p>
      )}
    </div>
  )
}

/** Clears every plan on this device (saved list and the planner's latest plan), after a confirm step. */
function DeleteAll({ onDone }: { onDone: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false)
  if (!confirming)
    return (
      <Button variant="ghost" icon={<Trash2 {...ICON} size={18} />} onClick={() => setConfirming(true)} className="self-start bg-paper/95">
        Delete all my saved plans
      </Button>
    )
  return (
    <div role="group" aria-label="Confirm delete all" className="flex flex-col gap-2 rounded-2xl border border-signal/30 bg-card p-4">
      <p className="text-ink">Delete every saved plan and the latest plan from this device? This cannot be undone.</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${small} bg-signal text-white hover:bg-signal/90`}
          onClick={() => {
            const ok = deleteAllPlans()
            setConfirming(false)
            onDone(ok ? 'All plans deleted from this device.' : 'Could not delete the plans on this device. Try again.')
          }}
        >
          Delete all plans
        </button>
        <button type="button" className={small} onClick={() => setConfirming(false)}>
          Keep them
        </button>
      </div>
    </div>
  )
}

function PlanRow({ plan, onChange }: { plan: SavedPlan; onChange: () => void }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  const [name, setName] = useState(plan.name)
  const [error, setError] = useState('')

  function submitRename(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) {
      setError('Give the plan a name.')
      return
    }
    if (!renamePlan(plan.id, name)) {
      setError('Could not rename it on this device. Try again.')
      return
    }
    setError('')
    setMode('view')
    onChange()
  }

  return (
    <li className="paper-card flex flex-col gap-2 rounded-[1.5rem] border border-sepia/10 p-5 shadow-soft">
      {mode === 'rename' ? (
        <form onSubmit={submitRename} className="flex flex-col gap-2" aria-label={`Rename ${plan.name}`}>
          <label className="flex flex-col gap-1 text-sm font-semibold text-ink">
            Plan name
            <input
              value={name}
              maxLength={NAME_MAX}
              autoFocus
              onChange={(e) => setName(e.target.value)}
              className="min-h-11 rounded-xl border border-sepia/30 bg-white px-3 font-normal"
            />
          </label>
          {error && <p className="text-sm text-signal">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit">Save name</Button>
            <Button variant="ghost" onClick={() => (setName(plan.name), setError(''), setMode('view'))}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Link to={`/saved/${plan.id}`} className="flex min-h-11 flex-col gap-1 hover:underline">
          <span className="font-display text-lg font-bold tracking-[-0.02em] text-leaf-deep">{plan.name}</span>
          <span className="font-mono text-sm text-ink">
            {formatDate(plan.request.date) ?? plan.request.date} · {plan.request.start_time}–{plan.request.end_time} · {stopCount(plan)}
          </span>
        </Link>
      )}
      <span className="text-sm text-sepia">{plan.response.itinerary.stops.map((s) => s.name).join(' → ')}</span>
      {mode === 'delete' ? (
        <div role="group" aria-label="Confirm delete" className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-ink">Delete this plan from this device?</span>
          <button
            type="button"
            className={`${small} bg-signal text-white hover:bg-signal/90`}
            onClick={() => {
              deletePlan(plan.id)
              onChange()
            }}
          >
            Delete
          </button>
          <button type="button" className={small} onClick={() => setMode('view')}>
            Keep it
          </button>
        </div>
      ) : (
        mode === 'view' && (
          <div className="flex flex-wrap gap-1">
            <Link to={`/saved/${plan.id}`} className={small}>
              <Route {...ICON} size={16} /> Open
            </Link>
            <button type="button" className={small} onClick={() => setMode('rename')} aria-label={`Rename ${plan.name}`}>
              <Pencil {...ICON} size={16} /> Rename
            </button>
            <button type="button" className={small} onClick={() => setMode('delete')} aria-label={`Delete ${plan.name}`}>
              <Trash2 {...ICON} size={16} /> Delete
            </button>
          </div>
        )
      )}
    </li>
  )
}

export function Saved() {
  const [plans, setPlans] = useState(listSaved)
  const [announce, setAnnounce] = useState('')
  const available = storageAvailable()
  const refresh = (message: string) => {
    setPlans(listSaved())
    setAnnounce(message)
  }
  return (
    <Page
      lines={['My plans']}
      lead={`Up to ${SAVED_LIMIT} plans stay on this device. Nothing leaves your browser unless you share it.`}
    >
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <div className="flex flex-col gap-4">
        {!available && <StorageBlocked />}
        {plans.length ? (
          <>
            <p className="font-mono text-sm text-sepia">
              {plans.length} of {SAVED_LIMIT} saved
            </p>
            <ul className="grid gap-3 md:grid-cols-2">
              {plans.map((p) => (
                <PlanRow key={p.id} plan={p} onChange={() => refresh('My plans updated.')} />
              ))}
            </ul>
          </>
        ) : (
          <EmptyState sketch="roundabout" title="Nothing saved yet">
            <p className="text-ink">Build a day, then tap Save plan. It stays on this device.</p>
            <Button to="/plan" icon={<Route {...ICON} />} className="self-start">
              Plan my day
            </Button>
          </EmptyState>
        )}
        <Import />
        {available && <DeleteAll onDone={refresh} />}
      </div>
    </Page>
  )
}

export function SavedPlanPage() {
  const { id = '' } = useParams()
  const [plan, setPlan] = useState(() => getSaved(id))
  if (!plan) {
    return (
      <Page lines={['Plan not found']}>
        <EmptyState sketch="roundabout" title="This plan is not on this device">
          <p className="text-ink">
            Saved plans live in this browser only. It may have been deleted, or saved on another device. To open a plan
            from another device, use Share there and open the link here.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button to="/plan" icon={<Route {...ICON} />}>
              Plan my day
            </Button>
            <Button to="/saved" variant="secondary" icon={<ArrowLeft {...ICON} />}>
              My plans
            </Button>
          </div>
        </EmptyState>
      </Page>
    )
  }
  return (
    <Page lines={[plan.name]} lead={`Saved ${formatDate(plan.savedAt.slice(0, 10)) ?? ''}. Times are as they were then.`}>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
        <Link to="/saved" className="inline-flex min-h-11 items-center gap-2 self-start font-medium text-leaf hover:underline print:hidden">
          <ArrowLeft {...ICON} /> My plans
        </Link>
        <PlanActions request={plan.request} response={plan.response} name={plan.name} savedId={plan.id} onSaved={setPlan} note="Saved on this device only. Use Share to open it elsewhere." />
        <SourceNote source={plan.response.source} />
        <Timeline data={plan.response} />
        <PlanNotes data={plan.response} />
        <MissingPlaces data={plan.response} />
      </div>
    </Page>
  )
}

import { List, Map as MapIcon, Search } from 'lucide-react'
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { BestNow } from '../components/BestNow'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { Chip } from '../components/Chip'
import { EmptyState } from '../components/EmptyState'
import { Feature } from '../components/Feature'
import { FeaturedStack } from '../components/FeaturedStack'
import { ICON } from '../components/icons'
import { PlacesMap } from '../components/map/lazy'
import { NoResults } from '../components/NoResults'
import { PlaceIndex } from '../components/PlaceIndex'
import { Skeleton } from '../components/Skeleton'
import { api as defaultApi, type ApiClient, type Place } from '../lib/api'
import { categoryLabel } from '../lib/categories'
import { useDebounced } from '../lib/useDebounced'
import { Page } from './Page'

type Loaded = { key: string; places: Place[] } | { key: string; error: string }

function useLoad(key: string | null, load: (signal: AbortSignal) => Promise<Place[]>): Loaded | null {
  const [state, setState] = useState<Loaded | null>(null)
  const run = useEffectEvent((signal: AbortSignal) => load(signal))
  useEffect(() => {
    if (key === null) return
    const ctrl = new AbortController()
    run(ctrl.signal)
      .then((places) => setState({ key, places }))
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) setState({ key, error: e.message })
      })
    return () => ctrl.abort()
  }, [key])
  return state?.key === key ? state : null
}

const PAGE = 30

const ListSkeleton = () => (
  <div className="flex flex-col gap-3" aria-busy="true">
    <Skeleton className="h-12 w-full" label="Loading places" />
    <Skeleton className="h-12 w-full" />
    <Skeleton className="h-12 w-full" />
  </div>
)

export function Discover({ client = defaultApi, now: nowProp }: { client?: Pick<ApiClient, 'allPlaces'>; now?: Date }) {
  const [params, setParams] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  const category = params.get('category') ?? ''
  const view = params.get('view') === 'map' ? 'map' : 'list'
  const [now] = useState(() => nowProp ?? new Date())
  const fieldId = useId()
  const field = useRef<HTMLInputElement>(null)
  const location = useLocation()

  // The field follows the URL (nav search, back button) and writes back to it after a short pause.
  const [text, setText] = useState(q)
  const [shownQ, setShownQ] = useState(q)
  if (q !== shownQ) {
    setShownQ(q)
    setText(q)
  }
  const typed = useDebounced(text.trim())
  const writeUrl = useEffectEvent((value: string) => {
    if (value === q) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
  })
  useEffect(() => writeUrl(typed), [typed])

  useEffect(() => {
    if ((location.state as { focusSearch?: boolean } | null)?.focusSearch) field.current?.focus()
  }, [location.state])

  const all = useLoad('all', (signal) => client.allPlaces({}, signal))
  const filtered = !!(q || category)
  const matches = useLoad(filtered ? `${q}|${category}` : null, (signal) =>
    client.allPlaces({ q: q || undefined, category: category || undefined }, signal),
  )
  const list = filtered ? matches : all
  const listKey = `${q}|${category}`
  const [shown, setShown] = useState({ key: listKey, n: PAGE })
  const limit = shown.key === listKey ? shown.n : PAGE

  const allPlaces = all && 'places' in all ? all.places : null
  const featured = useMemo(() => allPlaces?.filter((p) => p.iconic) ?? [], [allPlaces])
  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of allPlaces ?? []) for (const c of p.category ?? []) counts.set(c, (counts.get(c) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1])
  }, [allPlaces])

  function pickView(v: 'list' | 'map') {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (v === 'map') next.set('view', 'map')
        else next.delete('view')
        return next
      },
      { replace: true },
    )
  }

  function pickCategory(c: string) {
    setParams((prev) => {
      const next = new URLSearchParams(prev)
      if (c && c !== category) next.set('category', c)
      else next.delete('category')
      return next
    })
  }

  return (
    <Page lines={['Discover', 'Jamshedpur']} lead="Places in and around Jamshedpur, with their hours, entry fees and verification status.">
      <div className="flex flex-col gap-10">
        {all === null && <Skeleton className="h-72 w-full rounded-[1.75rem]" label="Loading featured places" />}
        {all && 'error' in all && (
          <EmptyState sketch="dalma" title="The places did not load">
            <p className="text-ink">{all.error}</p>
          </EmptyState>
        )}
        {allPlaces && <FeaturedStack places={featured} />}
        {allPlaces && <BestNow places={allPlaces} now={now} />}

        <section aria-labelledby="browse-h" className="flex flex-col gap-4">
          <h2 id="browse-h" className="font-display text-2xl font-bold tracking-[-0.02em] text-leaf-deep md:text-3xl">
            Browse every place
          </h2>
          <Card className="flex flex-col gap-5">
            <div className="flex flex-col gap-4 md:flex-row md:items-center">
              <form role="search" onSubmit={(e) => e.preventDefault()} className="relative md:w-96">
                <label htmlFor={fieldId} className="sr-only">
                  Search places on Discover
                </label>
                <Search {...ICON} size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sepia" />
                <input
                  ref={field}
                  id={fieldId}
                  type="search"
                  data-search="page"
                  autoComplete="off"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Name, area or kind of place"
                  className="min-h-12 w-full rounded-full border border-sepia/25 bg-white pl-11 pr-4 text-ink placeholder:text-sepia"
                />
              </form>
              <Feature name="map">
                <div role="group" aria-label="View" className="flex gap-1 md:ml-auto">
                  <Chip icon={<List {...ICON} size={16} />} selected={view === 'list'} onToggle={() => pickView('list')}>
                    List
                  </Chip>
                  <Chip icon={<MapIcon {...ICON} size={16} />} selected={view === 'map'} onToggle={() => pickView('map')}>
                    Map
                  </Chip>
                </div>
              </Feature>
            </div>
            {categories.length > 0 && (
              <div role="group" aria-label="Category" className="flex flex-wrap gap-2">
                <Chip selected={!category} onToggle={() => pickCategory('')}>
                  All
                </Chip>
                {categories.map(([c, n]) => (
                  <Chip key={c} selected={category === c} onToggle={() => pickCategory(c)}>
                    {categoryLabel(c)} <span className="font-mono text-xs opacity-80">{n}</span>
                  </Chip>
                ))}
              </div>
            )}

            <div aria-live="polite" className="flex flex-col gap-3">
              {list === null && <ListSkeleton />}
              {list && 'error' in list && <p className="text-ink">{list.error}</p>}
              {list && 'places' in list && (
                <>
                  <p className="on-picture -ml-2 font-mono text-xs uppercase tracking-[0.14em] text-sepia">
                    {list.places.length} {list.places.length === 1 ? 'place' : 'places'}
                    {q && ` matching “${q}”`}
                    {category && ` in ${categoryLabel(category)}`}
                  </p>
                  {list.places.length === 0 ? (
                    <NoResults q={q || categoryLabel(category)} />
                  ) : view === 'map' ? (
                    <PlacesMap places={list.places} className="h-[26rem] md:h-[34rem]" />
                  ) : (
                    <PlaceIndex places={list.places.slice(0, limit)} />
                  )}
                  {view === 'list' && list.places.length > limit && (
                    <Button variant="secondary" className="self-center" onClick={() => setShown({ key: listKey, n: limit + PAGE })}>
                      Show {Math.min(PAGE, list.places.length - limit)} more of {list.places.length - limit}
                    </Button>
                  )}
                </>
              )}
            </div>
          </Card>
        </section>
      </div>
    </Page>
  )
}

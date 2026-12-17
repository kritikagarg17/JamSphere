import { Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api as defaultApi, type ApiClient, type Place } from '../lib/api'
import { useDebounced } from '../lib/useDebounced'
import { ICON } from './icons'
import { NoResults } from './NoResults'

const SHOWN = 6

type Results = { q: string; places: Place[]; total: number } | { q: string; error: string }

/**
 * Search field in the nav. Results appear under it as you type (debounced); Enter opens the full list on Discover.
 * Press / anywhere to focus it (see useSlashFocus).
 */
export function SearchSlot({ className = '', client = defaultApi }: { className?: string; client?: Pick<ApiClient, 'places'> }) {
  const id = useId()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState<Results | null>(null)
  const term = useDebounced(q.trim())
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const box = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!term) return
    const ctrl = new AbortController()
    client
      .places({ q: term, limit: SHOWN }, ctrl.signal)
      .then((r) => setResults({ q: term, places: r.places, total: r.total }))
      .catch((e: Error) => {
        if (!ctrl.signal.aborted) setResults({ q: term, error: e.message })
      })
    return () => ctrl.abort()
  }, [client, term])

  // Close when the page changes or focus leaves the box.
  const [shownPath, setShownPath] = useState(pathname)
  if (pathname !== shownPath) {
    setShownPath(pathname)
    setOpen(false)
  }
  useEffect(() => {
    function away(e: FocusEvent | MouseEvent) {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('focusin', away)
    document.addEventListener('mousedown', away)
    return () => {
      document.removeEventListener('focusin', away)
      document.removeEventListener('mousedown', away)
    }
  }, [])

  function submit(e: FormEvent) {
    e.preventDefault()
    setOpen(false)
    const t = q.trim()
    navigate(t ? `/discover?q=${encodeURIComponent(t)}` : '/discover')
  }

  const current = term && results?.q === term ? results : null
  const showPanel = open && !!term

  return (
    <form
      ref={box}
      role="search"
      onSubmit={submit}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      className={`relative ${className}`}
    >
      <label htmlFor={id} className="sr-only">
        Search places
      </label>
      <Search {...ICON} size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sepia" />
      <input
        id={id}
        type="search"
        data-search="nav"
        autoComplete="off"
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        aria-controls={`${id}-results`}
        aria-describedby={`${id}-hint`}
        placeholder="Search places"
        className="min-h-11 w-full rounded-full border border-sepia/25 bg-white pl-10 pr-9 text-sm text-ink placeholder:text-sepia"
      />
      <kbd
        id={`${id}-hint`}
        className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-sepia/30 px-1.5 font-mono text-[0.7rem] text-sepia ${q ? 'opacity-0' : ''}`}
      >
        <span className="sr-only">Press </span>/<span className="sr-only"> to search</span>
      </kbd>
      <div
        id={`${id}-results`}
        role="region"
        aria-label="Search results"
        aria-live="polite"
        hidden={!showPanel}
        className="paper-card absolute right-0 top-full z-40 mt-2 w-[22rem] max-w-[calc(100vw-2rem)] rounded-3xl border border-sepia/15 p-3 shadow-lift"
      >
        {showPanel && !current && <p className="px-2 py-2 font-mono text-xs text-sepia">Looking…</p>}
        {showPanel && current && 'error' in current && <p className="px-2 py-2 text-sm text-ink">{current.error}</p>}
        {showPanel && current && 'places' in current && current.places.length === 0 && (
          <div className="p-2">
            <NoResults q={current.q} onPick={() => setOpen(false)} />
          </div>
        )}
        {showPanel && current && 'places' in current && current.places.length > 0 && (
          <>
            <ul className="flex flex-col">
              {current.places.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`/places/${p.id}`}
                    className="flex min-h-11 flex-col justify-center rounded-2xl px-3 py-1.5 hover:bg-leaf-soft"
                  >
                    <span className="font-medium text-ink">{p.name}</span>
                    {p.area && <span className="font-mono text-xs text-sepia">{p.area}</span>}
                  </Link>
                </li>
              ))}
            </ul>
            <Link
              to={`/discover?q=${encodeURIComponent(current.q)}`}
              className="mt-1 flex min-h-11 items-center rounded-2xl px-3 text-sm font-semibold text-leaf-deep hover:bg-leaf-soft"
            >
              {current.total > current.places.length ? `See all ${current.total} matches` : 'Open in Discover'}
            </Link>
          </>
        )}
      </div>
    </form>
  )
}

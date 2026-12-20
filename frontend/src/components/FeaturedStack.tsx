import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import type { Place } from '../lib/api'
import { categoryLabel } from '../lib/categories'
import { formatFee, formatMinutes } from '../lib/format'
import { hoursSummary } from '../lib/hours'
import { Button } from './Button'
import { Card } from './Card'
import { ICON } from './icons'
import { PlaceThumb } from './PlaceThumb'
import { TypewriterFact, TypewriterFacts } from './TypewriterFact'
import { VerificationBadge } from './VerificationBadge'

/**
 * Featured places: the active one described on the left, a stack of circular thumbnails on the right edge with the
 * active one larger, and dot indicators. On mobile the stack becomes a row under the description.
 */
const WINDOW = 5 // thumbnails shown at once in the desktop stack; the window follows the active one

export function FeaturedStack({ places }: { places: Place[] }) {
  const [active, setActive] = useState(0)
  if (places.length === 0) return null
  const p = places[Math.min(active, places.length - 1)]
  const first = Math.max(0, Math.min(active - Math.floor(WINDOW / 2), places.length - WINDOW))
  return (
    <section aria-labelledby="featured-h" className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <Card className="flex flex-col gap-4">
        <h2 id="featured-h" className="font-mono text-xs uppercase tracking-[0.16em] text-sepia">
          Featured · {active + 1} of {places.length}
        </h2>
        <div className="flex flex-col gap-1">
          <p className="font-display text-3xl font-extrabold leading-none tracking-[-0.03em] text-leaf-deep md:text-5xl">{p.name}</p>
          <p className="text-sepia">
            {[p.area, ...(p.category ?? []).map(categoryLabel)].filter(Boolean).join(' · ')}
          </p>
        </div>
        {p.description && <p className="line-clamp-3 max-w-prose text-ink">{p.description}</p>}
        <TypewriterFacts>
          <TypewriterFact label="Entry" value={formatFee(p.entry_fee_inr)} />
          <TypewriterFact label="Time to spend" value={formatMinutes(p.avg_visit_minutes)} />
          <TypewriterFact label="Hours" value={hoursSummary(p)} />
        </TypewriterFacts>
        <div className="flex flex-wrap items-center gap-3">
          <Button to={`/places/${p.id}`} icon={<ArrowRight {...ICON} />}>
            Open {p.name}
          </Button>
          <VerificationBadge status={p.verification} lastVerified={p.last_verified} />
        </div>
      </Card>

      <div className="flex min-w-0 flex-col items-center gap-2 md:flex-row md:gap-4">
        <ul
          aria-label="Featured places"
          className="-mx-4 flex w-[calc(100%+2rem)] snap-x items-center gap-3 overflow-x-auto px-4 pb-2 md:w-auto md:mx-0 md:flex-col md:items-end md:overflow-visible md:px-0 md:pb-0"
        >
          {places.map((f, i) => {
            const on = i === active
            const inWindow = i >= first && i < first + WINDOW
            return (
              <li key={f.id} className={`snap-start ${inWindow ? '' : 'md:hidden'}`}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setActive(i)}
                  className="group flex min-h-11 flex-col items-center gap-1 md:flex-row-reverse md:gap-3"
                >
                  <PlaceThumb
                    place={f}
                    className={`transition-[width,height] duration-300 ${on ? 'h-24 w-24 md:h-28 md:w-28' : 'h-16 w-16 opacity-80 group-hover:opacity-100'}`}
                  />
                  <span className="on-picture flex w-20 flex-col px-1 text-center md:w-44 md:px-2 md:text-right">
                    <span className={`line-clamp-2 text-xs font-semibold md:text-sm ${on ? 'text-leaf-deep' : 'text-ink'}`}>{f.name}</span>
                    <span className="hidden font-mono text-[0.7rem] text-sepia md:block">{f.area}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        <ol aria-hidden="true" className="flex gap-1.5 md:flex-col">
          {places.map((f, i) => (
            <li key={f.id} className={`h-2 w-2 rounded-full ${i === active ? 'bg-leaf-deep' : 'bg-sepia/30'}`} />
          ))}
        </ol>
      </div>
    </section>
  )
}

import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import type { Place } from '../lib/api'
import { categoryLabel } from '../lib/categories'
import { formatFee } from '../lib/format'
import { ICON } from './icons'
import { VerificationBadge } from './VerificationBadge'

/** A ruled index of places, like the back pages of a printed guide: number, name, area, fee and verification. */
export function PlaceIndex({ places }: { places: Place[] }) {
  return (
    <ol className="divide-y divide-dashed divide-sepia/25">
      {places.map((p, i) => (
        <li key={p.id}>
          <Link to={`/places/${p.id}`} className="group grid min-h-16 grid-cols-[2.25rem_1fr_auto] items-center gap-x-3 gap-y-1 py-3 hover:bg-leaf-soft/40 md:grid-cols-[2.5rem_1fr_auto_auto] md:px-2">
            <span className="font-mono text-xs text-sepia">{String(i + 1).padStart(3, '0')}</span>
            <span className="flex min-w-0 flex-col">
              <span className="font-display text-lg font-bold leading-tight text-ink group-hover:text-leaf-deep">{p.name}</span>
              <span className="truncate text-sm text-sepia">
                {[p.area, ...(p.category ?? []).map(categoryLabel)].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="col-start-2 flex flex-wrap items-center gap-2 md:col-start-3 md:justify-end">
              <span className="font-mono text-xs text-ink">{formatFee(p.entry_fee_inr) ?? 'Fee not known'}</span>
              <VerificationBadge status={p.verification} lastVerified={p.last_verified} />
            </span>
            <ChevronRight {...ICON} className="row-span-2 row-start-1 col-start-3 text-sepia md:col-start-4 md:row-span-1" />
          </Link>
        </li>
      ))}
    </ol>
  )
}

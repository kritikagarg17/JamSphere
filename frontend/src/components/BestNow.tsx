import { Link } from 'react-router'
import type { Place } from '../lib/api'
import { formatFee } from '../lib/format'
import { istNow, openNow } from '../lib/hours'
import { VerificationBadge } from './VerificationBadge'

const SHOWN = 10

export function BestNow({ places, now }: { places: Place[]; now: Date }) {
  const open = openNow(places, now)
  const { hhmm } = istNow(now)
  return (
    <section aria-labelledby="best-now-h" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="best-now-h" className="font-display text-2xl font-bold tracking-[-0.02em] text-leaf-deep md:text-3xl">
          Best right now
        </h2>
        <p className="on-picture font-mono text-xs text-sepia">
          Open at {hhmm} IST by the listed hours · {open.length} {open.length === 1 ? 'place' : 'places'}
        </p>
      </div>
      {open.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-sepia/30 px-5 py-4 text-ink">
          Nothing on our list is open at {hhmm} IST. Try again in the morning, or browse by category below.
        </p>
      ) : (
        <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
          {open.slice(0, SHOWN).map(({ place: p, until }) => (
            <li key={p.id} className="w-64 shrink-0 snap-start">
              <Link
                to={`/places/${p.id}`}
                className="paper-card flex h-full flex-col gap-2 rounded-3xl border border-sepia/10 p-4 shadow-soft hover:border-leaf/40"
              >
                <span className="self-start rounded-full bg-leaf-soft px-2.5 py-0.5 font-mono text-xs text-leaf-deep">Open till {until}</span>
                <span className="font-display text-lg font-bold leading-tight text-ink">{p.name}</span>
                {p.area && <span className="text-sm text-sepia">{p.area}</span>}
                <span className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                  {formatFee(p.entry_fee_inr) && <span className="font-mono text-xs text-ink">{formatFee(p.entry_fee_inr)}</span>}
                  <VerificationBadge status={p.verification} lastVerified={p.last_verified} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

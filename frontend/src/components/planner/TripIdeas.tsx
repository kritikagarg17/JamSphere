import { ArrowRight } from 'lucide-react'
import { TRIP_IDEAS } from '../../lib/planForm'
import { ICON } from '../icons'
import { SketchPlaceholder } from '../SketchPlaceholder'

/** Preset requests. Clicking one fills the form; nothing about places is claimed here. */
export function TripIdeas({ onPick, compact = false }: { onPick: (id: string) => void; compact?: boolean }) {
  return (
    <section aria-labelledby="trip-ideas" className="flex flex-col gap-3">
      <h2 id="trip-ideas" className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
        Trip ideas
      </h2>
      <ul className={compact ? 'flex flex-wrap gap-2' : 'grid gap-3 sm:grid-cols-3 lg:grid-cols-1'}>
        {TRIP_IDEAS.map((t) => (
          <li key={t.id} className={compact ? 'flex-auto' : ''}>
            <button
              type="button"
              onClick={() => onPick(t.id)}
              className="group flex h-full w-full items-center gap-3 rounded-2xl border border-sepia/15 bg-card p-3 text-left shadow-soft hover:border-leaf"
            >
              {!compact && (
                <span className="w-20 shrink-0 overflow-hidden rounded-xl bg-paper">
                  <SketchPlaceholder variant={t.sketch} className="w-full" />
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center justify-between gap-2 font-semibold text-leaf-deep">
                  {t.title}
                  <ArrowRight {...ICON} size={18} className="shrink-0 transition-transform group-hover:translate-x-0.5" />
                </span>
                {!compact && <span className="text-sm text-sepia">{t.line}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

import { ArrowRight, Check } from 'lucide-react'
import { TRIP_IDEAS } from '../../lib/planForm'
import { ICON } from '../icons'
import { SketchPlaceholder } from '../SketchPlaceholder'

/** Preset requests. Clicking one fills the form and builds the day; nothing about places is claimed here. */
export function TripIdeas({ onPick, active = null, compact = false }: { onPick: (id: string) => void; active?: string | null; compact?: boolean }) {
  return (
    <section aria-labelledby="trip-ideas" className="flex flex-col gap-3 print:hidden">
      <h2 id="trip-ideas" className="font-display text-2xl font-bold tracking-[-0.02em] text-ink">
        Trip ideas
      </h2>
      <ul className={compact ? 'flex flex-wrap gap-2' : 'grid gap-3 sm:grid-cols-3 lg:grid-cols-1'}>
        {TRIP_IDEAS.map((t) => {
          const on = active === t.id
          return (
            <li key={t.id} className={compact ? 'flex-auto' : ''}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(t.id)}
                className={`group flex h-full w-full items-center gap-3 rounded-2xl border p-3 text-left shadow-soft ${
                  on ? 'border-leaf bg-leaf text-white' : 'border-sepia/15 bg-card hover:border-leaf'
                }`}
              >
                {!compact && (
                  <span className="w-20 shrink-0 overflow-hidden rounded-xl bg-paper">
                    <SketchPlaceholder variant={t.sketch} className="w-full" />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`flex items-center justify-between gap-2 font-semibold ${on ? 'text-white' : 'text-leaf-deep'}`}>
                    {t.title}
                    {on ? (
                      <Check {...ICON} size={18} className="shrink-0" />
                    ) : (
                      <ArrowRight {...ICON} size={18} className="shrink-0 transition-transform group-hover:translate-x-0.5" />
                    )}
                  </span>
                  {!compact && <span className={`text-sm ${on ? 'text-white/85' : 'text-sepia'}`}>{t.line}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

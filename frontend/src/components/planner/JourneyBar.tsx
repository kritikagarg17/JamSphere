import { Check, MapPin, Route, ScrollText } from 'lucide-react'
import { ICON } from '../icons'

export type Step = 0 | 1 | 2

const STEPS = [
  { label: 'Choose places', Icon: MapPin },
  { label: 'Shape route', Icon: Route },
  { label: 'Review plan', Icon: ScrollText },
]

/** Your journey: 0 while choosing, 1 while the route is shaped, 2 when the plan is ready. */
export function JourneyBar({ step, className = '' }: { step: Step; className?: string }) {
  return (
    <nav aria-label="Your journey" className={`paper-card print:hidden rounded-[1.75rem] border border-sepia/10 px-4 py-3 shadow-soft md:px-8 ${className}`}>
      <div className="flex items-center justify-center">
      <p aria-hidden="true" className="hidden border-r border-sepia/20 pr-8 mr-8 font-display text-xl font-bold tracking-[-0.02em] text-ink lg:block">
        Your journey
      </p>
      <ol className="grid flex-1 grid-cols-3 gap-2 md:flex md:flex-none md:items-center md:justify-center md:gap-0">
        {STEPS.map(({ label, Icon }, i) => {
          const done = i < step
          const current = i === step
          return (
            <li key={label} className="flex flex-col items-center gap-1 text-center text-sm md:flex-row md:gap-3 md:text-base" aria-current={current ? 'step' : undefined}>
              {i > 0 && <span aria-hidden="true" className="hidden h-px w-12 border-t border-dashed border-sepia/40 md:mr-3 md:block lg:w-20" />}
              <span
                className={`grid size-11 place-items-center rounded-full ${
                  current ? 'bg-leaf text-white' : done ? 'bg-leaf-soft text-leaf-deep' : 'border border-sepia/25 text-sepia'
                }`}
              >
                {done ? <Check {...ICON} /> : <Icon {...ICON} />}
              </span>
              <span className={current ? 'font-semibold text-ink' : 'text-ink'}>
                <span className="sr-only">
                  Step {i + 1}, {done ? 'done' : current ? 'current' : 'to come'}:{' '}
                </span>
                {label}
              </span>
            </li>
          )
        })}
      </ol>
      </div>
    </nav>
  )
}

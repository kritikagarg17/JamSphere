import { MapPin, Route, ScrollText } from 'lucide-react'
import { Card } from '../components/Card'
import { ICON } from '../components/icons'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import { Page } from './Page'

const STEPS = [
  { label: 'Choose places', Icon: MapPin },
  { label: 'Shape route', Icon: Route },
  { label: 'Review plan', Icon: ScrollText },
]

export function Plan() {
  return (
    <Page lines={['Plan my day']} lead="Tell us your hours, your group and what you enjoy. You get timed stops, the auto or cab between them and a fare range for each leg.">
      <div className="flex flex-col gap-4">
        <Card className="grid items-center gap-6 md:grid-cols-[1fr_1.2fr]">
          <SketchPlaceholder variant="roundabout" className="w-full" />
          <p className="text-lg text-ink">The planner form is being drawn up. Opening hours, visit times and travel between areas are already checked behind it.</p>
        </Card>
        <Card compact as="ol" aria-label="Your journey" className="grid grid-cols-3 gap-2 md:px-8">
          {STEPS.map(({ label, Icon }, i) => (
            <li key={label} className="flex flex-col items-center gap-1 text-center text-sm text-ink md:flex-row md:justify-center md:gap-3 md:text-base">
              <span className="grid size-11 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
                <Icon {...ICON} />
              </span>
              <span>
                <span className="sr-only">Step {i + 1}: </span>
                {label}
              </span>
            </li>
          ))}
        </Card>
      </div>
    </Page>
  )
}

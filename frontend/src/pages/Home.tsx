import { Route } from 'lucide-react'
import { Button } from '../components/Button'
import { Card } from '../components/Card'
import { ICON } from '../components/icons'
import { FadeUp, RevealHeadline } from '../components/motion'
import { Postmark } from '../components/Postmark'
import { SketchPlaceholder } from '../components/SketchPlaceholder'
import { TypewriterFact, TypewriterFacts } from '../components/TypewriterFact'

export type HomePhoto = { src: string; alt: string; credit?: string }

/** Photo half. Without a real photo it shows the pen-sketch layout instead. */
function Visual({ photo }: { photo?: HomePhoto }) {
  if (photo) {
    return (
      <figure className="relative h-[45vh] overflow-hidden rounded-[1.75rem] shadow-soft md:h-auto" data-testid="home-photo">
        <img src={photo.src} alt={photo.alt} className="h-full w-full object-cover" />
        {photo.credit && (
          <figcaption className="absolute bottom-3 left-3 rounded-full bg-card/90 px-3 py-1 font-mono text-xs text-ink">
            {photo.credit}
          </figcaption>
        )}
      </figure>
    )
  }
  return (
    <figure
      className="relative flex h-[42vh] flex-col overflow-hidden rounded-[1.75rem] border border-leaf/15 bg-leaf-soft p-4 shadow-soft md:h-auto md:p-8"
      data-testid="home-sketch"
    >
      <SketchPlaceholder variant="dalma" className="w-full max-md:hidden" />
      <SketchPlaceholder variant="roundabout" className="min-h-0 w-full flex-1 md:-mt-4" />
      <figcaption className="font-mono text-xs text-ink max-md:pr-16 md:text-sm">No photo yet: the Dalma ridge and a Bistupur roundabout, drawn in pen.</figcaption>
    </figure>
  )
}

export function Home({ photo }: { photo?: HomePhoto }) {
  return (
    <div className="mx-auto max-w-7xl px-3 pt-3 md:px-6 md:pt-4">
      <div className="grid gap-3 md:h-[calc(100dvh-6.5rem)] md:max-h-[860px] md:min-h-[620px] md:grid-cols-2 md:gap-4">
        <Visual photo={photo} />
        <Card className="relative flex flex-col gap-5 !p-6 md:!p-10">
          {/* Stamped across the corner, like a franked postcard. */}
          <Postmark cancel size={72} className="absolute -top-14 right-1 md:-top-2 md:right-2 md:h-[112px] md:w-auto" />
          <div className="flex flex-col gap-4 md:mt-20">
            <RevealHeadline
              lines={['Build your day', 'in Jamshedpur.']}
              className="font-display text-[2.75rem] font-extrabold leading-[0.92] tracking-[-0.045em] text-leaf-deep sm:text-6xl xl:text-7xl"
            />
            <FadeUp step={2}>
              <p className="max-w-md text-lg text-ink">
                Say how long you have and who is with you. We line up the stops, the autos between them and roughly what each leg costs.
              </p>
            </FadeUp>
            <FadeUp step={3} className="flex flex-col items-start gap-2">
              <Button to="/plan" icon={<Route {...ICON} />}>
                Plan my day
              </Button>
              <p className="text-sm text-sepia">Go to Jubilee Park before 7am. The lawns are empty and the light is soft.</p>
            </FadeUp>
          </div>

          <FadeUp step={4} className="mt-auto flex flex-col gap-3">
            <SketchPlaceholder variant="steelworks" className="max-h-28 w-full" />
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-t border-sepia/20 pt-3 font-mono text-sm text-ink">
              <p>Jamshedpur, Jharkhand</p>
              <p lang="hi">इस्पात नगरी · steel city</p>
            </div>
            <TypewriterFacts className="!grid-cols-3 !gap-x-4">
              <TypewriterFact label="Arrive at" value="Tatanagar Jn" />
              <TypewriterFact label="Best months" value="Oct to Mar" />
              <TypewriterFact label="Get around" value="Shared autos" />
            </TypewriterFacts>
          </FadeUp>
        </Card>
      </div>
    </div>
  )
}

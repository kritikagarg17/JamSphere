import { ContentSections, Inlines } from '../components/ContentSections'
import { ABOUT, MISTAKE_LINE } from '../content/site'
import { Page } from './Page'

/** About: who built JamSphere, how the data is checked, the labels, credits and a short FAQ. */
export function About() {
  return (
    <Page lines={ABOUT.lines} lead={ABOUT.lead}>
      <div className="flex flex-col gap-10 pb-6">
        <ContentSections page={ABOUT} />
        <p className="max-w-3xl border-t border-dashed border-sepia/30 pt-6 font-mono text-sm text-sepia">
          <Inlines parts={MISTAKE_LINE} />
        </p>
      </div>
    </Page>
  )
}

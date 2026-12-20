import { ContentSections, Inlines } from '../components/ContentSections'
import { useLocation } from 'react-router'
import { reportUrl } from '../config/reportForm'
import { ABOUT, mistakeLine } from '../content/site'
import { Page } from './Page'

/** About: who built JamSphere, how the data is checked, the labels, credits and a short FAQ. */
export function About() {
  const { pathname } = useLocation()
  return (
    <Page lines={ABOUT.lines} lead={ABOUT.lead}>
      <div className="flex flex-col gap-10 pb-6">
        <ContentSections page={ABOUT} />
        <p className="max-w-3xl rounded-2xl border-t border-dashed border-sepia/30 bg-paper/95 -mx-3 px-3 py-4 font-mono text-sm text-sepia">
          {/* Only the page path is filled in, never anything the visitor typed. */}
          <Inlines parts={mistakeLine(reportUrl('General feedback', pathname))} />
        </p>
      </div>
    </Page>
  )
}

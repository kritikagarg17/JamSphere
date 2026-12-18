import { ContentSections } from '../components/ContentSections'
import { PRIVACY } from '../content/site'
import { Page } from './Page'

/** Privacy in plain words: what stays on the device, and what goes to the servers, the map service and the hosts. */
export function Privacy() {
  return (
    <Page lines={PRIVACY.lines} lead={PRIVACY.lead}>
      <div className="pb-6">
        <ContentSections page={PRIVACY} />
      </div>
    </Page>
  )
}

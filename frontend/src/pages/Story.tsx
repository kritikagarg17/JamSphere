import { EmptyState } from '../components/EmptyState'
import { Page } from './Page'

export function Story() {
  return (
    <Page lines={['A city planned', 'around a steel works']} lead="Wide roads, big parks and a lake under the hills, laid out from the start.">
      <EmptyState sketch="steelworks" title="The story gallery is on its way">
        <p className="text-ink">Old photographs and short notes on how Sakchi became Jamshedpur are being gathered and checked before they go up.</p>
      </EmptyState>
    </Page>
  )
}

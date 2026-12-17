import { House, Route } from 'lucide-react'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { Page } from './Page'

export function NotFound() {
  return (
    <Page lines={['This road ends', 'at a roundabout.']} lead="We could not find that page. It may have moved, or the link has a typo.">
      <EmptyState sketch="roundabout" title="Take another exit">
        <div className="flex flex-wrap gap-3">
          <Button to="/" icon={<House {...ICON} />}>
            Back to home
          </Button>
          <Button to="/plan" variant="secondary" icon={<Route {...ICON} />}>
            Plan my day
          </Button>
        </div>
      </EmptyState>
    </Page>
  )
}

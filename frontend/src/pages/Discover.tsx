import { Route } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { Page } from './Page'

export function Discover() {
  const [params] = useSearchParams()
  const q = params.get('q')
  return (
    <Page lines={['Discover', 'Jamshedpur']} lead="Lakes under the Dalma ridge, Tata-era parks, temples, and dhabas worth the auto ride.">
      <EmptyState sketch="dalma" title={q ? `Looking for “${q}”` : 'The places list is still being inked'}>
        <p className="text-ink">
          {q
            ? 'Search arrives with the next update. Until then, the planner can already build a day around what you like.'
            : 'Featured places, a Best right now row and the map arrive with the next update. The planner already works.'}
        </p>
        <Button to="/plan" icon={<Route {...ICON} />} className="self-start">
          Plan my day
        </Button>
      </EmptyState>
    </Page>
  )
}

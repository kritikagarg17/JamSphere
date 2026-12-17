import { Route } from 'lucide-react'
import { Button } from '../components/Button'
import { EmptyState } from '../components/EmptyState'
import { ICON } from '../components/icons'
import { Page } from './Page'

export function Saved() {
  return (
    <Page lines={['Saved trips']}>
      <EmptyState sketch="roundabout" title="Nothing saved yet">
        <p className="text-ink">Saving a plan to open offline comes later. For now, plan a day and keep the tab open.</p>
        <Button to="/plan" icon={<Route {...ICON} />} className="self-start">
          Plan my day
        </Button>
      </EmptyState>
    </Page>
  )
}

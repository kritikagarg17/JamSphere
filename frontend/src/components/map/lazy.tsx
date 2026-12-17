import { lazy, Suspense, type ComponentProps } from 'react'
import { Skeleton } from '../Skeleton'

/* Leaflet is the heaviest library in the app, so the maps load in their own chunk, only on pages that show one. */
const Plan = lazy(() => import('./PlanMap').then((m) => ({ default: m.PlanMap })))
const Places = lazy(() => import('./PlacesMap').then((m) => ({ default: m.PlacesMap })))
const Place = lazy(() => import('./PlaceMap').then((m) => ({ default: m.PlaceMap })))

const Loading = ({ className = '' }: { className?: string }) => <Skeleton className={`w-full rounded-[1.5rem] ${className}`} label="Loading map" />

export const PlanMap = (p: ComponentProps<typeof Plan>) => (
  <Suspense fallback={<Loading className={p.className} />}>
    <Plan {...p} />
  </Suspense>
)
export const PlacesMap = (p: ComponentProps<typeof Places>) => (
  <Suspense fallback={<Loading className={p.className} />}>
    <Places {...p} />
  </Suspense>
)
export const PlaceMap = (p: ComponentProps<typeof Place>) => (
  <Suspense fallback={<Loading className="h-44" />}>
    <Place {...p} />
  </Suspense>
)

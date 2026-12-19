import type { ComponentType } from 'react'
import { matchRoutes, type RouteObject } from 'react-router'
import { RouteFallback } from './components/RouteFallback'
import { Shell } from './components/Shell'
import { Home } from './pages/Home'

/**
 * Home and the shell are in the main bundle; every other page is its own hashed chunk, loaded with route `lazy`.
 * On a link the router keeps the current page on screen until the next page's chunk is in, so nothing blanks;
 * the first load of a deep link waits in main.tsx (preloadRoutes) with the prerendered page still showing.
 */
const page = <M,>(load: () => Promise<M>, name: keyof M) => async () => ({ Component: (await load())[name] as ComponentType })

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: Shell,
    HydrateFallback: RouteFallback,
    children: [
      { index: true, Component: Home },
      { path: 'discover', lazy: page(() => import('./pages/Discover'), 'Discover') },
      { path: 'places/:id', lazy: page(() => import('./pages/PlaceDetail'), 'PlaceDetail') },
      { path: 'plan', lazy: page(() => import('./pages/Plan'), 'Plan') },
      { path: 'ask', lazy: page(() => import('./pages/Ask'), 'Ask') },
      { path: 'story', lazy: page(() => import('./pages/Story'), 'Story') },
      { path: 'story/:chapterId', lazy: page(() => import('./pages/StoryChapter'), 'StoryChapter') },
      { path: 'saved', lazy: page(() => import('./pages/Saved'), 'Saved') },
      { path: 'saved/:id', lazy: page(() => import('./pages/Saved'), 'SavedPlanPage') },
      { path: 'share', lazy: page(() => import('./pages/SharedPlan'), 'SharedPlanPage') },
      { path: 'about', lazy: page(() => import('./pages/About'), 'About') },
      { path: 'privacy', lazy: page(() => import('./pages/Privacy'), 'Privacy') },
      { path: '*', lazy: page(() => import('./pages/NotFound'), 'NotFound') },
    ],
  },
]

/** Loads the lazy pages a location matches and puts them on their routes, so the first render needs no fallback. */
export async function preloadRoutes(location: string | Partial<Location>, list: RouteObject[] = routes) {
  const lazy = (matchRoutes(list, location) ?? []).map((m) => m.route).filter((r) => typeof r.lazy === 'function')
  await Promise.all(
    lazy.map(async (route) => {
      const loaded = await (route.lazy as () => Promise<Partial<RouteObject>>)()
      Object.assign(route, loaded, { lazy: undefined })
    }),
  )
}

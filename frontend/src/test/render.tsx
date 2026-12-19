import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import type { ReactNode } from 'react'
import { routes } from '../routes'

// Tests render pages straight away: load every lazy page once here (routes.test.tsx covers the lazy path itself).
await Promise.all(
  (routes[0].children ?? []).map(async (route) => {
    if (typeof route.lazy !== 'function') return
    Object.assign(route, await route.lazy(), { lazy: undefined })
  }),
)

/** Render the full app at a path. */
export function renderApp(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return { router, ...render(<RouterProvider router={router} />) }
}

/** Render one element inside a router, at a path pattern. */
export function renderWithRouter(ui: ReactNode, { path = '/', at = '/' }: { path?: string; at?: string } = {}) {
  const r: RouteObject[] = [{ path, element: ui }, { path: '*', element: <p>elsewhere</p> }]
  const router = createMemoryRouter(r, { initialEntries: [at] })
  return { router, ...render(<RouterProvider router={router} />) }
}

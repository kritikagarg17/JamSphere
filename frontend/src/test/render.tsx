import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router'
import type { ReactNode } from 'react'
import { routes } from '../routes'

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

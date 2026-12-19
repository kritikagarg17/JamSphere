import { act, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { preloadRoutes, routes } from './routes'
import { fakeServer } from './test/fixtures'

// This file does not use test/render.tsx, so the pages here are still lazy.
const children = routes[0].children ?? []

describe('route code splitting', () => {
  it('Home is in the main bundle; every other page is a lazy chunk', () => {
    expect(children.find((r) => r.index)?.Component).toBeDefined()
    for (const r of children.filter((c) => !c.index)) expect(typeof r.lazy, r.path).toBe('function')
  })

  it('a link keeps the current page on screen until the next page is loaded: no fallback, no blank', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer([]))
    const router = createMemoryRouter(routes, { initialEntries: ['/'] })
    render(<RouterProvider router={router} />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Build your dayin Jamshedpur.')
    let seenBlank = false
    const off = router.subscribe(() => {
      if (!screen.queryByRole('heading', { level: 1 }) || screen.queryByTestId('route-fallback')) seenBlank = true
    })
    await act(() => router.navigate('/about'))
    off()
    expect(router.state.location.pathname).toBe('/about')
    expect(screen.queryByTestId('route-fallback')).toBeNull()
    expect(seenBlank).toBe(false)
  })

  it('preloadRoutes loads a deep link first, so the first render is the page itself', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(fakeServer([]))
    await preloadRoutes({ pathname: '/privacy' })
    expect(children.find((r) => r.path === 'privacy')?.lazy).toBeUndefined()
    const router = createMemoryRouter(routes, { initialEntries: ['/privacy'] })
    render(<RouterProvider router={router} />)
    expect(screen.queryByTestId('route-fallback')).toBeNull()
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
  })
})

import { createBrowserRouter, RouterProvider } from 'react-router'
import { routes } from './routes'

export function App({ router = createBrowserRouter(routes) }: { router?: ReturnType<typeof createBrowserRouter> }) {
  return <RouterProvider router={router} />
}

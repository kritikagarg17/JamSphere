import '@fontsource/bricolage-grotesque/latin-700.css'
import '@fontsource/bricolage-grotesque/latin-800.css'
import '@fontsource/instrument-sans/latin-400.css'
import '@fontsource/instrument-sans/latin-500.css'
import '@fontsource/instrument-sans/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './index.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter } from 'react-router'
import { App } from './App'
import { preloadRoutes, routes } from './routes'
import { wakeServer } from './lib/api'
import { migrateStorage } from './lib/planSession'
import { registerServiceWorker } from './lib/sw'

// Free hosting sleeps when idle: start waking core-api (and, through it, ai-service) right away.
wakeServer()
// v1 kept the draft per tab and auto-saved plans under an old key: move both once.
migrateStorage()
// Offline support (docs/offline.md): production builds only, never the dev server or unit tests.
if (import.meta.env.PROD) registerServiceWorker()

// A deep link's page chunk loads first, with the prerendered page still on screen, so React never paints a fallback.
// Home is in the main bundle and starts at once.
preloadRoutes(window.location).finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App router={createBrowserRouter(routes)} />
    </StrictMode>,
  )
})

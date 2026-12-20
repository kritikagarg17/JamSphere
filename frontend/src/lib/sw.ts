/**
 * Registers /sw.js (production builds only, from main.tsx) and tells the page when a new version is waiting.
 * A new version never takes over by itself: it waits until the visitor presses Reload in the update notice,
 * which posts SKIP_WAITING and reloads this tab once the new worker is in control. See docs/offline.md.
 */
let waiting: ServiceWorker | null = null
let requested = false
const listeners = new Set<() => void>()
const setWaiting = (w: ServiceWorker | null) => {
  waiting = w
  listeners.forEach((l) => l())
}

export const update = {
  get: () => waiting !== null,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  /** For tests. */
  reset() {
    requested = false
    setWaiting(null)
  },
}

/** Asks the waiting worker to take over; this tab reloads when it does. */
export function applyUpdate() {
  if (!waiting) return
  requested = true
  waiting.postMessage('SKIP_WAITING')
}

export function registerServiceWorker(opts: { container?: ServiceWorkerContainer; win?: Window; doc?: Document } = {}) {
  const container = opts.container ?? (typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined)
  const win = opts.win ?? window
  const doc = opts.doc ?? document
  if (!container) return
  // Only the tab whose visitor pressed Reload reloads. Other tabs keep their page.
  container.addEventListener('controllerchange', () => {
    if (!requested) return
    requested = false
    win.location.reload()
  })
  const start = () => {
    container
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        // A worker waiting while an older one controls the page is a new version (the first install is not).
        const watch = (w: ServiceWorker) => {
          const check = () => {
            if (w.state === 'installed' && container.controller) setWaiting(w)
          }
          check()
          w.addEventListener('statechange', check)
        }
        if (reg.waiting) watch(reg.waiting)
        if (reg.installing) watch(reg.installing)
        reg.addEventListener('updatefound', () => {
          if (reg.installing) watch(reg.installing)
        })
      })
      .catch(() => {
        // No service worker (private mode, blocked): the site works as before, online only.
      })
  }
  // Registering after load keeps the precache downloads from competing with the first page.
  if (doc.readyState === 'complete') start()
  else win.addEventListener('load', start, { once: true })
}

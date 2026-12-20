/*
 * JamSphere service worker kill switch. See docs/offline.md, "Switching it off".
 * Ship this file as frontend/public/sw.js and remove "&& node scripts/build-sw.ts" from the build script, so the
 * build keeps this file instead of writing the real worker. Browsers fetch /sw.js on the next visit (it is
 * served no-cache), install this one, and it then deletes every cache, unregisters itself and reloads open
 * pages, which then load straight from the network as if JamSphere had never had a service worker.
 */
self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) await caches.delete(name)
      await self.registration.unregister()
      const pages = await self.clients.matchAll({ type: 'window' })
      for (const page of pages) page.navigate(page.url).catch(() => {})
    })(),
  )
})

// No fetch handler: every request goes to the network while this worker is still installed.

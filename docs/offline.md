# Offline and install (S5-4)

JamSphere can be installed from the browser and keeps working on a weak or missing connection: pages already
opened, places already seen, saved plans and the latest plan open offline. Pages that need the server say so
plainly. Written by hand, no library.

## Pieces
| file | what it does |
|---|---|
| `frontend/public/manifest.webmanifest` | name, colours, start URL and icons (`icon-192.png`, `icon-512.png`); `index.html` links `favicon.svg` and `apple-touch-icon.png` |
| `frontend/scripts/sw/sw.js` | the service worker, as a template with one placeholder (`__SW_CONFIG__`) |
| `frontend/scripts/sw/config.ts` | what is precached, the version hash and the API origin (pure, unit-tested) |
| `frontend/scripts/build-sw.ts` | last build step: writes `dist/sw.js` from the template |
| `frontend/scripts/prerender.ts` | also writes `dist/app-shell.html`: the built page with nothing prerendered, `noindex` |
| `frontend/src/lib/sw.ts` | registers `/sw.js` after the page loads, production builds only; the update notice store |
| `frontend/src/lib/online.ts` | online/offline store and every offline message |
| `frontend/src/components/StatusStrips.tsx` | the offline banner and the "New version ready" notice |

The worker is registered only when `import.meta.env.PROD` is true, so never by the dev server or unit tests.
Playwright blocks service workers in every project except `offline` (`e2e/offline.e2e.ts`).

## Caching rules
| request | strategy |
|---|---|
| Prerendered Home, Discover, Plan, Ask, Story, About, Privacy, My plans, Share; the app shell; every hashed file in `/assets` (not the `.woff` fallbacks); favicon, header emblem (`logo-emblem.svg`), apple-touch-icon, manifest, icons | precached on install, served from the cache |
| A page that is not precached (a place, a story chapter, `/saved/<id>`) | network; after 3 s or offline, the app shell, which renders the page from the address |
| `GET /api/places`, `/api/places/<id>`, `/api/interests`, `/api/site-photos`, `/api/story` (the Story chapters), `/api/story/<id>` (one chapter) | network first; after 3 s, on a network error or a 5xx, the last copy if it is at most 7 days old; with no copy, the page waits for the network |
| Same-origin images (`/media/...`) already shown | stale-while-revalidate, at most 60 kept |
| The page background picture (`/textures/...`) | not touched: never precached or kept, so offline the paper colour shows |
| Everything else | not touched |

- Cache names carry the build version (a hash of every precached file and the template), for example
  `jamsphere-shell-<version>`, `jamsphere-api-<version>`, `jamsphere-images-<version>`. On activate, every
  other `jamsphere-*` cache is deleted.
- Only GET is cached. Only a 200 the browser can read is stored: never opaque, redirected, partial or failed.
- Never cached: POST, `/api/ask`, `/api/itinerary`, `/api/parse-query`, a Discover search (`/api/places?q=`),
  `/api/zones`, `/api/travel`, `/health`. Nothing that carries a visitor's question, description or
  search is stored.
- Cross-origin requests (map tiles, Google Forms, source links, photos hosted elsewhere) are never intercepted.
  The one exception is the API: `build-sw.ts` reads `VITE_API_BASE` at build time and allows its exact origin,
  for GET to the six paths above only. With an empty or relative `VITE_API_BASE`, the API is same-origin.

## Updates
A new deploy changes `sw.js`; browsers fetch it on the next page load (`sw.js` and the manifest are served
`Cache-Control: no-cache`, see `frontend/public/_headers`, and registered with `updateViaCache: 'none'`). The new
worker installs and waits. The page shows "New version ready." with a Reload button; nothing changes until the
visitor presses it. Then the new worker takes over, deletes the old caches and that tab reloads.

## Offline behaviour
- Slim banner: "You are offline. Saved places and your last plan still work." The server's waking and
  "not answering" banners stay hidden while offline, and the API client does not retry.
- Ask: "Ask needs a connection." Describe your day: "Describe your day needs a connection." Build my day and trip
  ideas: "Building a day needs a connection. Your saved plans still open in My plans." Report links: "Reporting
  needs a connection". The buttons are off while offline and nothing is sent.
- Saved plans and the latest plan use the existing storage (`lib/savedPlans.ts`, `lib/planSession.ts`), and Ask
  and Describe your day keep their last answer in the tab's history entry (`lib/historyEntry.ts`). The worker's
  caches are the only new storage; Privacy and the About FAQ say so (`OFFLINE_NOTE` in `content/site.ts`).
- A Story chapter opens offline from the 3D, gallery and list views once Story was seen online: if
  `/api/story/<id>` fails (never fetched, or offline with no copy), the chapter page uses that chapter from the cached
  `/api/story` answer (`pages/StoryChapter.tsx`). A photo that was never loaded shows the pen sketch and a plain note
  instead, with no credit (`components/PhotoGallery.tsx`; credits only for photos shown, never a broken image). With
  neither copy: "This chapter needs a connection" and a link back to Story. "No such chapter" from the server is
  never looked up in the list.
- A share link keeps the day it was made for, even once that day has passed: core-api refuses past days only for
  new plans, never for a shared plan (`place_ids`), so an old link still opens instead of failing.
- Detection is the browser's own `navigator.onLine`. A connection that is up but very slow is covered by the
  3-second fallbacks above, not by the banner.

## Measured (local, `e2e/offline.e2e.ts`)
After a normal visit (Home, Discover, one place, a plan built and saved, Ask), Cache Storage holds about 2.5 MB:
shell 60 entries 1.68 MB, API 4 entries 0.17 MB, images 4 entries 0.73 MB. The largest precached file is the
Story 3D chunk (about 0.5 MB). On a repeat visit to Home the worker cuts network transfer to about 10 KB; paint
times on localhost stay within noise. Lighthouse is not part of the local toolchain, so there is no score.

## Switching it off
If the worker ever misbehaves, ship the kill switch:

1. Copy `docs/sw-kill.js` to `frontend/public/sw.js`. The build then keeps that file as `dist/sw.js`
   (`build-sw.ts` sees `public/sw.js` and does not write the real worker).
2. Deploy. Because `sw.js` is served no-cache, each visitor's browser picks it up on the next page load. It
   installs at once, deletes every cache of this site, unregisters itself and reloads open pages, which then load
   from the network as if there had never been a service worker.
3. Leave it deployed for a few weeks so returning visitors get it. To turn offline support back on, delete
   `frontend/public/sw.js` (a unit test fails while it is there, as a reminder) and deploy.

To remove offline support for good, also delete the registration in `frontend/src/main.tsx`; keep the kill switch
deployed so old workers still remove themselves.

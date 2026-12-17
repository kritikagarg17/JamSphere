# Map

The maps use react-leaflet. By default they draw OpenStreetMap's standard tiles (`https://tile.openstreetmap.org`) with no API key, and the credit "© OpenStreetMap contributors" stays visible in the corner of every map. A keyed provider can be set through build-time env variables (below), with no code change.

Every tile request carries `referrerPolicy: strict-origin-when-cross-origin`, as OSM's tile policy asks, so tiles are never refused for a missing Referer. Leaflet 1.9.4 sends no policy unless it is set, so `BaseMap` sets it for every provider. Keyed providers also use the origin it sends to check a key's domain restriction.

## Tile usage policy: read before a public launch

The public OSM tile server is run by volunteers on donated servers. Its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) allows light use such as development and this portfolio demo, but it forbids heavy traffic, bulk downloading and offline prefetching, and it can block an app without notice. **Before JamSphere goes public, switch to a keyed tile provider** (or self-host tiles), with the env variables below.

## Tile provider settings

`frontend/src/lib/mapTiles.ts` reads these at build time. All of them are listed, empty, in `frontend/.env.example`. `vite.config.ts` reads `VITE_` values from `frontend/.env*` and from the repo-root `.env*`; frontend files win, and the host's build environment wins over both. Tests ignore these files.

| Variable | Meaning |
|---|---|
| `VITE_MAP_TILE_URL` | https tile URL with `{z}`, `{x}` and `{y}`. Empty: OSM. Not https, or missing a placeholder: OSM, with one console warning. |
| `VITE_MAP_TILE_SIZE` | `256` (default) or `512`. With `512`, Leaflet uses `tileSize: 512` and `zoomOffset: -1`, so tiles are sharp and at the right zoom. It must match the URL. |
| `VITE_MAP_ATTRIBUTION` | The provider's own credit, as text or https links only (anything else is stripped). The OSM credit is always added after it. |
| `VITE_MAP_LOGO_URL`, `VITE_MAP_LOGO_LINK` | A logo some providers require, shown at the start of the attribution bar (so the plan legend or a wrapped credit never covers it) and linking to the provider. Empty: no logo. |

**MapTiler** (checked against docs.maptiler.com, Dec 2026). The raster endpoint serves 512 px tiles by default: `https://api.maptiler.com/maps/streets-v4/{z}/{x}/{y}.png?key=…` with `VITE_MAP_TILE_SIZE=512`. Its 256 px variant adds `256/` before the zoom. `streets-v4` is the style name. The required credit is "© MapTiler © OpenStreetMap contributors", and free accounts must also show the MapTiler logo linking to maptiler.com. Copy the logo link from MapTiler's current attribution guide rather than from here.

**Keys stay out of the repo.** Put them in `frontend/.env.local` (git-ignored) for local work, and in the hosting service's settings for deploys. A test fails if `.env.example` holds a value or any tracked file holds a `key=` value. A browser tile key is visible to anyone who opens the site, so restrict it to your domains: in MapTiler, under the key's **Allowed HTTP origins**, list your domains without protocol or port, with `*.yourdomain` for subdomains. Use a separate development key for `localhost`, never the production key.

## Deploying with a keyed provider

`VITE_` variables are baked in when the frontend is built, so set them where the build runs, and rebuild after any change.

1. Create the key and restrict it to the production domain (above).
2. Set `VITE_MAP_TILE_URL`, `VITE_MAP_TILE_SIZE`, `VITE_MAP_ATTRIBUTION`, and, on a free MapTiler plan, `VITE_MAP_LOGO_URL` and `VITE_MAP_LOGO_LINK` in the host's environment settings:
   - **Vercel:** Project > Settings > Environment Variables, for Production (and Preview with its own key if you use previews).
   - **Netlify:** Site configuration > Environment variables.
   - **Render (static site):** the service's Environment tab.
   - **Docker or another CI build:** pass them as build arguments or environment for `npm run build`. Setting them only at run time does nothing.
3. Redeploy so the build picks them up.
4. Open a map on the live site. The tiles should load, and the corner should show the provider's credit next to "© OpenStreetMap contributors" (with the logo before it, if set).

## If tiles stop loading

The map shows "The map background did not load" when no tile loads. The pins and the rest of the page still work. Check in the browser's Network tab, on a tile request:

- **401 or 403 from the provider:** the key is wrong or revoked, or the site's domain is not in the key's allowed origins. Check the domain spelling, and whether you are on a preview URL or `www.` domain you didn't list.
- **429, or the provider reports the quota used:** the plan's quota is spent. Wait for the next period, upgrade, or switch back to OSM for a while.
- **404, or tiles in the wrong place or blurry:** the URL template or `VITE_MAP_TILE_SIZE` doesn't match the provider (for MapTiler, 512 px is the URL without `256/`).
- **OSM tiles show "Access blocked" or a 403:** the app went over OSM's usage policy, or the requests lost their Referer (the policy is set in `BaseMap`; check that a proxy or CDN isn't stripping it). Move to a keyed provider.
- **Nothing changed after editing variables:** the site wasn't rebuilt.

To fall back at once, remove `VITE_MAP_TILE_URL` and redeploy. The maps return to OSM tiles with the OSM credit. If you suspect the key leaked, create a new key, redeploy with it, then revoke the old one in the provider's dashboard.

## What the maps show

- **Plan My Day:** numbered spark pins in visit order, and a dotted volt line between them labelled "approximate route". The line is straight, not a road route, because there is no routing API. Start and end markers are neutral flags at the zone's centre, which core-api derives as the average position of that zone's places (`GET /api/zones`, field `centre`, null when a zone has no places). The legend reads "Start and end area · approx. centre of {zone}", and the marker is never shown as an address or as the visitor's position. Selecting a stop in the timeline highlights its pin, and selecting a pin highlights its stop. Pins are keyboard focusable and respond to Enter and Space. The line draws on once per plan unless reduced motion is on.
- **Discover:** the List/Map toggle (`?view=map`) shows every matching place as a small pin coloured by its first category. The popup shows name, area, verification badge and a link to the place page.
- **Place detail:** a small still map with one pin and an "Open in OpenStreetMap" link.

## Location privacy

Nothing on a map may suggest JamSphere knows where the visitor is, unless they chose to share it.

- "Use my location" on Plan My Day asks the browser once per click (`getCurrentPosition`, never `watchPosition`). It never runs automatically.
- The position stays in memory on the Plan page (`src/lib/useMyLocation.ts`). It is never sent to core-api or any other server, never stored (no localStorage, no saved plans) and never logged. A test checks that no request or stored value carries its digits.
- It is matched to the nearest zone by distance to `zone.centre` (`nearestZone` in `src/lib/mapData.ts`). Only that zone's name goes into the form and the request. If every centre is more than 25 km away, the page says the visitor seems to be outside Jamshedpur and changes nothing.
- While a position is held, the plan map shows a small "You are here" dot. "Remove my location" clears the position and the dot but keeps the chosen start zone, and leaving the page also forgets the position.
- A refused permission, an unavailable position, a timeout or a missing API each get a plain message, and the form keeps working. Browsers allow location only on secure pages (HTTPS or localhost), and the form says so.

## Interaction

The Plan and Discover maps behave like a normal web map: drag to pan, double-click to zoom, the zoom buttons, and keyboard (arrows, +/-). The mouse wheel zooms only after the map is clicked or focused, and stops when focus leaves it, so the page still scrolls past the map. A hint, "Click the map, then scroll to zoom", shows until the first use and is remembered in localStorage (`jamsphere.mapWheelHintSeen`). On touch screens (`pointer: coarse`) one finger scrolls the page and two fingers pan and pinch: one-finger dragging is off, Leaflet's touch zoom moves the map with the fingers, and a one-finger swipe briefly shows "Use two fingers to move the map". The Reset view button refits the starting bounds. The place page map stays still.

Places without coordinates are never placed by guesswork. They are left off the map and named or counted under it.

The tiles are muted and tinted toward volt with a CSS filter on `.leaflet-tile-pane` (`src/index.css`). If no tile loads, a plain message says so and the list or timeline keeps working. Leaflet is lazy-loaded into its own chunk.

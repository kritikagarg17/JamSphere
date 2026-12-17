# Map

The maps use react-leaflet with OpenStreetMap's standard tiles (`https://tile.openstreetmap.org`), no API key. The attribution "© OpenStreetMap contributors" stays visible in the corner of every map.

## Tile usage policy: read before a public launch

The public OSM tile server is run by volunteers on donated servers. Its [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) allows light use such as development and this portfolio demo, but it forbids heavy traffic, bulk downloading and offline prefetching, and it can block an app without notice. **Before JamSphere goes public, switch to a keyed tile provider** (or self-host tiles). That means an API key in `.env`, an entry in `.env.example`, and a change to `OSM_TILES` and `OSM_ATTRIBUTION` in `frontend/src/components/map/BaseMap.tsx`. Per CLAUDE.md and the design brief, ask before adding a keyed provider.

## What the maps show

- **Plan My Day:** numbered spark pins in visit order, and a dotted volt line between them labelled "approximate route". The line is straight, not a road route, because there is no routing API. Start and end markers sit at the zone's centre, which core-api derives as the average position of that zone's places (`GET /api/zones`, field `centre`, null when a zone has no places). Their label reads "approx. centre of {zone}" and they are never shown as an address. Selecting a stop in the timeline highlights its pin, and selecting a pin highlights its stop. Pins are keyboard focusable and respond to Enter and Space. The line draws on once per plan unless reduced motion is on.
- **Discover:** the List/Map toggle (`?view=map`) shows every matching place as a small pin coloured by its first category. The popup shows name, area, verification badge and a link to the place page.
- **Place detail:** a small still map with one pin and an "Open in OpenStreetMap" link.

## Interaction

The Plan and Discover maps behave like a normal web map: drag to pan, double-click to zoom, the zoom buttons, and keyboard (arrows, +/-). The mouse wheel zooms only after the map is clicked or focused, and stops when focus leaves it, so the page still scrolls past the map. A hint, "Click the map, then scroll to zoom", shows until the first use and is remembered in localStorage (`jamsphere.mapWheelHintSeen`). On touch screens (`pointer: coarse`) one finger scrolls the page and two fingers pan and pinch: one-finger dragging is off, Leaflet's touch zoom moves the map with the fingers, and a one-finger swipe briefly shows "Use two fingers to move the map". The Reset view button refits the starting bounds. The place page map stays still.

Places without coordinates are never placed by guesswork. They are left off the map and named or counted under it.

The tiles are muted and tinted toward volt with a CSS filter on `.leaflet-tile-pane` (`src/index.css`). If no tile loads, a plain message says so and the list or timeline keeps working. Leaflet is lazy-loaded into its own chunk.

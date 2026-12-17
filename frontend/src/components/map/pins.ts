import L, { type Marker } from 'leaflet'
import { escapeHtml, type ZonePin } from '../../lib/mapData'

/** Lucide "house" at stroke 2, inlined because divIcons take HTML strings. */
const HOUSE =
  '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>'

/** Numbered spark pin with the place name beside it. */
export function stopIcon(order: number, name: string, active: boolean) {
  return L.divIcon({
    className: `js-stop${active ? ' is-active' : ''}`,
    html: `<span class="js-stop__num" aria-hidden="true">${order}</span><span class="js-stop__label" aria-hidden="true">${escapeHtml(name)}</span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  })
}

const ZONE_WORD: Record<ZonePin['kind'], string> = { start: 'Start', end: 'End', 'start-end': 'Start and end' }

export const ZONE_WORDS = ZONE_WORD

export function zoneTitle(z: ZonePin) {
  return `${ZONE_WORD[z.kind]}: ${z.label}`
}

/** Start or end of the day, at a zone's approximate centre. Named in the map legend, not on the pin. */
export const zoneIcon = () =>
  L.divIcon({
    className: 'js-zone',
    html: `<span class="js-zone__dot">${HOUSE}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })

/** Category colours for Discover pins. Every fill carries an ink ring so it reads on any tile. */
export const CATEGORY_FILL: Record<string, string> = {
  food: 'var(--color-spark)',
  heritage: 'var(--color-signal)',
  nature: 'var(--color-leaf)',
  family: 'var(--color-volt)',
  adventure: 'var(--color-steel)',
}
export const OTHER_FILL = 'var(--color-card)'

const placeIcons = new Map<string, L.DivIcon>()
/** Small dot pins, shared per category so 131 markers stay cheap. */
export function placeIcon(category: string | null) {
  const key = category ?? ''
  let icon = placeIcons.get(key)
  if (!icon) {
    icon = L.divIcon({
      className: 'js-dot',
      html: `<span class="js-dot__fill" style="background:${CATEGORY_FILL[key] ?? OTHER_FILL}"></span>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -10],
    })
    placeIcons.set(key, icon)
  }
  return icon
}

/** Screen-reader name for a marker element. Leaflet already makes keyboard markers role=button, tabindex=0. */
export function nameMarker(marker: Marker | null | undefined, label: string, pressed?: boolean) {
  const el = marker?.getElement()
  if (!el) return
  el.setAttribute('aria-label', label)
  if (pressed !== undefined) el.setAttribute('aria-pressed', String(pressed))
}

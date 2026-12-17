import L, { type Marker } from 'leaflet'
import { escapeHtml, type ZonePin } from '../../lib/mapData'

/**
 * Lucide "flag" at stroke 2, inlined because divIcons take HTML strings. A flag marks an area, not a person:
 * nothing on the map may suggest we know where the visitor is unless they chose to share it.
 */
const FLAG =
  '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/></svg>'

/** Numbered spark pin with the place name beside it. */
export function stopIcon(order: number, name: string, active: boolean) {
  return L.divIcon({
    className: `js-stop${active ? ' is-active' : ''}`,
    html: `<span class="js-stop__num" aria-hidden="true">${order}</span><span class="js-stop__label" aria-hidden="true">${escapeHtml(name)}</span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  })
}

const ZONE_WORD: Record<ZonePin['kind'], string> = { start: 'Start area', end: 'End area', 'start-end': 'Start and end area' }

export const ZONE_WORDS = ZONE_WORD

export function zoneTitle(z: ZonePin) {
  return `${ZONE_WORD[z.kind]}: ${z.label}`
}

/** Start or end of the day, at a zone's approximate centre. Named in the map legend, not on the pin. */
export const zoneIcon = () =>
  L.divIcon({
    className: 'js-zone',
    html: `<span class="js-zone__dot">${FLAG}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })

/** The visitor's own position, only ever shown after they chose to share it. */
export const hereIcon = () =>
  L.divIcon({
    className: 'js-here',
    html: '<span class="js-here__dot"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  })

/** Category colours for Discover pins (the legend; the pins use matching .js-dot__fill--* rules in index.css). */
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
      // A class per known category (index.css), never an inline style: the CSP blocks style attributes.
      html: `<span class="js-dot__fill js-dot__fill--${key in CATEGORY_FILL ? key : 'other'}"></span>`,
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

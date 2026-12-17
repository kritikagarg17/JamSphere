/**
 * Which map tiles to draw, from build-time env (frontend/.env.example, docs/map.md).
 * Unset or invalid: OpenStreetMap's public tiles with the OSM credit, as before.
 * A keyed provider's attribution is shown first, and the OSM credit is always kept next to it.
 */

/**
 * OpenStreetMap's public tile server. Fine for development and a portfolio demo; its usage policy rules out
 * heavy traffic, so a keyed provider is needed before a public launch (docs/map.md).
 */
export const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
/** OSM's tile policy asks for this, and keyed providers use the origin it sends to check domain restrictions. */
export const TILE_REFERRER_POLICY = 'strict-origin-when-cross-origin'

export interface TileEnv {
  VITE_MAP_TILE_URL?: string
  VITE_MAP_ATTRIBUTION?: string
  VITE_MAP_TILE_SIZE?: string
  VITE_MAP_LOGO_URL?: string
  VITE_MAP_LOGO_LINK?: string
}

export interface TileConfig {
  url: string
  attribution: string
  /** 512 px tiles need zoomOffset -1 in Leaflet so the zoom and detail stay right. */
  tileSize: 256 | 512
  zoomOffset: 0 | -1
  keyed: boolean
  logo: { src: string; href: string | null } | null
}

const OSM: TileConfig = { url: OSM_TILES, attribution: OSM_ATTRIBUTION, tileSize: 256, zoomOffset: 0, keyed: false, logo: null }

const escape = (s: string) => s.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)

function httpsUrl(raw: string | undefined): string | null {
  const s = raw?.trim()
  if (!s) return null
  try {
    return new URL(s).protocol === 'https:' ? s : null
  } catch {
    return null
  }
}

/**
 * Leaflet renders attribution as HTML, so only plain text and https links survive.
 * "&copy; <a href=\"https://www.maptiler.com/copyright/\">MapTiler</a>" stays as it is.
 */
export function cleanAttribution(raw: string): string {
  const doc = new DOMParser().parseFromString(`<body>${raw}</body>`, 'text/html')
  const out: string[] = []
  for (const node of Array.from(doc.body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) out.push(escape(node.textContent ?? ''))
    else if (node instanceof HTMLAnchorElement && httpsUrl(node.getAttribute('href') ?? undefined))
      out.push(`<a href="${escape(node.getAttribute('href')!)}">${escape(node.textContent ?? '')}</a>`)
    else out.push(escape(node.textContent ?? ''))
  }
  return out.join('').trim()
}

/**
 * The provider's logo goes at the start of the attribution bar, so it is never covered: on phones the bar
 * spans the whole bottom edge, and the plan legend sits bottom left.
 * Sized by the .js-tile-logo rule in index.css, not an inline style, so the CSP needs no 'unsafe-inline'.
 */
function logoHtml(src: string, href: string | null): string {
  const img = `<img class="js-tile-logo" src="${escape(src)}" alt="Map tiles provider logo" referrerpolicy="${TILE_REFERRER_POLICY}">`
  return href ? `<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${img}</a>` : img
}

let warned = false

export function tileConfig(env: TileEnv): TileConfig {
  const raw = env.VITE_MAP_TILE_URL?.trim()
  if (!raw) return OSM
  const url = httpsUrl(raw)
  if (!url || !['{z}', '{x}', '{y}'].every((part) => url.includes(part))) {
    if (!warned) {
      warned = true
      console.warn('VITE_MAP_TILE_URL needs an https URL with {z}, {x} and {y}; using OpenStreetMap tiles instead.')
    }
    return OSM
  }
  const credit = cleanAttribution(env.VITE_MAP_ATTRIBUTION ?? '')
  const size = env.VITE_MAP_TILE_SIZE?.trim() === '512' ? 512 : 256
  const logoSrc = httpsUrl(env.VITE_MAP_LOGO_URL)
  const logoHref = httpsUrl(env.VITE_MAP_LOGO_LINK)
  return {
    url,
    attribution: [logoSrc ? logoHtml(logoSrc, logoHref) : '', credit, OSM_ATTRIBUTION].filter(Boolean).join(' '),
    tileSize: size,
    zoomOffset: size === 512 ? -1 : 0,
    keyed: true,
    logo: logoSrc ? { src: logoSrc, href: logoHref } : null,
  }
}

/** The config this build uses. */
// Each key is read by name so Vite replaces it at build time (vite.config.ts merges frontend/.env* and the root .env*).
export const TILES = tileConfig({
  VITE_MAP_TILE_URL: import.meta.env.VITE_MAP_TILE_URL,
  VITE_MAP_ATTRIBUTION: import.meta.env.VITE_MAP_ATTRIBUTION,
  VITE_MAP_TILE_SIZE: import.meta.env.VITE_MAP_TILE_SIZE,
  VITE_MAP_LOGO_URL: import.meta.env.VITE_MAP_LOGO_URL,
  VITE_MAP_LOGO_LINK: import.meta.env.VITE_MAP_LOGO_LINK,
})

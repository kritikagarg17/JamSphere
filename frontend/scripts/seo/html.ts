import { BACKGROUND_CREDIT_PARTS, FOOTER_LINKS, ldScript } from '../../src/content/site.ts'

/** HTML helpers for the static snapshots: escaping, titles, descriptions, the head tags and the page frame. */

export const SITE_NAME = 'JamSphere'
export const TITLE_SUFFIX = ' | JamSphere, Jamshedpur trip planner'
export const SHORT_SUFFIX = ' | JamSphere'
export const TITLE_MAX = 60
export const DESCRIPTION_MAX = 160
export const OG_IMAGE = { path: '/og-card.png', width: 1200, height: 630, alt: 'JamSphere postmark and a pen sketch of the Jamshedpur steel works' }
export const DEFAULT_SITE_URL = 'https://jamsphere-jamshedpur.pages.dev'

export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Cut at a word boundary to at most max characters, ending with an ellipsis when cut. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const at = cut.lastIndexOf(' ')
  return `${(at > max / 2 ? cut.slice(0, at) : cut.slice(0, max - 1)).replace(/[\s,;:.–-]+$/, '')}…`
}

/** "Name | JamSphere, Jamshedpur trip planner"; a long name drops to " | JamSphere", then is clipped. */
export function pageTitle(name: string): string {
  const n = name.replace(/\s+/g, ' ').trim()
  if (n.length + TITLE_SUFFIX.length <= TITLE_MAX) return n + TITLE_SUFFIX
  if (n.length + SHORT_SUFFIX.length <= TITLE_MAX) return n + SHORT_SUFFIX
  return clip(n, TITLE_MAX - SHORT_SUFFIX.length) + SHORT_SUFFIX
}

/** A description of at most 160 characters: whole sentences while they fit, else clipped at a word. */
export function describe(...parts: (string | null | undefined)[]): string {
  const text = parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim()
  if (text.length <= DESCRIPTION_MAX) return text
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? []
  let out = ''
  for (const s of sentences) {
    if ((out + s).trim().length > DESCRIPTION_MAX) break
    out += s
  }
  return out.trim() || clip(text, DESCRIPTION_MAX)
}

export function absolute(siteUrl: string, path: string): string {
  return siteUrl + (path === '/' ? '/' : path)
}

/** SITE_URL from the build environment: https, no trailing slash. */
export function siteUrlFrom(value: string | undefined): string {
  const url = (value?.trim() || DEFAULT_SITE_URL).replace(/\/+$/, '')
  if (!/^https:\/\/[^/]+$/.test(url)) throw new Error(`SITE_URL must be an https origin with no path, got "${value}"`)
  return url
}

export interface Head {
  /** JSON-LD blocks for this page, from real data only. */
  jsonLd?: Record<string, unknown>[]
  title: string
  description: string
  /** Absolute canonical URL; omitted on noindex views. */
  canonical: string | null
  noindex: boolean
  /** Same-origin image to preload with high priority (Home's hero). */
  preloadImage?: string
}

export function headTags(head: Head, siteUrl: string): string {
  const image = siteUrl + OG_IMAGE.path
  const tags = [
    head.noindex ? '<meta name="robots" content="noindex, nofollow" />' : '<meta name="robots" content="index, follow" />',
    head.canonical && `<link rel="canonical" href="${esc(head.canonical)}" />`,
    head.preloadImage && `<link rel="preload" as="image" href="${esc(head.preloadImage)}" fetchpriority="high" />`,
    '<meta property="og:type" content="website" />',
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    '<meta property="og:locale" content="en_IN" />',
    `<meta property="og:title" content="${esc(head.title)}" />`,
    `<meta property="og:description" content="${esc(head.description)}" />`,
    head.canonical && `<meta property="og:url" content="${esc(head.canonical)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${esc(OG_IMAGE.alt)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${esc(head.title)}" />`,
    `<meta name="twitter:description" content="${esc(head.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    `<meta name="twitter:image:alt" content="${esc(OG_IMAGE.alt)}" />`,
  ]
  for (const ld of head.jsonLd ?? []) tags.push(ldScript(ld))
  return tags.filter(Boolean).join('\n    ')
}

/** Puts the page's head and snapshot into the built index.html. Throws if the template lost a marker. */
export function fillTemplate(template: string, head: Head, body: string, siteUrl: string): string {
  const markers: [RegExp, string][] = [
    [/<title>[^<]*<\/title>/, `<title>${esc(head.title)}</title>`],
    [/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(head.description)}" />`],
    [/<div id="root"><\/div>/, `<div id="root">${body}</div>`],
    [/\s*<\/head>/, `\n    ${headTags(head, siteUrl)}\n  </head>`],
  ]
  let html = template
  for (const [re, value] of markers) {
    if (!re.test(html)) throw new Error(`SEO prerender: dist/index.html has no ${re.source}; was index.html changed?`)
    html = html.replace(re, () => value)
  }
  return html
}

/**
 * The built index.html with nothing prerendered and a noindex tag: the service worker's fallback for pages it has
 * not stored (docs/offline.md). The app renders the right page from the address. Throws if the template changed.
 */
export function appShell(template: string): string {
  if (!/<div id="root"><\/div>/.test(template) || !/\s*<\/head>/.test(template)) throw new Error('app shell: dist/index.html has no empty root or </head>; was index.html changed?')
  return template.replace(/\s*<\/head>/, () => '\n    <meta name="robots" content="noindex" />\n  </head>')
}

const NAV = [
  ['/', 'Home'],
  ['/discover', 'Discover'],
  ['/plan', 'Plan my day'],
  ['/ask', 'Ask'],
  ['/story', 'Story'],
] as const

/** The snapshot frame: brand, the same main links as the app's nav, the page, then the app's footer links. React replaces all of it. */
export function frame(main: string): string {
  const nav = NAV.map(([to, label]) => `<li><a href="${to}">${label}</a></li>`).join('')
  const foot = FOOTER_LINKS.map(({ to, label }) => `<li><a href="${to}">${label}</a></li>`).join('')
  const credit = BACKGROUND_CREDIT_PARTS.map((p) => (typeof p === 'string' ? esc(p) : `<a href="${esc(p.href)}">${esc(p.text)}</a>`)).join('')
  return (
    `<div class="ssg"><header class="ssg-top"><a class="ssg-brand" href="/">JamSphere</a>` +
    `<nav aria-label="Main"><ul>${nav}</ul></nav></header><main class="ssg-main">${main}</main>` +
    `<footer class="ssg-foot"><p>JamSphere · a day planner for Jamshedpur</p><nav aria-label="Footer"><ul>${foot}</ul></nav><p>${credit}</p></footer></div>`
  )
}

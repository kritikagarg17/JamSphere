/**
 * The one list of routes the static build knows. Each entry mirrors a path in src/routes.tsx.
 * To add a page: add one entry here with its snapshot from pages.ts.
 *
 * - index: true lists it in sitemap.xml with a canonical link; false writes noindex (meta and X-Robots-Tag).
 * - pages(data) gives one or more pages; a dynamic path (":id") gives one per data row.
 * - rewrite: a dynamic path with no files of its own, answered by another page through _redirects (200).
 */
import type { SiteData } from './data.ts'
import * as P from './pages.ts'

export interface RoutePage extends P.Snapshot {
  /** Public URL path, no trailing slash ("/" for home). */
  url: string
}

export interface RouteDef {
  /** The path exactly as src/routes.tsx writes it, with a leading slash. */
  path: string
  index: boolean
  pages?: (data: SiteData) => RoutePage[]
  rewrite?: string
}

export const ROUTES: RouteDef[] = [
  { path: '/', index: true, pages: (d) => [{ url: '/', ...P.homePage(d.places, d.chapters, d.sitePhotos) }] },
  { path: '/discover', index: true, pages: (d) => [{ url: '/discover', ...P.discoverPage(d.places) }] },
  { path: '/places/:id', index: true, pages: (d) => d.places.map((p) => ({ url: `/places/${p.id}`, ...P.placePage(p) })) },
  { path: '/plan', index: true, pages: () => [{ url: '/plan', ...P.planPage() }] },
  { path: '/ask', index: true, pages: () => [{ url: '/ask', ...P.askPage() }] },
  { path: '/story', index: true, pages: (d) => [{ url: '/story', ...P.storyPage(d.chapters) }] },
  { path: '/story/:chapterId', index: true, pages: (d) => d.chapters.map((c) => ({ url: `/story/${c.chapter_id}`, ...P.chapterPage(c) })) },
  { path: '/about', index: true, pages: () => [{ url: '/about', ...P.aboutPage() }] },
  { path: '/privacy', index: true, pages: () => [{ url: '/privacy', ...P.privacyPage() }] },
  // My plans, with its import: personal, never indexed.
  { path: '/saved', index: false, pages: () => [{ url: '/saved', ...P.savedPage() }] },
  { path: '/saved/:id', index: false, rewrite: '/saved' },
  // Share links carry the plan in the URL hash: one page, never indexed.
  { path: '/share', index: false, pages: () => [{ url: '/share', ...P.sharePage() }] },
]

/** The app's "*" route: written as the top-level 404.html, so Pages answers unknown URLs with status 404. */
export const NOT_FOUND = { path: '*', file: '404.html', page: P.notFoundPage }

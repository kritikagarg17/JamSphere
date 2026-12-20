/**
 * Runs after `vite build`: writes a real HTML file per public route into dist/ (readable with JavaScript off),
 * plus app-shell.html (the service worker's fallback), 404.html, robots.txt, sitemap.xml, _redirects and noindex headers. See docs/seo.md.
 *   SITE_URL=https://example.org node scripts/prerender.ts [dist folder]
 * Node built-ins only. Fails the build if any data file is missing or gives no places or chapters.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { loadSiteData, SeoDataError } from './seo/data.ts'
import { appShell, siteUrlFrom } from './seo/html.ts'
import { buildSite } from './seo/site.ts'

const dist = join(import.meta.dirname, '..', process.argv[2] ?? 'dist')

try {
  const siteUrl = siteUrlFrom(process.env.SITE_URL)
  const template = readFileSync(join(dist, 'index.html'), 'utf8')
  // The bare app shell for the service worker (docs/offline.md): the built page with nothing prerendered in it.
  writeFileSync(join(dist, 'app-shell.html'), appShell(template))
  const { pages, files } = buildSite({ template, data: loadSiteData(), siteUrl, date: new Date().toISOString().slice(0, 10) })
  for (const [name, text] of files) {
    if (name === '_headers.noindex') {
      appendFileSync(join(dist, '_headers'), text)
      continue
    }
    mkdirSync(dirname(join(dist, name)), { recursive: true })
    writeFileSync(join(dist, name), text)
  }
  const listed = pages.filter((p) => p.index).length
  console.log(`prerender: ${pages.length} pages (${listed} in sitemap) + 404.html for ${siteUrl}`)
} catch (e) {
  console.error(e instanceof SeoDataError ? e.message : e)
  process.exit(1)
}

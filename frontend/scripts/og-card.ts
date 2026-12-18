/**
 * Makes public/og-card.png (1200x630), the social share image, from the site's own drawings only: the Logo mark,
 * the Postmark and the steel works pen sketch. No photo is used. Run once after changing any of them:
 *   node scripts/og-card.ts
 * Uses tools already installed: Vite (to load the React components), react-dom/server and Playwright.
 */
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from '@playwright/test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const root = join(import.meta.dirname, '..')
const font = (pkg: string, file: string) => pathToFileURL(join(root, 'node_modules', '@fontsource', pkg, 'files', file)).href

const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
try {
  const { Postmark } = await vite.ssrLoadModule('/src/components/Postmark.tsx')
  const { SketchPlaceholder } = await vite.ssrLoadModule('/src/components/SketchPlaceholder.tsx')
  const { colors } = await vite.ssrLoadModule('/src/design/tokens.ts')
  const postmark = renderToStaticMarkup(createElement(Postmark, { cancel: true, size: 230, tilt: -8 }))
  const sketch = renderToStaticMarkup(createElement(SketchPlaceholder, { variant: 'steelworks', className: 'sketch' }))

  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: Bricolage; font-weight: 800; src: url(${font('bricolage-grotesque', 'bricolage-grotesque-latin-800-normal.woff2')}); }
    @font-face { font-family: Plex; font-weight: 500; src: url(${font('ibm-plex-mono', 'ibm-plex-mono-latin-500-normal.woff2')}); }
    * { margin: 0; box-sizing: border-box; }
    body { width: 1200px; height: 630px; background: ${colors.paper}; color: ${colors.ink}; position: relative; overflow: hidden; }
    .card { position: absolute; inset: 36px; background: ${colors.card}; border-radius: 40px; box-shadow: 0 18px 40px -18px rgb(35 31 26 / 0.3); }
    .text-signal { color: ${colors.signal}; } .text-sepia { color: ${colors.sepia}; }
    .brand { position: absolute; left: 92px; top: 92px; display: flex; align-items: center; gap: 18px; }
    .word { font: 800 58px/1 Bricolage; letter-spacing: -0.03em; color: ${colors['leaf-deep']}; }
    h1 { position: absolute; left: 92px; top: 196px; font: 800 80px/0.92 Bricolage; letter-spacing: -0.045em; color: ${colors['leaf-deep']}; }
    .mono { position: absolute; left: 92px; bottom: 92px; font: 500 24px Plex; color: ${colors.sepia}; letter-spacing: 0.08em; text-transform: uppercase; }
    .postmark { position: absolute; right: 96px; top: 76px; }
    .sketch { position: absolute; right: 64px; bottom: 60px; width: 470px; height: 235px; }
  </style></head><body><div class="card"></div>
    <div class="brand"><svg viewBox="0 0 32 32" width="72" height="72" class="text-signal">
      <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="2" />
      <circle cx="16" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="2 2" />
      <path d="M9 19h14M11 19v-5h2v5M15 19v-8h2v8M19 19v-4h2v4" fill="none" stroke="${colors.ink}" stroke-width="1.5" />
    </svg><span class="word">JamSphere</span></div>
    <h1>Build your day<br>in Jamshedpur.</h1>
    <p class="mono">Jamshedpur trip planner</p>
    <div class="postmark">${postmark}</div>
    ${sketch}
  </body></html>`

  const dir = mkdtempSync(join(tmpdir(), 'og-card-'))
  writeFileSync(join(dir, 'card.html'), html)
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.goto(pathToFileURL(join(dir, 'card.html')).href)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(root, 'public', 'og-card.png') })
  await browser.close()
  console.log('wrote public/og-card.png (1200x630)')
} finally {
  await vite.close()
}

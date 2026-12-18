# SEO: crawlable pages

## Why
The live site is a Vite React single-page app. Before this change every URL returned the same empty `<div id="root"></div>`. A crawler that runs no JavaScript saw a blank page, and every URL had the same title and no canonical link. Unknown URLs returned 200 with the app shell, so search engines could index any typo URL as a duplicate of Home.

## What the build does now
`npm run build` is `tsc -b && vite build && node scripts/prerender.ts`. The prerender step uses only Node built-ins, with no new dependency.

- **One route list.** `frontend/scripts/seo/routes.ts` mirrors `src/routes.tsx`. To add a page, add one entry with its snapshot function in `scripts/seo/pages.ts`. A test fails if a react-router route is missing from the list, or if the list holds a path the app does not route.
- **Real HTML per route.** For each route the script writes a page into `dist/`: `index.html`, `discover.html`, `plan.html`, `story.html`, `about.html`, `privacy.html`, `story/<chapter>.html` and `places/<id>.html`. Each page is the built `index.html` with its own head, plus a plain snapshot inside `#root`. The snapshot holds one h1, the lead line, the place's area, categories, description, entry fee, time to spend, best months and hours, and the verification status (with the check date only for checked places, as in the app). `verified_source` reads "Source" on checked places and "Details first gathered from" on unverified ones, in the app and the snapshot. It also holds the visitor tip, the sourced story with its sources, and the photo credits. Chapter pages carry their text, sources and credits.
- **Data comes from the repo.** The script reads `../services/core-api/data` (places.json and the four CSVs) and applies the API's own skip rules (example rows, rows without a source, and so on). Unknown values read "Not known yet", as in the app, and are never filled in. Hours text comes from the app's own `src/lib/hours.ts`, so exterior_only and event_based places read "Seen from outside only" or "Opens for events only" and are never shown as open or closed. A missing data file, or data that gives zero places or chapters, fails the build with a message naming the file.
- **The app takes over as before.** `main.tsx` uses `createRoot`, not hydrate, so React replaces the snapshot when it mounts. The snapshot is styled with the design tokens (`.ssg` rules in `src/index.css`), so the moment before the app loads looks like the same site. Maps and three.js never run on the server. react-dom/server was not used, because the pages load their data in effects and a server render would show only skeletons.
- **Head per page.**
  - A title in the form "Page name | JamSphere, Jamshedpur trip planner", at most 60 characters. Long names drop to "Name | JamSphere".
  - A meta description of at most 160 characters, cut at a sentence from the page's own text.
  - One absolute canonical link from `SITE_URL`.
  - Open Graph and Twitter `summary_large_image` tags using `/og-card.png`.
- **Share card.** `public/og-card.png` (1200x630) uses only the site's own logo mark, postmark and steel works pen sketch, with no photo. To remake it, run `node scripts/og-card.ts`. It renders the real React components with Vite and react-dom/server and screenshots them with the Playwright already installed.
- **robots.txt and sitemap.xml.** robots.txt allows Googlebot, Bingbot, GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot and `*`, and names the sitemap. sitemap.xml lists every public page with its absolute URL and the build date as lastmod.
- **noindex for personal views.** My plans (`/saved`, with its import), saved plans (`/saved/:id`), share links (`/share`) and the 404 page carry `<meta name="robots" content="noindex, nofollow">`. The first three also get `X-Robots-Tag: noindex, nofollow`, appended to `dist/_headers`. Public pages never carry noindex, and a test checks this.
- **Real 404.** `dist/404.html` is the "This road ends at a roundabout." page. Because a top-level `404.html` exists, Cloudflare Pages answers unknown URLs with status 404 instead of falling back to `index.html`. The old hand-written `_redirects` conflicted with this: its `/places/*` and `/story/*` rewrites would have answered unknown ids with 200 and hidden the new files, since Pages applies rewrites even when a file exists. It is replaced by a generated `_redirects` with one rule, `/saved/* /saved 200`. `X-Robots-Tag` is not set on 404 responses, because `_headers` matches the requested path. The meta tag covers that case.
- **No redirects.** Pages redirects `/x.html` to `/x` and `/x/index.html` to `/x/`. Files are therefore written as `x.html`, and every link and sitemap URL has no `.html` and no trailing slash. A test checks every internal link and sitemap URL against the generated files. The app's own links (`/`, `/discover`, `/plan`, `/story`, `/saved`, `/places/<id>`, `/story/<id>`) have no trailing slash, so there are no redirect chains.

## Content pages, structured data and verification
- **Google verification.** `frontend/index.html` carries `<meta name="google-site-verification" ...>`, so every generated page has exactly one (a test checks Home and every file).
- **About and Privacy.** `/about` and `/privacy` are React pages and prerendered pages, listed in the sitemap. Their words live in one module, `src/content/site.ts`. `components/ContentSections.tsx` renders it in the app and `contentHtml()` in `scripts/seo/pages.ts` renders it for the snapshot, and `src/content.test.tsx` checks that both give the same headings, paragraphs and list items. Edit the text there, not in the page files.
- **Footer.** Every page, in the app and in the snapshot frame, links About and Privacy (`FOOTER_LINKS`). A test checks every page links both and that no public page is an orphan.
- **Home description.** `homeDescription()` builds "Plan one day in Jamshedpur: ... {count}+ places, free, no login." with the place count from the data rounded down to the nearest ten, at most 160 characters. It is the meta, Open Graph and Twitter description of Home.
- **Breadcrumbs.** Place pages (Home › Discover › place) and Story chapters (Home › Story › chapter) show a visible trail in the app and the snapshot, with a matching `BreadcrumbList`.
- **JSON-LD, real data only.** `WebSite` on Home; `Article` per Story chapter (headline, URL, author Person Kritika Garg with url `/about`, no dates); `TouristAttraction` per place (name, URL, area as `address` and `GeoCoordinates` only when known); `FAQPage` on About, copying the visible FAQ word for word. Never hours, fees, prices or verification. A test parses every block on every page and allows only a fixed list of properties.
- **Headings.** One visible h1 per page and no skipped levels, checked on every prerendered file (Vitest) and on every app page with JavaScript on (Playwright).
- **API banner.** The waking and offline notices float above the bottom of the screen (above the phone tab bar), so they never push the page down or cover the header and navigation. They keep `role="status"`.
- **Fonts.** The Fontsource files already declare `font-display: swap`.

## SITE_URL
`SITE_URL` is a build environment variable (in Pages: Settings > Environment variables). It must be an https origin with no path, and it defaults to `https://jamsphere-jamshedpur.pages.dev`. Preview builds use the production URL in canonicals on purpose, so previews never compete with production.

## How to check
- Unit tests: `cd frontend && npx vitest run scripts/seo src/content.test.tsx` checks the verification tag, the Home description, About and Privacy text against the app, the FAQ and other JSON-LD, breadcrumbs, heading levels, footer links and orphans, plus every route's file, one h1, one canonical, title and description lengths, noindex only on personal views, the sitemap against the routes, robots.txt, links without redirects, react-router coverage and the data-loading failures.
- JavaScript off, against the served build: `npx playwright test --project=seo`. It checks the text on Home, a Story chapter, a place page (with breadcrumbs and JSON-LD), About and Privacy, 404 for unknown URLs, noindex headers, 200 with no redirect for every sitemap URL, and that with JavaScript on the app replaces the snapshot without console errors.
- On a deployed site (Windows `curl.exe`):
  - `curl.exe -s -o NUL -w "%{http_code}\n" https://<host>/no-such-page` should print `404`.
  - `curl.exe -s https://<host>/places/jubilee-park | findstr "<h1>"` should show the place name.
  - `curl.exe -sI https://<host>/saved` should show `X-Robots-Tag: noindex, nofollow`.
- Google Search Console: add the property, submit `/sitemap.xml`, then use URL Inspection > View crawled page on a place URL.

## Limits
- Pages are built from the data at build time. A place added later needs a new deployment, which every push to `main` triggers.
- The snapshot shows briefly before the app loads on slow connections. If that flash is ever unwanted, the fallback is to hide `.ssg` with CSS once the app mounts, but crawlers still get the text.

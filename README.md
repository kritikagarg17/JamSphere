# JamSphere

A day planner for visitors from outside Jamshedpur, India, who have one or two days in the city. Say how much time you have, who you are with and what you like; get a timed plan with travel times, fare ranges and a reason for each stop.

**Live:** [jamsphere-jamshedpur.pages.dev](https://jamsphere-jamshedpur.pages.dev). The servers run on free hosting and sleep when idle, so the first load can take a minute or two.

![Plan my day at desktop width: the "Your day" form on the left set to Monday 21 Dec 2026, 10:00 to 19:00 from Tatanagar Station; a map of Jamshedpur with a dotted blue route through four numbered yellow pins; and the timeline, which starts with a reserved auto (20-36 min, ₹150-210) to Bhatia Park, marked Spot-checked, with a "Why this stop" line](docs/images/readme-plan.png)

## What it does
- **Plan my day:** pick a date, hours, start area, group and interests, and get a timed route that fits opening hours, visit lengths and travel time, with a lunch stop on days over six hours.
- **Describe your day:** type a sentence in English, Hindi or Hinglish, or say it aloud, and it fills in the form.
- **Ask:** questions about getting here, seasons, festivals, hospitals and emergencies, answered only from 18 hand-checked notes with their sources and checked date, or "I don't have a note on that."
- **Save and share:** keep plans on the device, share one by link, download or print it.
- **Offline and install:** after a first visit, saved plans and the pages and places already seen open without a connection; the site can be installed as an app.
- **Report a problem:** place pages, Ask answers and the footer link to a short feedback form.

## How the AI parts work
- **Recommender** (ai-service, scikit-learn): TF-IDF over each place's tags, category and description, matched against the chosen interests and group. If ai-service is asleep, slow (4 s timeout) or returns something wrong, core-api ranks with a keyword baseline and the plan says "Basic ranking used (AI service unavailable)".
- **Planner** (core-api, no ML): exact search over the best 8 ranked places for an order that fits opening hours, visit lengths and a 12-zone travel matrix, then the trip back. "Why this stop" lines are written from the place data.
- **Query parser** (core-api): rule-based word lists, no model. Voice uses the browser's own speech recognition and feeds the same parser.
- **Ask** (core-api): word matching first (TF-IDF weights, stemming, a 1591-row English/Hindi/Hinglish term list in `chat_terms.csv`). Only when that finds nothing is the question embedded with bge-m3 on Cloudflare Workers AI and compared with stored note vectors. The answer is the note's own sentences as written. An optional LLM rewrite exists and is off (`LLM_ENABLED=false` in `render.yaml`).
- **Hosting cost:** runs on free tiers (Cloudflare Pages, Render free web services, Cloudflare Workers Free plan); embedding calls are capped at 500 a day (`EMBED_DAILY_CAP`). See [`docs/deploy.md`](docs/deploy.md).

## Honest numbers
Ask figures are copied from [`docs/sprint-4-eval.md`](docs/sprint-4-eval.md); the "measured" column comes from `docs/ask.md`.

| What | Set | Result | Measured |
|---|---|---|---|
| Ask, hybrid | frozen half of a 627-question set (234 answerable, 79 must get no note), not used for tuning, written by Claude Code | recall 74.8%, wrong note 1.3%, false answers 2.5% | before PR 50 |
| Ask, words only | the same frozen half | recall 68.4%, wrong note not re-measured after PR 50, false answers 1.3% | after PR 50 |
| Ask, older sets | 40 tuned, fresh set 1 (26), fresh set 2 (15); all were tuned on, so optimistic | 40/40, 26/26, 15/15, 0 false answers | Sprint 4 |
| Plan hallucination harness | 100 seeded cases, each run with ai-service up, stopped, and with a fake lying LLM | 0 plan violations in 297 plans; 382 of 382 injected lies caught; 0 of 291 faithful rewrites rejected | Sprint 4 |
| Ask hallucination harness | 25 answered questions, 13 lie types | 325 of 325 lies caught; 0 of 25 faithful rewrites rejected | Sprint 4 |
| PageSpeed Insights, mobile (`docs/sprint-5-review.md`) | Home | Performance 99, Accessibility 100, Best Practices 100, SEO 100; LCP 2.0 s, CLS 0.023 | after PR 52 |
| | Plan my day | Performance 99, Accessibility 100, Best Practices 96, SEO 100 | after PR 52 |

The harness tests our validator against lies we wrote, not a real model's. Real visitor testing is in progress ([`docs/user-testing.md`](docs/user-testing.md)); there are no visitor results yet.

## Limits
- **Ask misses:** about 1 in 4 answerable questions gets no note (hybrid recall 74.8% on the frozen half). Hinglish phrasing the term list does not know misses too, for example "ranchi ke liye bus kahan se milegi" gets no note instead of the Ranchi bus note.
- **Place data:** of 131 places, 34 are spot-checked, 97 unverified and 0 visited (counted from the `verification` field of `services/core-api/data/places.json` with a short Python script). Every place shows its status.
- **Fares and travel times** are approximate ranges between 12 zones, not door to door; some are marked estimated.
- **Photos** are not the author's: all 15 are Creative Commons photos, shown with credit and licence (`place_media.csv`).
- **Free hosting** sleeps after 15 minutes idle. The first plan after a sleep can use the basic ranking, because ai-service wakes more slowly than core-api; the page labels it.
- **Playwright** end-to-end tests run locally, not in CI.

## Architecture
```mermaid
flowchart LR
  B[Visitor's browser] -->|pages, offline cache| P[Cloudflare Pages<br/>React frontend + service worker]
  B -->|/api| C[core-api on Render<br/>Flask: places, planner, query parser, Ask]
  C -->|rank places, 4 s timeout| A[ai-service on Render<br/>FastAPI: TF-IDF recommender,<br/>optional LLM wording, off]
  C -->|embed a question only when<br/>word matching finds nothing| W[Cloudflare Workers AI<br/>bge-m3 embeddings]
  B -->|Report link opens| F[Google Form] --> S[Google Sheet<br/>weekly digest by email]
```

## How it was built
Built by Kritika Garg in short Agile sprints, with Claude Code as the coding assistant. One story per branch and pull request; CI runs on every PR (place validator, core-api and ai-service tests, hallucination harness, dependency audits, frontend lint, build and unit tests).

| Sprint | Theme | Tag |
|---|---|---|
| 0 | Foundation | `v0.1.0-sprint0` |
| 1 | Data and API | `v0.2.0-sprint1` |
| 2 | Brain: ranking and planner | `v0.3.0-sprint2` |
| 3 | Face: screens and maps | `v0.4.0-sprint3` |
| 4 | AI layer and Ask | `v0.5.0-sprint4` |
| 5 | Trust and PWA | `v0.6.0-sprint5` |
| 6 | Proof: evaluation and visitor testing | in progress, no tag yet |

Plans and reviews: [`docs/backlog.md`](docs/backlog.md), [`docs/scenarios.md`](docs/scenarios.md), [Sprint 1](docs/sprint-1-review.md), [Sprint 2](docs/sprint-2-review.md), [Sprint 3](docs/sprint-3-review.md), [Sprint 4](docs/sprint-4-eval.md), [Sprint 5](docs/sprint-5-review.md).

## Contact
Spotted a mistake? Use the [feedback form](https://docs.google.com/forms/d/e/1FAIpQLSdd2Metnk9UeZ8N_b9A414mJu-OHjglD-lyG8GItx2zTAK3Xg/viewform) or open a [GitHub issue](https://github.com/kritikagarg17/jamsphere/issues).

## Screens
Screens captured by `npm run e2e` at 375px and 1280px; 30 are in `docs/screenshots/`. The six below were regenerated on 20 Dec 2026. Sprint 3 review: `docs/sprint-3-review.md`.

| Home | Plan my day |
|---|---|
| <img src="docs/screenshots/home-1280.png" alt="Home: steel city banner, postcard panel with polaroid and postmark" width="420"> | <img src="docs/screenshots/plan-1280.png" alt="Plan my day: form rail, route map with numbered pins, timeline with travel legs" width="420"> |
| **Discover (phone)** | **Story gallery (phone)** |
| <img src="docs/screenshots/discover-375.png" alt="Discover on a phone: featured place and circular thumbnails" width="200"> | <img src="docs/screenshots/story-gallery-375.png" alt="Story gallery on a phone: framed chapter photo with its credit" width="200"> |
| **Story 3D** | **Place page (phone)** |
| <img src="docs/screenshots/story-3d-1280.png" alt="Story 3D: a curved gallery walk with six framed chapters on how the city came to be" width="420"> | <img src="docs/screenshots/place-375.png" alt="Place page on a phone: photo with credit, practical facts, sources and the verification postmark" width="200"> |

# Developer reference

> Status: live. Sprints 0 to 5 are closed; Sprint 6 (evaluation and visitor testing) is in progress. See `docs/backlog.md`.

## Why
Visitors to Jamshedpur usually have a few free hours, not a free week. Existing tools list places but do not plan around opening hours, travel time, season, or who is travelling.

## Services
- **frontend** (React, Vite, Tailwind) on Cloudflare Pages, with a service worker for offline use.
- **core-api** (Flask): places, travel, the planner, the itinerary pipeline, the query parser, Ask (`chat/`), story and site photos.
- **ai-service** (FastAPI): the TF-IDF recommender (`/recommend`) and the optional LLM wording for plan reasons (`/explain`) and Ask (`/chat/rewrite`), both off unless `LLM_ENABLED` is true.

`core-api` works without `ai-service`. If ai-service is down, planning still returns a valid itinerary ranked by the keyword baseline (`docs/ranking.md`), and Ask is unaffected because it runs in core-api. Every stop's "Why this stop" reason is written from the place data, which is also the default; see `docs/ai-layer.md`.

## Quick start
```bash
cp .env.example .env
docker compose up --build
# core-api:   http://localhost:5000/health
# ai-service: http://localhost:8000/health
```
core-api and ai-service share `AI_SERVICE_TOKEN`. Compose gives both the local default `local-dev-token-not-a-secret` (not a secret; a value in your shell or `.env` overrides it) and publishes their ports on 127.0.0.1 only. Outside compose, set it in both shells, or plans use the basic ranking. ai-service's `/docs` page is off unless `ENABLE_API_DOCS=1`.

Run tests locally:
```bash
cd services/core-api && python -m pip install -r requirements-dev.txt && python -m pytest -q
cd services/ai-service && python -m pip install -r requirements-dev.txt && python -m pytest -q
cd frontend && npm ci && npm test
```

Hallucination harness: 100 seeded plans, each run with ai-service up, stopped, and with a fake LLM that lies. Results and limits are in `docs/sprint-4-eval.md`.

```bash
cd services/core-api && python -m evaluation.hallucination --json eval.json
```

## Deploy
Free setup: frontend on Cloudflare Pages, core-api and ai-service as two Render free web services from `render.yaml`. Step by step, the production MapTiler key, a pre-launch checklist and rollback: [`docs/deploy.md`](docs/deploy.md). Config is environment variables only (`.env.example`): core-api reads `AI_SERVICE_URL`, `AI_TIMEOUT_S` (4 s), `CORS_ORIGINS` (exact origins, no wildcard; empty means the local Vite servers) and `PORT`.

## Frontend
React, Vite, TypeScript and Tailwind in `frontend/`, styled by `docs/design-brief.md`. Start core-api on port 5000, then:
```bash
cd frontend && npm ci && npm run dev    # http://localhost:5173, /api and /health proxied to core-api
```
- Routes: `/`, `/discover`, `/places/:id`, `/plan`, `/ask`, `/story`, `/story/:chapter_id`, `/saved`, `/saved/:id`, `/share`, `/about`, `/privacy`; anything else shows the 404 page (status 404 in production). Each public route is also prerendered at build time so it reads without JavaScript; see `docs/seo.md`.
- `src/lib/api.ts` is the typed client for places, zones, travel and itinerary. Errors arrive as `ApiError` with the server's `code`; when core-api cannot be reached a banner says so.
- `src/lib/features.ts` holds feature flags (`whyThisStop`, `chat`, `report`, `share`, `map`); their slots render only when on.
- Search: the nav field and the Discover field show results as you type (250 ms debounce) through `GET /api/places?q=`. Press `/` anywhere to focus search.
- Open and closed states (`src/lib/hours.ts`) are always computed in IST (fixed +05:30), never in the browser's time zone, the same rule as core-api.
- Plan my day (`/plan`) posts the form to `POST /api/itinerary`. Client checks in `src/lib/planForm.ts` mirror `itinerary/validate.py`; a 400 whose message starts with `field:` marks that field, any other goes to the error summary. Interest chips load from `GET /api/interests` in a fixed order (the fallback list in `src/lib/planForm.ts`, which a test keeps equal to core-api `ranking/interests.py`); the answer only drops words with no places and is never used to reorder or add chips. The call is quiet: one try, 4 s timeout, no waking note and no unreachable banner. If it fails, times out or comes back empty, the built-in 14 chips stay. A chip the visitor already picked is never hidden. The default date is today in IST. The date shows in words beside the field (Sat 19 Dec 2026). A trip idea fills the form (keeping its date and start area) and builds the day in one click; its chip stays selected and a "Showing: {idea}" line sits above the timeline until the form is edited. Desktop shows the form rail, the plan map and the results; mobile puts the form in a modal bottom sheet, with the map above the timeline. Scores are never shown.
- Maps (`src/components/map/`, builders in `src/lib/mapData.ts`) use OpenStreetMap tiles with no key unless `VITE_MAP_TILE_URL` names a keyed provider (`frontend/.env.example`, `src/lib/mapTiles.ts`); see `docs/map.md` for the tile usage policy and what each map shows. Discover has a List/Map toggle and place pages have a small map. "Use my location" on Plan my day picks the nearest start area on the device only; the position is never sent or stored (privacy rule in `docs/map.md`).
- **Latest plan and My plans**: the latest plan on `/plan` is kept automatically in localStorage, so closing and reopening the tab or browser restores it. Save plan adds a named copy to My plans (`/saved`). Up to 20 plans (64 KB each, about 1 MB in all) live in localStorage under a versioned key (`src/lib/savedPlans.ts`), with open, rename and delete. If storage is blocked the planner still works and Save says why it cannot.
- **Share, Download, Print**: Share copies a `/share#p=…` link holding only place ids, order, visit times, group and interests. The page that opens it re-times the stops through `POST /api/itinerary` with `place_ids`, so names, times and fares always come from the server; a broken link shows a plain message (`src/lib/share.ts`, `src/pages/SharedPlan.tsx`). Download saves a `.json` plan file that Import in My plans reads through the same checks. Print hides navigation, map and buttons.
- Everything read back from storage, links or files is size-capped, parsed without prototype keys and rebuilt from known fields (`src/lib/safeJson.ts`, `src/lib/planSchema.ts`). See `docs/security.md`.
- `/plan` keeps its form and latest plan in localStorage (`src/lib/planSession.ts`, key `jamsphere.planDraft.v2`), so leaving for a place page, closing the tab or going offline and coming back shows the same day. A v1 draft still in sessionStorage, and the old v1 saved list, are moved over once on start. Only form fields are stored (the chosen start zone, never a shared position). "New plan" clears both. Place pages opened from a plan stop show "Back to my plan".
- Home (`/`) is a postcard: the `jamshedpur-hero` photo (the steel city, 960×359) from `GET /api/site-photos` as a wide 7:2 banner anchored to the top, so the title printed on the photo is cropped out, with its credit and licence always shown; the paper panel overlaps its lower edge from md up and sits below it on phones (the square `jamshedpur-city-view` only as the small polaroid). The Story teaser takes the first chapter 1 photo not already on Home (now `jamshedpur-sunset`), else the chapter 1 sketch. then Browse by mood (one CSS stamp per category with its place count, linking to `/discover?category=<id>`), Iconic places (the Discover featured stack), Plan my day in three steps, a chapter 1 Story teaser (no 3D on Home), and How we label information. Photos get width and height from `MEDIA_SIZES` in `src/lib/media.ts`, `fetchpriority="high"` on the hero only and lazy loading elsewhere, and a CSS grain overlay (`.grain::after`); image files are never edited.
- Navigation: the pill nav and bottom tab highlight slide between items (Motion `layoutId`); a route change fades the new page in over 150 ms (CSS, fade in only, no remount). Both are off under prefers-reduced-motion.
- Story (`/story`) shows the chapters from `GET /api/story` as a walk-through 3D corridor (three.js, loaded only for this view; default when WebGL2 works and reduced motion is off), as framed cards on a paper wall, each with the chapter's first photo and its credit or a pen sketch when it has none (sideways scroll, drag, arrow keys or arrow buttons, light parallax), or as a list. List is the default under prefers-reduced-motion, the gallery when WebGL is missing or fails, and a first "Read the chapters as a list" link switches for screen reader and keyboard users; `?view=3d|gallery|list` keeps the choice. Frames hold the existing pen sketches as decoration only, with the chapter title and the opening words of its own history. `/story/:chapter_id` shows the chapter's photos with credits, history, culture, food notes (when present) and the source. See `docs/story-gallery.md`.
- Place detail shows photos with their credit line, or a pen sketch when there are none, plus the sourced story parts and the Last verified postmark.
- Colour tokens live in `src/design/tokens.ts` and `src/index.css`. `npm run contrast` rewrites `docs/contrast.md`, and a test fails if a used pair drops below WCAG AA.
- Fonts are self-hosted with @fontsource; nothing loads from a font CDN.
- **Offline and install:** a hand-written service worker (`frontend/scripts/sw/sw.js`, built into `dist/sw.js` by `scripts/build-sw.ts`, registered only in production builds) precaches the prerendered pages and hashed assets, keeps the last copy of four read-only GET API paths for up to 7 days, and never caches Ask, itinerary or parse-query requests. `manifest.webmanifest` makes the site installable. See [`docs/offline.md`](docs/offline.md).
- **Back button:** Ask and Describe your day keep their last finished answer in the tab's history entry (`src/lib/historyEntry.ts`), so Back restores it without a new API call.
- **Reports:** the Report and Send feedback links open one Google Form, pre-filled with the page or question (`src/config/reportForm.ts`); JamSphere sends nothing itself. Answers go to a Google Sheet, and an Apps Script (`scripts/google/weekly_report_digest.gs`, tested in CI) emails a weekly digest. See [`docs/reports.md`](docs/reports.md).
- Photos with text printed into the file (only `jamshedpur-hero.jpg`, the steel city) are cropped on display by `PRINTED_TEXT_CROP` in `src/lib/media.ts`, in the Gallery, the 3D frames and the chapter and place pages. The credit and licence stay visible and the file is never edited.

### End-to-end and screenshot tests
Playwright (`frontend/e2e/`, `frontend/playwright.config.ts`) runs locally, not in CI yet. It starts its own servers on separate ports, so a dev server on 5173 or 5000 is left alone: ai-service on 8050, core-api on 5050 (JSON data) behind Vite on 5180, a second core-api on 5051 pointed at a closed port (ai-service stopped) behind Vite on 5181, and production builds on 5182 (`csp`, `seo` projects) and 5183 (`offline` project, the only one with service workers allowed). You need Python with both services' requirements installed and Chromium for Playwright (`npx playwright install chromium` once, if it is not already on the machine).
```bash
cd frontend && npm run e2e                     # all 91 tests, about 6 minutes
cd frontend && npm run e2e -- -g "375px"       # only the phone screens
cd frontend && PYTHON=python3 npm run e2e      # if python is not on PATH as "python"
```
- `screens.e2e.ts` opens Home, Discover, a place page, Plan my day with a generated plan, Story in 3D, Gallery and List, and a chapter page, at 375px and 1280px. It writes full-page screenshots to `docs/screenshots/` and fails on serious or critical axe (WCAG 2.2 AA) violations, sideways scroll, any control under 44×44px, or console errors.
- `plan.e2e.ts` plans a day through the UI against core-api and ai-service. `plan-no-ai.e2e.ts` does the same with ai-service stopped and checks for "Basic ranking used (AI service unavailable)".
- The other files cover Ask (`ask`, `ask-no-ai`), Describe your day and voice, interest chips, the lunch stop, Why this stop (with and without ai-service), restoring the latest plan, Back-button history (`back`), report links, the Content Security Policy, prerendered pages without JavaScript (`seo`) and offline use (`offline`).

## Data
All place data lives in `services/core-api/data/places.json`. Each place carries `verification`, `last_verified` and `verified_source`. For a Spot-checked or Visited place, `verified_source` is the source it was checked against and the app labels it "Source"; for an Unverified place it is only where the details were first gathered, labelled "Details first gathered from". Run `python validate_places.py` before committing data changes.

Photos and stories are kept in two CSV files so `places.json` is never edited by hand. Rows whose `place_id` starts with `example-` are templates and are skipped. `validate_places.py` checks both files, and the API never serves a row that fails:
- `data/place_media.csv`: `place_id, file, caption, credit, license, source_url`. `credit` and `license` are required. `file` is a path under `frontend/public/media/` or a full URL.
- `data/place_stories.csv`: `place_id, history, culture, food_notes, source_url, source_note`. One row per place, with `source_url` and `source_note` required. Write only what the source says and leave a column empty otherwise.

To spot-check places by hand (from `services/core-api`):
1. `python scripts/spotcheck_export.py --limit 30` writes `data/spotcheck.csv` (iconic places first). Open it in Excel and use `maps_link` to compare each row.
2. Fix only wrong cells. Hours are `06:00-12:00, 16:00-20:00` or `closed`; `n/a` marks exterior-only and event-based places. Set `checked` to `yes` and fill `my_source`.
3. `python scripts/spotcheck_import.py data/spotcheck.csv` imports checked rows as `spot-checked`. It refuses to write if any cell is invalid or validation fails, and keeps `data/places.json.bak`.

## Places API (core-api)
`GET /api/places` returns `{count, total, limit, offset, places}`. All filters combine with AND, unknown params are ignored, and a bad value returns 400.

| Param | Meaning |
|---|---|
| `category` | exact category, e.g. `food` |
| `area` | case-insensitive substring of the area |
| `kid_friendly`, `senior_friendly` | `true` or `false` |
| `max_fee` | whole rupees, >= 0. **Places with an unknown fee (`entry_fee_inr: null`) are excluded**, since they cannot be shown to fit |
| `season` | month (`jan`..`dec`) that must be in `best_season` |
| `exclude_avoid_season` | `true` drops places whose `avoid_season` has `season`, else the month of `open_at`, else the current IST month |
| `open_at` | ISO datetime, read as IST (+05:30) if it has no offset. Keeps places with a slot where `start <= time < end` that day. A slot ending at or before its start crosses midnight into the next day. An empty slot list or a `closed_days` entry means closed |
| `include_irregular` | with `open_at`, `true` keeps `exterior_only` and `event_based` places, which are otherwise excluded |
| `q` | case-insensitive keywords over name, area, tags, category and aliases (not description). Every word must start a word of the place, so `dim` finds Dimna; a trailing plural `s` is ignored, so `lakes` finds lake |
| `verification` | `unverified`, `spot-checked` or `visited` |
| `limit`, `offset` | paging; `limit` 1-100 (default 50), `offset` >= 0 |

Every place in both endpoints also carries `photos` (a list, empty when none) and `story` (`{history, culture, food_notes, source_url, source_note}` or `null`), merged from the CSVs below.

`GET /api/site-photos` returns `{count, photos: [{id, file, caption, credit, license, source_url}]}` for the `SITE_PHOTO_IDS` rows of `data/place_media.csv`, in CSV order; rows missing a file, credit or licence are not served. Read-only; site photos are never attached to a place.

`POST /api/parse-query` with `{"text": "..."}` reads a visitor's sentence (English, Hindi, Hinglish) into planner form fields with rule-based matching, no LLM: what it understood as chips, what the visitor said no to, and the words it skipped. Never logged or stored; 10/min per IP; first 300 characters. The Plan page's "Describe your day" box uses it and only fills the form. Visitors can also speak (English or Hindi) through the browser's own speech recognition; the transcript goes through the same parser. See `docs/query-parser.md`.

`POST /api/ask` with `{"question": "..."}` (English, Hindi, Hinglish; at most 200 characters; 6/min per IP; never logged or stored) answers only from the hand-checked notes in `data/local_notes.csv`: the matching note as written, its sources, its checked date and a caution when it can change, or exactly "I don't have a note on that." Retrieval runs in core-api, so it works with ai-service down: word matching first (TF-IDF weights over the notes, `chat/retrieve.py`), then, only when that finds nothing and `EMBEDDINGS_ENABLED` is true, bge-m3 embeddings from Cloudflare Workers AI compared with `data/note_vectors.json` (`chat/semantic.py`); optional AI wording (`LLM_ENABLED`) sees only the note, never the question. The `/ask` page uses it. See `docs/ask.md`.

`GET /api/interests` returns `{count, interests: [{id, label, places}]}`: the planner's interest words (`ranking/interests.py`, the only list) with how many places each matches by tags, category or description, the fields both rankers read, with the same plural rule. `event_based` places are not counted, as the rankers skip them; words with no places are left out. Sorted by `places`, then `label`. Computed once and kept in memory. Any query parameter is a 400 `invalid_parameter`; the usual 120/min limit applies.

`GET /api/story` returns `{count, chapters}` from `data/story_chapters.csv` (`chapter_id, title, history, culture, food_notes, source_url, source_note`; empty cells are `null`, rows without a title or source are skipped). `GET /api/story/<chapter_id>` returns one chapter or 404. Both are read-only. Each chapter also has `photos: [{place_id, order, photo}]` from `data/story_chapter_media.csv` (`chapter_id, place_id, order`), with `photo` read from `place_media.csv` (`null` when that row is missing).

`GET /api/places/<id>` returns one place or 404. Every error has the shape `{"error": {"code": "...", "message": "..."}}`. Data access goes through `places/repository.py` (`list`, `get`), so storage can change without touching the routes. See Storage backends below.

### Examples
Start core-api (`docker compose up --build`, or `cd services/core-api && python app.py`), then:

```bash
# category: 24 nature places
curl "http://localhost:5000/api/places?category=nature"
# area: substring, case-insensitive
curl "http://localhost:5000/api/places?area=bistupur"
# kid_friendly / senior_friendly
curl "http://localhost:5000/api/places?kid_friendly=true"
curl "http://localhost:5000/api/places?senior_friendly=true"
# max_fee: free places only (unknown fees excluded)
curl "http://localhost:5000/api/places?max_fee=0"
# season: good in December
curl "http://localhost:5000/api/places?season=dec"
# exclude_avoid_season: drop places to avoid in June (monsoon)
curl "http://localhost:5000/api/places?season=jun&exclude_avoid_season=true"
# open_at: open at 7am IST on 20 Dec 2026
curl "http://localhost:5000/api/places?open_at=2026-12-20T07:00"
# include_irregular: also keep exterior_only and event_based places
curl "http://localhost:5000/api/places?open_at=2026-12-20T07:00&include_irregular=true"
# q: keyword search on name, area, tags, category and aliases
curl "http://localhost:5000/api/places?q=lake"
# verification
curl "http://localhost:5000/api/places?verification=spot-checked"
# limit / offset: page 3 of 5
curl "http://localhost:5000/api/places?limit=5&offset=10"
# one place, and a 404
curl "http://localhost:5000/api/places/hudco-lake-park"
curl "http://localhost:5000/api/places/not-a-place"
# bad value -> 400 {"error": {"code": "invalid_parameter", ...}}
curl "http://localhost:5000/api/places?max_fee=-1"
```

Combined: free, spot-checked food in Bistupur that is open at 7:30pm on a Sunday, first 3 results:

```bash
curl "http://localhost:5000/api/places?category=food&area=bistupur&open_at=2026-12-20T19:30&max_fee=0&verification=spot-checked&limit=3"
```

## Travel API (core-api)
Travel is zone to zone, not place to place. `data/travel_matrix.csv` holds 66 pairs between 12 zones; `data/area_zone_map.csv` puts every place `area` in one zone (`confidence` is `sure` or `guess`, guesses listed first). Both load at startup and fail loudly on a malformed row, an unknown zone or a missing pair. The matrix is symmetric. Fares like `Not available` or `Not direct` become `null`, and a bracketed note such as `(via Sakchi)` is kept as `note`. Travel inside one zone uses `SAME_ZONE_*` in `travel/config.py` (10 min, ₹0–100 short auto hop, a rough estimated range). Every entry carries `verification` (`sourced` or `estimated`) and a note that times and fares are approximate. Each zone in `GET /api/zones` has a `centre`: the average position of its places, used only for the map's start and end markers ("approx. centre of …"), and null when a zone has no places. Itinerary stops carry the place's `lat` and `lng`, copied after planning.

```bash
curl "http://localhost:5000/api/zones"
curl "http://localhost:5000/api/travel?from_zone=Sonari&to_zone=Dalma%20Hills"
# missing parameter -> 400 missing_parameter; unknown zone -> 404 zone_not_found
```

If you edit `area_zone_map.csv` in Excel, save as CSV UTF-8 and use zone names exactly as in `travel_matrix.csv`.

## Day planner (core-api)
`planner.plan(candidates, constraints, matrix)` builds a timed day plan from ranked places: exact search over the best 8, opening hours and split shifts respected, waits of up to 30 minutes between stops, any wait before the first stop (returned as `suggested_departure`), a lunch stop on days longer than six hours, and a return leg to the start zone. Each leg has a mode, a mode_reason, time and fare ranges, and verification. See `docs/optimizer.md`.

## Itinerary API (core-api)
`POST /api/itinerary` runs the whole pipeline: hard filters (excluded ids, event-based places, kids, seniors, season to avoid), then the recommender in ai-service (keyword baseline if it is down or misbehaves), then the optimizer over the top 20 ranked places.

| field | required | meaning |
|---|---|---|
| `date` | yes | `YYYY-MM-DD`, today or later in India time (a past day is a 400; a shared plan with `place_ids` keeps its day); sets the weekday for opening hours and the month for `avoid_season` |
| `start_time`, `end_time` | yes | `HH:MM`, end after start |
| `start_zone` | yes | a zone from `GET /api/zones`; the trip starts and ends here |
| `group` | yes | one or more of `kids`, `seniors`, `couple`, `friends`, `solo` |
| `interests` | yes | non-empty list, for example `["heritage", "food"]` |
| `exclude_ids` | no | place ids to leave out, at most 200 |
| `max_stops` | no | 1-8, default 6 |
| `place_ids` | no | a shared plan: 1-30 unique ids timed in this order with no ranking (`interests` may then be empty). Unknown ids are left out and counted in `notes`; `source` is `shared` |

Any other field is refused (`unknown_field`). Strings are capped at 80 characters, interests at 20 items, and bodies at 16 KB (413 `body_too_large`). Over the rate limit (120 requests a minute per IP, 20 a minute for this endpoint) the answer is 429 `rate_limited` with `Retry-After`. See `docs/security.md`.

The response has `itinerary` (stops, legs, `suggested_departure`, `finish`, `total_fare_inr`), `dropped` (each ranked place that did not make it, with a reason), `filtered_counts` (places removed by hard rules, counted by reason, not listed), `source` (`recommender`, `baseline` or `shared`) with `fallback_reason`, `note` (times are approximate), `notes`, and `verification_mix` (how many stops are unverified, spot-checked or visited). Every stop carries its `verification` and `last_verified`, and `kind`: `visit`, or `lunch` for the lunch stop that a day longer than six hours gets (start between 12:30 and 14:00, at least 45 minutes; not counted in `max_stops`). Lunch is a food place from the ranked list when one fits, else a free slot with `id`, `lat`, `lng` and `verification` null and `name` "Lunch break"; its leg has `mode` `none`, so `legs` still has one more entry than `stops`. Clients that ignore `kind` keep working; shared links (`place_ids`) made before lunch existed are re-timed and get lunch the same way. See `docs/optimizer.md`. Bad input returns 400 `{"error": {"code": "invalid_parameter" | "missing_parameter" | "invalid_body", "message": ...}}`.

```bash
curl -X POST "http://localhost:5000/api/itinerary" -H "Content-Type: application/json" -d '{"date": "2026-12-19", "start_time": "09:00", "end_time": "18:00", "start_zone": "Tatanagar Station", "group": ["couple"], "interests": ["heritage", "food"], "max_stops": 5}'
```

## Storage backends (core-api)
Places are read through a repository chosen by `DATA_BACKEND`: `json` (default, reads `data/places.json`, used by CI and tests) or `mysql`. API responses are byte-identical in both; `tests/test_mysql_storage.py` checks every list filter and every place id.

Run with MySQL using docker compose:
```bash
cp .env.example .env            # then set MYSQL_PASSWORD and MYSQL_ROOT_PASSWORD
docker compose up --build -d    # starts mysql (data kept in the mysql-data volume)
docker compose exec core-api python seed_places.py
DATA_BACKEND=mysql docker compose up -d core-api
curl localhost:5000/api/places/jubilee-park
```
`seed_places.py` runs `validate_places` first and writes nothing if there is any error. It is safe to re-run: places are matched by `id` and updated in one transaction, so nothing is duplicated. Rows whose id has left `places.json` are kept and listed as a warning, not deleted; while they remain, the mysql backend still serves them. Re-seed after every change to `places.json`, since the mysql backend does not read the file.

To also run the storage tests against real MySQL, point `MYSQL_TEST_URL` at a spare database (the tests drop and recreate its `places` table):
```bash
cd services/core-api && MYSQL_TEST_URL="mysql+pymysql://user:pass@127.0.0.1:3306/jamsphere_test?charset=utf8mb4" python -m pytest -q tests/test_mysql_storage.py
```

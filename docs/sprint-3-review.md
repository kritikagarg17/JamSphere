# Sprint 3 review: Face

Closed 2026-12-17. Goal: it looks distinct at 375px and 1280px, and a stranger can plan a day without help. **Mostly met.** 4 of the 15 deviations found in the review are now fixed (items 9, 11, 12 and 13). Every screen has a Playwright screenshot at both widths in `docs/screenshots/`, passes axe with no violations of any severity, has no sideways scroll at 375px, and has no control under 44px. A visitor can plan a day through the UI, with or without ai-service. The "stranger can plan a day" half is untested with real people; that is S6-4. The open deviations from the brief are listed below.

## What shipped
| Story | What | PR |
|---|---|---|
| S3-1 | Design tokens, fonts, shell, pill nav and phone tab bar, postmark, sketches, chips, badges | [#10](https://github.com/kritikagarg17/jamsphere/pull/10) |
| S3-2 | Discover (featured stack, Best right now, category chips, list) and place detail with photos and sources | [#11](https://github.com/kritikagarg17/jamsphere/pull/11), [#26](https://github.com/kritikagarg17/jamsphere/pull/26) |
| S3-3 | Plan my day: form rail and bottom sheet, timeline with legs and fares, journey bar, saved plans, trip ideas, session keep | [#12](https://github.com/kritikagarg17/jamsphere/pull/12), [#14](https://github.com/kritikagarg17/jamsphere/pull/14), [#22](https://github.com/kritikagarg17/jamsphere/pull/22), [#23](https://github.com/kritikagarg17/jamsphere/pull/23) |
| S3-4 | react-leaflet maps: plan route, Discover map, place map, gestures, Use my location, tile provider from env | [#19](https://github.com/kritikagarg17/jamsphere/pull/19), [#20](https://github.com/kritikagarg17/jamsphere/pull/20), [#21](https://github.com/kritikagarg17/jamsphere/pull/21), [#24](https://github.com/kritikagarg17/jamsphere/pull/24), [#25](https://github.com/kritikagarg17/jamsphere/pull/25) |
| S3-5 | Playwright screenshot review, axe, tap-target and overflow checks, two end-to-end planner tests, this review | [#32](https://github.com/kritikagarg17/jamsphere/pull/32) |
| S3-6 | Jamshedpur Story: framed gallery, list, 3D corridor, chapter pages, `GET /api/story` | [#27](https://github.com/kritikagarg17/jamsphere/pull/27), [#28](https://github.com/kritikagarg17/jamsphere/pull/28), [#29](https://github.com/kritikagarg17/jamsphere/pull/29) |
| S3-7 | Search and sourced place stories, chapters and photo metadata | [#11](https://github.com/kritikagarg17/jamsphere/pull/11), [#15](https://github.com/kritikagarg17/jamsphere/pull/15)–[#18](https://github.com/kritikagarg17/jamsphere/pull/18) |
| S3-8 | Home v2: postcard hero with the steel city banner, mood stamps, moving navigation | [#30](https://github.com/kritikagarg17/jamsphere/pull/30), [#31](https://github.com/kritikagarg17/jamsphere/pull/31) |

Not done, carried to Sprint 4: the lunch food stop and `GET /api/interests` (the planner chips are still a hardcoded list).

## Tests
- Frontend unit (Vitest): **251 pass**, in 16 files.
- Frontend end-to-end (Playwright, `npm run e2e`, local only): **18 pass**. That is 8 screens × 2 widths (screenshot, axe, overflow, 44px targets, no console errors), plus a full-stack plan through the UI, plus the same plan with ai-service stopped, which shows "Basic ranking used (AI service unavailable)".
- core-api: **818 pass, 5 skip** (the MySQL tests, which need `MYSQL_TEST_URL`). ai-service: **28 pass**.
- Lint (oxlint), typecheck (`tsc -b`, now including `e2e/`) and build are clean.

## Fixed in this review
- The steel city photo has "JAMSHEDPUR STEELCITY" printed on it, and the 3D frames, Gallery and chapter page showed it cut off at the edge. That photo alone now has a display crop: the upper 78% is shown (`PRINTED_TEXT_CROP` in `src/lib/media.ts`), the file is unchanged, and the credit and licence stay visible.
- axe, serious: the Gallery plaque links had a name ("title") that did not match their visible text. The title is now the link, stretched over the plaque.
- Tap targets: the Discover "All" chip (43px wide), the map zoom buttons (30px), the plan pins (32px) and the timeline place links (22px tall) are now 44px. The pins look the same: the visible pin stays 32px inside a 44px hit area.
- At 375px the map's "Click the map, then scroll to zoom" hint ran under the zoom buttons.

## Deviations from the brief (11 open, 4 fixed)
1. **Home layout is not ref-1.** ref-1 is a split screen: a full-height aerial on the left and the paper panel on the right. Home v2 uses a wide banner with the panel overlapping it. On phones the brief asks for the photo at about 45vh; the banner is about 105px tall at 375px.
2. **No pen-and-ink sketch on the Home panel.** ref-1 has the steel works and roundabout drawing on the paper. Sketches only appear as stand-ins where a photo is missing.
3. **Home photo.** The brief wants a golden-hour aerial. The hero is the 960px night photo of the steel works, which is soft at 1280px.
4. **Plan, phones:** the brief says map first, then timeline. The map is above the timeline, but the summary, New plan and Trip ideas come before it.
5. **Trip ideas are text buttons.** ref-2 shows them as photo cards.
6. **Pin labels show only on zoom, hover or focus.** ref-2 shows every pin labelled. This keeps the city cluster readable, but the default view has numbers only.
7. **No "why this stop" line.** The brief asks for a one-line reason per stop; the timeline only gives reasons for travel legs. This needs S4-1.
8. **No report button on place pages.** That is S5-2; the `report` flag is off.
9. ~~**Source blocks are hard to read.**~~ **Fixed.** Story sources are now a "Sources" list of short labelled links, one per URL: the publisher (Tata Steel, Avenue Mail) or "Wikipedia:" plus the article title. The raw note is no longer shown, and each link is 44px tall (`src/lib/sources.ts`).
10. **Discover's first screen looks like Home's.** Both use the same featured stack and card. The brief says to vary layouts.
11. ~~**Chapter page at 1280px.**~~ **Fixed.** The photos now use the full page width, one to three to a row from md up, each shown whole; the text keeps its reading column. Phones keep the sideways strip.
12. ~~**3D plaques are too small to read at the starting distance.**~~ **Fixed.** Plaques are now the frame's full width (1.72 instead of 1.1) with type about 1.5 times larger, so the nearest title reads from the starting view.
13. ~~**The map hint wraps to two lines**~~ **Fixed.** The hint is now "Click, then scroll to zoom" on one line, and it clears the zoom buttons at 375px.
14. **Best right now goes thin at night.** After about 21:00 IST it shows one place, so the row looks empty. A "Best tomorrow morning" fallback would fit the human-voice copy.
15. **No Ask JamSphere screen yet.** That is S4-4.

## Honest limits
- **Unverified data.** 97 of 131 places are Unverified, 34 are Spot-checked and none are Visited. The badge shows on every card, stop and place page, and plans warn when stops are unverified, but the hours and fees of those places are unconfirmed.
- **Travel times and fares are approximate.** They come from a 12-zone matrix: most pairs are straight-line estimates times a road factor, with no traffic. The plan uses the high end of each range.
- **Routes are straight lines** between stops (dotted, labelled "approximate route"), not roads.
- **Map tiles.** The default is OpenStreetMap's public tile server. Its usage policy allows a light demo but not real traffic, and it can block the site without notice. A keyed provider such as MapTiler is wired up through env settings. MapTiler's terms require the credit "© MapTiler © OpenStreetMap contributors" and, on free accounts, the MapTiler logo linking to maptiler.com; both are shown when the variables are set (`docs/map.md`).
- **The steel city photo is 960px wide,** so the Home banner is soft on large screens, and its printed title has to be cropped on display.
- **Sketches stand in where no photo exists.** Most places have no photo, and the pen sketch is labelled as decoration, not as the place.
- **3D needs WebGL2.** Without it, or if the context is lost, Story falls back to the 2D gallery with a note; under reduced motion it opens as a list. The corridor was checked in headless Chromium (software WebGL), not on low-end phones.
- **End-to-end tests are local only.** They need Python and both services running, so they are not in CI yet.

## Before deploying
- [ ] A separate MapTiler key for production, restricted to the live domain under Allowed HTTP origins, **without** `localhost`. Keep the development key apart.
- [ ] `VITE_` variables (tile URL, size, attribution, logo, API base) are build-time settings: set them in the host's build environment and rebuild after any change. They end up in public JavaScript, so never put a secret in one.
- [ ] CI is green on `main`.

## What Sprint 4 needs from the developer (YOU)
1. **The LLM choice and key.** `.env.example` has `GEMINI_API_KEY`. Confirm the provider and a monthly spend cap, and put the key only in `.env` and the host's settings.
2. **Curated local notes for RAG (S4-4):** transport (autos, shared routes, station), seasons and festivals, and practical tips. Each note needs a source and date.
3. **Spot-check more places,** starting with the 10 unverified iconic places that show up in nearly every first plan.
4. **A real golden-hour aerial of Jamshedpur,** at least 1920px wide and with a clear licence, to replace the 960px banner.
5. **Lunch habits for the carried food-stop story:** usual lunch times, and 5–10 default lunch places by zone.
6. **Decide on CI for the e2e tests:** a job that starts core-api and ai-service (about 1 minute), or keep them local.

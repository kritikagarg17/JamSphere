# Sprint 6 review: Proof

Goal: live link, real evaluation numbers, honest limitations section. **Partly met.** The live link and the honest limits are in the README (PR 63); real numbers exist for speed, the Ask eval and the lie harnesses. **Visitor testing (S6-4) is not yet done**, so there are no real-visitor numbers. S6-2 (keyword vs recommender evaluation) was dropped for v1.0.0; see `docs/backlog.md`. Facts below come only from merged PRs 62 to 69. After this PR the repo is tagged v1.0.0.

## What shipped
| Story | What | PR |
|---|---|---|
| S6-1 Scenarios | Four visitor scenarios run against the real core-api and ai-service, exact inputs and API output, "Problems seen" list, stdlib rerun script | [#62](https://github.com/kritikagarg17/jamsphere/pull/62) |
| S6-5 README | Two-minute top section: pitch, live link, What it does, How the AI parts work, Honest numbers, Limits, Mermaid architecture; stale developer lines fixed | [#63](https://github.com/kritikagarg17/jamsphere/pull/63) |
| Description figures | Unsourced figures and record claims removed or softened in 55 descriptions; `test_description_figures.py` fails on a new unsourced figure | [#64](https://github.com/kritikagarg17/jamsphere/pull/64) |
| Home WebP | Sized WebP with JPG fallback for four Home photos (hero unchanged), footer screenshots in `screens.e2e.ts`, offline place-page test race fixed | [#65](https://github.com/kritikagarg17/jamsphere/pull/65) |
| Zoo note | Two verified location sentences in note n08 (official zoo site, checked 20 Dec 2026); "Where is the zoo?" now answers | [#66](https://github.com/kritikagarg17/jamsphere/pull/66) |
| Sprint 5 leftovers | `GET /api/story` cached offline; past dates refused in India time (form and 400 from core-api); Plan my day and Try again on plan links, each with a Playwright test | [#67](https://github.com/kritikagarg17/jamsphere/pull/67) |
| Background picture | Dotted Jubilee Park picture behind every page (CC BY-SA 4.0, credited), loaded after the load event, paper backing where contrast needs it, `docs/contrast.md` section with a test | [#68](https://github.com/kritikagarg17/jamsphere/pull/68) |
| Story chapters offline | `GET /api/story/<id>` cached; chapter page falls back to the cached list; "This chapter needs a connection" when nothing is cached | [#69](https://github.com/kritikagarg17/jamsphere/pull/69) |

## Measured
- **PageSpeed Insights (mobile)**, measured by the owner after PR 65 (Performance / Accessibility / Best Practices / SEO):
  - Home: 99 / 100 / 100 / 100.
  - Plan: 98 / 100 / 96 / 100. Best Practices 96 is accepted: the cause is map tiles at 1x on high-density screens, and sharper tiles would double tile requests against the free MapTiler quota (PR 65).
- **Home WebP (PR 65)**, bytes: city view 417,965 to 11,992 (1x); Jubilee Park thumb 254,618 to 4,394; Keenan thumb 247,286 to 3,524; sunset teaser 224,946 to 41,228.
- **Ask (PR 66), words only:** frozen half recall 68.4%, false answers 1.3%, unchanged. Hybrid not re-measured (no keys in the container).
- **Harnesses (PR 66):** 382/382 plan lies and 325/325 chat lies caught.

## Tests (at PR 69, rerun for this review)
- Frontend unit (Vitest): **543 pass**. Playwright at 375px and 1280px: all projects passed in PR 68; PR 69 adds a chapter-offline test from the 3D, gallery and list views.
- core-api: **1606 pass, 13 skip**. ai-service: **105 pass**. Digest (node): **31 pass**.
- Lint (one existing warning in `Timeline.tsx`), typecheck, build and the place validator are clean.
- Flake fixed: the offline place-page check failed 2 of 5 runs, then passed 6 of 6 after waiting for the place's API answer (PR 65).

## Honest limits
- **No visitor testing yet.** The kit is ready (`docs/user-testing.md`, PR 60); no tester has used it.
- The Ask eval questions were written by Claude Code and the frozen half was partly seen while tuning; hybrid numbers predate PR 50.
- 97 of 131 places are still unverified; scenario plans are mostly unverified stops (PR 62).
- Planner problems from the scenarios are listed, not fixed: unused time with places dropped, lunch break counting as a stop, ₹0 same-zone fares, no end buffer (`docs/backlog.md`).
- Surya Mandir "Thousands gather here during Chhath Puja" has no source and is allowlisted as open (PR 64).
- "Which animals can I see?" no longer lists n08 as a second note (0.059 against the 0.060 cut-off); not tuned, per the stopping rule (PR 66).
- The time form cannot enter 24:00. "Is Jubilee Park free?" still lacks a verified entry line.

## What comes next from the developer (YOU)
1. Run the user tests in `docs/user-testing.md` and fill the result templates.
2. Write the third fresh set of Ask questions, unseen before scoring.
3. Decide on the open Surya Mandir line and a verified Jubilee Park entry line.

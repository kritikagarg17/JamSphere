# Sprint 5 review: Trust and PWA

Goal: a saved itinerary opens in airplane mode. **Met.** The Playwright `offline` project opens a saved plan offline at 375px and 1280px (PR 58). S5-1, S5-2, S5-3, S5-5 and S5-6 were not built this sprint; the sprint went to speed, offline use, visitor reports through a Google Form, Ask fixes found in live use, and a user testing kit. Facts below come only from merged PRs 52 to 60.

## What shipped
| Story | What | PR |
|---|---|---|
| Home speed | Hero found from build data and preloaded, credit line reserves its space, every page but Home is a lazy route chunk, long caching for hashed assets | [#52](https://github.com/kritikagarg17/jamsphere/pull/52) |
| Report links | One Google Form, pre-filled, linked under Ask answers, on place pages and in the footer; no request, no stored state | [#53](https://github.com/kritikagarg17/jamsphere/pull/53) |
| Reports process | Weekly Apps Script digest by email, `reports_to_cases.py`, `reports-private/` git-ignored, runbook in `docs/reports.md`, `report-digest` CI job | [#54](https://github.com/kritikagarg17/jamsphere/pull/54) |
| Ask browse intent | "places in bistupur" and similar get Discover and Plan my day links instead of an unrelated note | [#55](https://github.com/kritikagarg17/jamsphere/pull/55) |
| Digest headers | Header matching ignores case, spaces, curly quotes and trailing punctuation, after the first real run failed on titles without a question mark | [#56](https://github.com/kritikagarg17/jamsphere/pull/56) |
| Back button | Ask and Describe your day keep their last finished answer in the tab's history entry; restore makes no API call | [#57](https://github.com/kritikagarg17/jamsphere/pull/57) |
| S5-4 Offline | Hand-written service worker, precached pages, network-first for four read-only GET paths, Reload notice for updates, offline banner, new manifest icons and favicon, kill switch | [#58](https://github.com/kritikagarg17/jamsphere/pull/58) |
| Header emblem | `logo-emblem.svg` replaces the inline badge at 32×32; header height unchanged | [#59](https://github.com/kritikagarg17/jamsphere/pull/59) |
| User testing kit | 8 tasks, coverage table, targets set before testing, SUS, empty result templates | [#60](https://github.com/kritikagarg17/jamsphere/pull/60) |

## Measured
- **Home speed (PR 52)**, local production build, 4x CPU, slow 4G, API delayed 1.5 s, 3 runs: LCP 2.76 to 3.24 s before, 0.88 to 0.94 s after. CLS 0.153 before, 0 after (0.009 with fonts delayed 2.5 s). Main JS 197.0 KB gzip before, 160.3 KB after.
- **Offline (PR 58)**, local: about 2.5 MB in Cache Storage after a normal visit. A repeat visit to Home transfers about 10 KB with the worker, about 880 KB without.
- **Home and Plan scores**, measured by the owner with PageSpeed Insights (mobile) after PR 52:
  - Home: Performance 99, Accessibility 100, Best Practices 100, SEO 100; LCP 2.0 s, CLS 0.023, TBT 10 ms. Before PR 52: Performance 81, LCP 4.0 s, CLS 0.153.
  - Plan: Performance 99, Accessibility 100, Best Practices 96, SEO 100.
- **Ask (PR 55), word matching only:** frozen half recall 68.4% and false answers 1.3%, unchanged. Live set 20/20. Liar harness 325/325 with 0 false rejections.

## Tests (at PR 60)
- Frontend unit (Vitest): **529 pass**. Playwright: **91 pass**, including the `offline` project and `back.e2e.ts` at 375px and 1280px.
- core-api: **1595 pass, 13 skip**. ai-service: **105 pass**. Digest (node): **31 pass**.
- Lint, typecheck, build and the place validator are clean.
- Flakes fixed: the Ask e2e tests now wait out a 429's Retry-After (PRs 53 and 57).

## Honest limits
- The Google side of the digest (authorization, time trigger, real email, real Sheet) runs only inside Google and is checked by hand (`docs/reports.md` part B).
- Reports go to Google Forms, not to JamSphere. There is no one-tap in-app report and no admin page.
- The Story 3D chunk (about 0.5 MB) is precached, which makes the first download larger on weak connections.
- Story chapters do not open offline; they come from the server and are not cached.
- No automated test opens a saved plan's link on a device without the plan, or a share link while the server is unreachable.
- Ask: "Is Jubilee Park free?" returns the Jubilee Park note, which does not say whether entry is free.
- The planner accepts past dates, and the time form cannot enter 24:00.

## What Sprint 6 needs from the developer (YOU)
1. Run the user tests in `docs/user-testing.md` with 5 to 8 testers and fill the result templates.
2. A verified Jubilee Park entry line from an official source you choose.
3. Decide whether the Story 3D chunk stays precached.

# Security review

First review on branch `feat/saved-plans-security`, December 2026; re-verified and extended on `feat/security-audit` (see "Audit follow-up" below). It covers the 30 categories of the *Ultimate Vibe Coding Security Audit Guide*, checked against this code and nothing else. JamSphere has no accounts, logins, payments, cookies or file uploads to the server. Many categories have nothing to attack yet, and the table says so instead of calling them secure.

**Status:** Fixed (changed on this branch, with a test), Already safe (checked, no change needed), Not applicable (the feature does not exist), Unverified (not tested end to end).

**Tests referred to below:**
- `core-api`: `services/core-api/tests/test_security.py`
- `ai-service`: `services/ai-service/tests/test_security.py`
- `fe`: `frontend/src/savedPlans.test.tsx`
- `csp-e2e`: `frontend/e2e/csp.e2e.ts`, run against the production build served with `public/_headers`

| # | Category | Status | Evidence | Remaining risk |
|---|---|---|---|---|
| 1 | Broken Access Control | Fixed | Every core-api endpoint is a public read, or `POST /api/itinerary`, which stores nothing. ai-service is reachable on a public URL (Render free tier), so `/recommend` now needs the shared `AI_SERVICE_TOKEN`, checked with a constant-time compare before the body is read; core-api sends it, and a missing or wrong token gives a plan with the basic ranking (`ai-service` `test_recommend_needs_the_service_token`, `test_token_is_checked_before_the_body_is_parsed`; `core-api` `test_refused_token_falls_back_to_baseline`). | The admin page (S5-5) and visitor reports (S5-2) will need authentication. The token must be set by hand on Render and rotated by hand. |
| 2 | IDOR / BOLA | Not applicable | The server holds no per-user objects. Saved plans live only in the visitor's own localStorage, keyed by a random id. | Same as #1 once reports and admin exist. |
| 3 | Exposed API keys | Already safe | Scanned tracked files, all 137 commits and the built bundle for AWS, Google, Anthropic, OpenAI, GitHub, Slack and private-key patterns, and for non-empty `*_API_KEY` values. Nothing found. The only key-like values are the `.env.example` placeholders. Values were never printed. `.env` and `.env.local` are git-ignored. | The MapTiler key is public by design: `VITE_` values ship in the bundle. Restrict it to the live domain (`docs/deploy.md`). The AI keys must stay server-side when Sprint 4 adds the LLM. |
| 4 | Price manipulation | Fixed | Share links and plan files carry only place ids, order, times, group and interests, never fares or fees (`fe`: "carries no names, fares or text"). Opening one re-times it through `POST /api/itinerary` (`place_ids`), so every fare shown comes from the server's travel matrix (`core-api`: `test_shared_plan_keeps_order_and_is_retimed_by_the_server`). | A visitor can edit their own localStorage and change what their own saved plan shows. That affects only them, and nothing is charged. |
| 5 | Negative quantity | Fixed | Already-safe lower bounds (`max_stops` ≥ 1, `max_fee` ≥ 0, `offset` ≥ 0) now have upper bounds too: `max_fee` ≤ 100 000, `offset` ≤ 100 000, lists capped (`core-api`: `test_numbers_are_bounded`, `test_oversized_or_mistyped_fields_are_400`). Stored and shared numbers are range-checked in `planSchema.ts`. | None known. |
| 6 | Fake payment | Not applicable | No payments (out of scope, CLAUDE.md). | None. |
| 7 | Coupon abuse | Not applicable | No coupons or discounts. | None. |
| 8 | Privilege escalation | Not applicable | No roles. A body with `is_admin` is refused as an unknown field (`core-api`: `test_unknown_body_field_is_refused`). | Review with the admin page (S5-5). |
| 9 | Authentication and OTP bypass | Not applicable | No login or OTP. | None until accounts exist (out of scope). |
| 10 | Prompt injection | Not applicable | No LLM is called today. ai-service ranks with TF-IDF and returns only ids it was given, and core-api rejects any id it did not send (`test_recommend_client.py`). | Sprint 4 adds LLM explanations and RAG chat. Explanations (off by default) send only each stop's name and template reason, never visitor text, and every rewrite is checked against the data, with invented places, numbers and verification claims rejected (`docs/ai-layer.md`). The chat must do the same. |
| 11 | XSS | Fixed | React renders all text as text, and there is no `dangerouslySetInnerHTML`. Leaflet HTML strings escape names (`pins.ts`) and attribution (`cleanAttribution`). Inline `style=` in map HTML was replaced by classes, so the CSP needs no `'unsafe-inline'`: `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`. Tests: `fe` "renders hostile text from the server as text"; `fe` share decoder rejects HTML in ids and interests; `csp-e2e` "blocks injected inline script" and "no CSP violations" on the plan, Discover, place, Story 3D and share pages. | `connect-src` no longer lists MapTiler (tiles and logo load as images). It now allows only `https://jamsphere-core-api.onrender.com` (plus `'self'`). |
| 12 | Malicious file upload | Fixed | The server accepts no uploads. Plan import is read in the browser only: file size ≤ 64 KB before reading, JSON parsed without prototype keys, format and version checked, then the share code goes through the same decoder as links (`fe`: plan files, `imports a plan file`, `refuses a file that is not a plan`). | Visitor photo upload ("Later") will need server-side type, size and content checks plus moderation. |
| 13 | Environment variable exposure | Already safe | Only five `VITE_MAP_*` names appear in the bundle (map settings, public by design). No source maps are published. Flask and FastAPI error bodies carry no config (`core-api`: `test_errors_carry_no_stack_trace`). | Anyone adding a `VITE_` variable makes it public. `.env.example` says so for the map key. |
| 14 | SQL / NoSQL injection | Already safe | The MySQL backend uses the SQLAlchemy ORM `select(Place)` with no raw SQL or string-built queries (`places/repository.py`). Filters run in Python over loaded rows. | None known. |
| 15 | JWT | Not applicable | No tokens are issued or accepted. | None. |
| 16 | Rate limit bypass and DoS | Fixed | Both services have an in-memory per-IP token bucket. core-api: 120 requests/min, plus 20/min for `POST /api/itinerary`, 10/min for `POST /api/parse-query` and 6/min for `POST /api/ask` (free text, never logged or stored). ai-service: 300/min on `/recommend`, 120/min on `/explain`, 60/min on `/chat/rewrite`. Over the limit returns 429 in the API error shape with `Retry-After`. Only the exact path `/health` is exempt; `/health/deps` is limited and asks ai-service at most once every 30 s. Tracked IPs are capped at 10 000. Body caps: 16 KB (core-api), 1 MB (ai-service, chunked bodies counted). `X-Forwarded-For` is trusted only for `TRUSTED_PROXY_HOPS` (0 locally, 1 on Render), reading the proxy-appended entry, never the first. Refused requests are logged. Tests: `core-api` and `ai-service` 429, per-IP, spoofed-header, cap and 413 tests, `test_health_deps_is_limited_but_health_is_not`, `test_health_deps_asks_ai_service_at_most_once_per_30_seconds`. | Counts are per worker process and reset on restart; today each service runs one process, but more workers or instances multiply the real limit. Whether Render adds exactly one `X-Forwarded-For` entry is unverified until deploy. Not a defence against network-level floods: that is Render's job. Shared NAT (a college Wi-Fi) shares one budget. |
| 17 | Row-level security | Not applicable | Single-tenant read-only place data. No per-user rows. | Revisit with visitor reports. |
| 18 | Predictable tokens | Fixed | Saved-plan ids used `Math.random`. They now use `crypto.getRandomValues` (`savedPlans.ts`). They are local only and grant nothing. The server issues no tokens. | None known. |
| 19 | CSRF | Already safe | There are no cookies or sessions, so a cross-site request carries no authority. `POST /api/itinerary` needs a JSON body, so a form post reads as no body and gets a 400. | Revisit if cookies or auth are added. |
| 20 | CORS | Already safe | Exact origins only, and a `*` refuses to start (`cors.py`, `tests/test_cors.py`). ai-service sends no CORS headers: browsers never call it. | `CORS_ORIGINS` must be set to the Pages origin on Render (`docs/deploy.md` checklist). |
| 21 | SSRF | Already safe | The only outbound server call goes to `AI_SERVICE_URL`, read from the environment and never from a request. No endpoint fetches a URL it is given. Tile and logo URLs come from build-time env and must be https (`mapTiles.ts`). | None known. |
| 22 | Session management | Not applicable | No sessions or cookies. The plan draft is local data, not a session. | None. |
| 23 | OAuth / SSO | Not applicable | Not used. | None. |
| 24 | Prototype pollution | Fixed | Every untrusted JSON (localStorage, share links, plan files, the share-page API response) is parsed by `parseJson`, which drops `__proto__`, `constructor` and `prototype` at every depth. Objects are then rebuilt from explicit field lists (`planSchema.ts`, `savedPlans.ts`, `share.ts`). Python bodies are plain dicts with allowlisted keys. Tests: `fe` "drops __proto__…", "rejects prototype key"; `core-api` `test_prototype_keys_are_just_unknown_fields`. | None known. |
| 25 | ReDoS | Fixed | Every regex was reviewed in both services and the frontend. All are linear, with no nested or overlapping quantifiers. Inputs are now length-capped before any pattern runs: query params ≤ 100 characters, ids ≤ 80–100, share code ≤ 4 000, names ≤ 500 before cleaning. | `travel/loader.py` `FARE_RE` has a `(.+)` group, but runs only on the repo's own CSV at startup. |
| 26 | WebSocket hijacking | Not applicable | No WebSockets. | None. |
| 27 | SSTI | Not applicable | No server-side templates. No `render_template`, Jinja, `eval` or `exec` in either service (checked with grep). | None. |
| 28 | Dependency vulnerabilities | Fixed | CI runs `npm audit --audit-level=high` and `pip-audit` on `requirements-dev.txt` for both services; `scripts/audit_gate.py` fails only on high or critical and fails closed when the report is missing. Python runtime requirements are exact pins, each at least 7 days old when pinned; pytest and httpx are in `requirements-dev.txt` and not in the images. npm direct dependencies are locked to versions at least 7 days old. Run on 17 Dec 2026: 0 findings (npm, core-api, ai-service). | **Unverified:** the gate's live GitHub Advisory lookup runs only in Actions. Python transitive dependencies (for example starlette, pydantic, numpy) are not pinned, and there is no hash checking. Findings of unknown severity warn without failing. |
| 29 | Mass assignment | Fixed | core-api refuses unknown body fields (`unknown_field`). ai-service uses `extra="forbid"` with length-bounded fields. Frontend storage keeps only listed fields. Unknown GET params are never read (documented, existing behaviour). Tests: `core-api` `test_unknown_body_field_is_refused`; `ai-service` `test_oversized_or_unknown_fields_are_422`. | None known. |
| 30 | Security misconfiguration | Fixed | `python app.py` needs `FLASK_DEBUG=1` for the debugger; production runs gunicorn. ai-service serves `/docs`, `/redoc` and `/openapi.json` only with `ENABLE_API_DOCS=1` (`test_api_docs_are_off_by_default`). Both APIs send `nosniff`; uvicorn sends no `Server` header. Both images run as an unprivileged user and exclude data working files and dumps. The site sends CSP, `X-Frame-Options: DENY`, `Strict-Transport-Security` and a `Permissions-Policy` that turns off unused features and allows only `geolocation=(self)` (Near me) and `microphone=(self)` (voice input on Describe your day), never for frames (`deployFiles.test.ts`). CI tokens are `contents: read`. MySQL binds to 127.0.0.1 in compose. | gunicorn still sends `Server: gunicorn` (accepted: removing it needs a config workaround). Compose publishes core-api and ai-service on all interfaces (local dev only). GitHub Actions are pinned by tag, not commit SHA (open). Live headers are unverified until deploy. |

## Audit follow-up (feat/security-audit, December 2026)

Every row above was re-checked against the code, and 14 more checks were added: built bundle and git history, API docs and debug routes, endpoint inventory and pagination, client IP handling, served headers, files in images, dependency hygiene, hidden instructions, external hosts, logging, runaway cost, dead code, privacy and untrusted input parsing.

**Fixed:**
- ai-service API docs are off unless `ENABLE_API_DOCS=1`.
- ai-service `/recommend` requires the shared `AI_SERVICE_TOKEN`.
- `/health/deps` is rate limited and cached for 30 s.
- Python requirements are exact pins with test tools split out; images run as non-root and exclude data working files.
- Request logging: core-api logs method, path (no query string), status and duration per request; both services log 4xx and 429. No bodies, headers, tokens or IP addresses are logged.
- npm direct dependencies are locked to versions at least 7 days old.
- `fallback_reason` in plan responses is a fixed code; details stay in the server log.
- Site headers: wider `Permissions-Policy`, HSTS, MapTiler removed from `connect-src`; ai-service sends `nosniff` and no `Server` header.
- Place responses no longer include the internal `notes` and `source_id` fields.
- A flaky core-api test (it depended on the rate limiter's timing) is fixed.

**Accepted or open remaining risks:**
- `connect-src` now allows only `https://jamsphere-core-api.onrender.com` (plus `'self'`); the `*.onrender.com` wildcard is gone.
- Rate-limit counts are per process; the trusted proxy hop count and the live headers are unverified until deploy.
- Python transitive dependencies are not pinned and there is no hash checking.
- GitHub Actions are pinned by tag, not commit SHA (open).
- `Server: gunicorn` is still sent.
- The service token is a single shared secret, set and rotated by hand on Render.

## SEO content (feat/seo-content, December 2026)

- **JSON-LD blocks** are inline `<script type="application/ld+json">` in the prerendered head. They are data blocks, not scripts, so browsers never run them and `script-src 'self'` needs no change. Every `<` in the JSON is written as `\u003c`, so text from the data can never close the tag (`scripts/seo/content.test.ts`). The blocks hold only names, areas, coordinates, URLs and the FAQ text: no hours, fees or verification claims.
- **Privacy page** (`/privacy`) states what is sent where. Its claims match this file: no IP addresses are logged, rate-limit counts live in memory, no cookies or analytics, saved plans stay in localStorage.
- **Delete all my saved plans** in My plans removes every `jamsphere.savedPlans*`, `jamsphere.planDraft*` and `jamsphere.planSession*` key from localStorage and sessionStorage, including the planner's latest plan, only after a confirm step (`src/content.test.tsx`). The map hint flag is not plan data and stays.
- **External links** on About and Privacy use `rel="noopener noreferrer"`. No email address is published anywhere.

## Voice input (feat/voice-search, December 2026)

- `Permissions-Policy` changes `microphone=()` to `microphone=(self)`: the microphone can be asked for by this site's own pages only, never by a frame (and `X-Frame-Options: DENY` plus `frame-ancestors 'none'` still block framing). Every other feature stays as before.
- No CSP change: the browser's speech service is reached by the browser itself, not by page scripts, so `connect-src` is unchanged.
- JamSphere never receives audio. The page gets text back from the browser and sends it to `POST /api/parse-query` exactly like typed words. Only the chosen language (`en-IN` or `hi-IN`) is stored, in `localStorage` key `jamsphere.voiceLang`.
- In Chrome and other Chromium browsers the audio goes to the browser vendor's speech service to be transcribed; that is stated on the Privacy page and in the About FAQ.

## Offline support (feat/offline, December 2026)

- **No CSP change.** The service worker is same-origin (`worker-src 'self' blob:` already allows it) and the manifest falls under `default-src 'self'`. Every security header in `_headers` is unchanged; `/sw.js` and `/manifest.webmanifest` only get `Cache-Control: no-cache`, so a fix or the kill switch (`docs/sw-kill.js`) reaches visitors on their next page load.
- **What the worker stores** (Cache Storage, this device only): the built pages and files, four read-only API answers (`/api/places`, `/api/places/<id>`, `/api/interests`, `/api/site-photos`, at most 7 days old) and up to 60 same-origin images. Only GET, only readable 200s. Never POST, Ask, plans, Describe your day or Discover searches. Stated on the Privacy page and in the About FAQ.
- **Cross-origin**: never intercepted, except the exact `VITE_API_BASE` origin read at build time, for those four GET paths. See `docs/offline.md`.

## How to re-check
```bash
cd services/core-api && python -m pytest -q tests/test_security.py
```
```bash
cd services/ai-service && python -m pytest -q tests/test_security.py
```
```bash
cd frontend && npx vitest run src/savedPlans.test.tsx src/lib/deployFiles.test.ts
```
```bash
cd frontend && npx playwright test --project csp --trace off
```

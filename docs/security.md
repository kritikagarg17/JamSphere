# Security review

Branch `feat/saved-plans-security`, December 2026. It covers the 30 categories of the *Ultimate Vibe Coding Security Audit Guide*, checked against this code and nothing else. JamSphere has no accounts, logins, payments, cookies or file uploads to the server. Many categories have nothing to attack yet, and the table says so instead of calling them secure.

**Status:** Fixed (changed on this branch, with a test), Already safe (checked, no change needed), Not applicable (the feature does not exist), Unverified (not tested end to end).

**Tests referred to below:**
- `core-api`: `services/core-api/tests/test_security.py`
- `ai-service`: `services/ai-service/tests/test_security.py`
- `fe`: `frontend/src/savedPlans.test.tsx`
- `csp-e2e`: `frontend/e2e/csp.e2e.ts`, run against the production build served with `public/_headers`

| # | Category | Status | Evidence | Remaining risk |
|---|---|---|---|---|
| 1 | Broken Access Control | Not applicable | No accounts, roles or private data on the server. Every endpoint is a public read, or `POST /api/itinerary`, which stores nothing. | The admin page (S5-5) and visitor reports (S5-2) will need authentication. Review again then. |
| 2 | IDOR / BOLA | Not applicable | The server holds no per-user objects. Saved plans live only in the visitor's own localStorage, keyed by a random id. | Same as #1 once reports and admin exist. |
| 3 | Exposed API keys | Already safe | Scanned tracked files, all 137 commits and the built bundle for AWS, Google, Anthropic, OpenAI, GitHub, Slack and private-key patterns, and for non-empty `*_API_KEY` values. Nothing found. The only key-like values are the `.env.example` placeholders. Values were never printed. `.env` and `.env.local` are git-ignored. | The MapTiler key is public by design: `VITE_` values ship in the bundle. Restrict it to the live domain (`docs/deploy.md`). The AI keys must stay server-side when Sprint 4 adds the LLM. |
| 4 | Price manipulation | Fixed | Share links and plan files carry only place ids, order, times, group and interests, never fares or fees (`fe`: "carries no names, fares or text"). Opening one re-times it through `POST /api/itinerary` (`place_ids`), so every fare shown comes from the server's travel matrix (`core-api`: `test_shared_plan_keeps_order_and_is_retimed_by_the_server`). | A visitor can edit their own localStorage and change what their own saved plan shows. That affects only them, and nothing is charged. |
| 5 | Negative quantity | Fixed | Already-safe lower bounds (`max_stops` ≥ 1, `max_fee` ≥ 0, `offset` ≥ 0) now have upper bounds too: `max_fee` ≤ 100 000, `offset` ≤ 100 000, lists capped (`core-api`: `test_numbers_are_bounded`, `test_oversized_or_mistyped_fields_are_400`). Stored and shared numbers are range-checked in `planSchema.ts`. | None known. |
| 6 | Fake payment | Not applicable | No payments (out of scope, CLAUDE.md). | None. |
| 7 | Coupon abuse | Not applicable | No coupons or discounts. | None. |
| 8 | Privilege escalation | Not applicable | No roles. A body with `is_admin` is refused as an unknown field (`core-api`: `test_unknown_body_field_is_refused`). | Review with the admin page (S5-5). |
| 9 | Authentication and OTP bypass | Not applicable | No login or OTP. | None until accounts exist (out of scope). |
| 10 | Prompt injection | Not applicable | No LLM is called today. ai-service ranks with TF-IDF and returns only ids it was given, and core-api rejects any id it did not send (`test_recommend_client.py`). | Sprint 4 adds LLM explanations and RAG chat. Place text and visitor questions will reach a model then, and hard rule 1 (validate every place id in LLM output) must be built and tested. |
| 11 | XSS | Fixed | React renders all text as text, and there is no `dangerouslySetInnerHTML`. Leaflet HTML strings escape names (`pins.ts`) and attribution (`cleanAttribution`). Inline `style=` in map HTML was replaced by classes, so the CSP needs no `'unsafe-inline'`: `script-src 'self'`, `style-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`. Tests: `fe` "renders hostile text from the server as text"; `fe` share decoder rejects HTML in ids and interests; `csp-e2e` "blocks injected inline script" and "no CSP violations" on the plan, Discover, place, Story 3D and share pages. | `connect-src` allows `https://*.onrender.com` until the real core-api URL is known (`docs/deploy.md` step 7). |
| 12 | Malicious file upload | Fixed | The server accepts no uploads. Plan import is read in the browser only: file size ≤ 64 KB before reading, JSON parsed without prototype keys, format and version checked, then the share code goes through the same decoder as links (`fe`: plan files, `imports a plan file`, `refuses a file that is not a plan`). | Visitor photo upload ("Later") will need server-side type, size and content checks plus moderation. |
| 13 | Environment variable exposure | Already safe | Only five `VITE_MAP_*` names appear in the bundle (map settings, public by design). No source maps are published. Flask and FastAPI error bodies carry no config (`core-api`: `test_errors_carry_no_stack_trace`). | Anyone adding a `VITE_` variable makes it public. `.env.example` says so for the map key. |
| 14 | SQL / NoSQL injection | Already safe | The MySQL backend uses the SQLAlchemy ORM `select(Place)` with no raw SQL or string-built queries (`places/repository.py`). Filters run in Python over loaded rows. | None known. |
| 15 | JWT | Not applicable | No tokens are issued or accepted. | None. |
| 16 | Rate limit bypass and DoS | Fixed | Both services have an in-memory per-IP token bucket. core-api: 120 requests/min, plus 20/min for `POST /api/itinerary`. ai-service: 300/min on `/recommend`. Over the limit returns 429 in the API error shape with `Retry-After`. `/health` is exempt and tracked IPs are capped at 10 000. Body caps: 16 KB (core-api), 1 MB (ai-service, chunked bodies counted). `X-Forwarded-For` is trusted only for `TRUSTED_PROXY_HOPS` (0 locally, 1 on Render). Tests: `core-api` and `ai-service` 429, per-IP, spoofed-header, cap and 413 tests. A core-api test shows a 429 from ai-service falls back to baseline ranking. | Counts are per worker process and reset on restart. With several workers or instances, the real limit is N times higher. Not a defence against network-level floods: that is Render's job. Shared NAT (a college Wi-Fi) shares one budget. |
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
| 28 | Dependency vulnerabilities | Fixed | CI now runs `npm audit --audit-level=high` and `pip-audit` for both services. `scripts/audit_gate.py` fails only on high or critical, because pip-audit itself has no severity filter. Run on 17 Dec 2026: 0 findings (npm, core-api, ai-service). Gate logic is unit-tested (`tests/test_audit_gate.py`). | **Unverified:** the gate's live GitHub Advisory lookup could not run from this sandbox (API blocked here). It runs in Actions with `GITHUB_TOKEN`. Findings of unknown severity warn without failing. Python requirements are ranges with no lockfile, so a later build can pull a new version. |
| 29 | Mass assignment | Fixed | core-api refuses unknown body fields (`unknown_field`). ai-service uses `extra="forbid"` with length-bounded fields. Frontend storage keeps only listed fields. Unknown GET params are never read (documented, existing behaviour). Tests: `core-api` `test_unknown_body_field_is_refused`; `ai-service` `test_oversized_or_unknown_fields_are_422`. | None known. |
| 30 | Security misconfiguration | Fixed | `python app.py` no longer forces `debug=True`: it needs `FLASK_DEBUG=1`. Production runs gunicorn, where the debugger is never on (`test_debug_is_off_by_default`). API responses send `nosniff`. ai-service errors no longer echo input or pydantic internals. The site sends CSP and `X-Frame-Options: DENY`. CI tokens are `contents: read`. MySQL binds to 127.0.0.1 in compose. | ai-service still serves FastAPI `/docs` and `/openapi.json` publicly: harmless today, but worth turning off before an LLM key lives there. Compose publishes core-api and ai-service on all interfaces (local dev only). |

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

# Deploying JamSphere on free hosting

| Part | Host | Plan | From |
|---|---|---|---|
| frontend | Cloudflare Pages | Free | `frontend/` (static build) |
| core-api | Render web service | Free, Singapore | `services/core-api/Dockerfile` |
| ai-service | Render web service | Free, Singapore | `services/ai-service/Dockerfile` |

`render.yaml` at the repo root is the Render Blueprint. Places come from `data/places.json` (`DATA_BACKEND=json`), so no database is needed. No value in this repo is secret; every key lives in the host dashboards.

## What is live (December 2026)
| Part | Address |
|---|---|
| frontend | https://jamsphere-jamshedpur.pages.dev |
| core-api | https://jamsphere-core-api.onrender.com |
| ai-service | https://jamsphere-ai-service.onrender.com |

What we did, in order (values stay in the dashboards; only names are listed here):
1. **Render Blueprint.** dashboard.render.com > New > Blueprint on `kritikagarg17/jamsphere`, using `render.yaml` as committed: two free Docker web services in Singapore, health check `/health`, auto-deploy from `main`.
2. **`AI_SERVICE_TOKEN` by hand.** One random value, set by hand under Environment on both `jamsphere-core-api` and `jamsphere-ai-service` (the same value on each). It is not in the repo or the Blueprint.
3. **core-api variables.** `CORS_ORIGINS` = the Pages origin above, `AI_SERVICE_URL` = the ai-service address above; `DATA_BACKEND`, `AI_TIMEOUT_S` and `TRUSTED_PROXY_HOPS` come from `render.yaml`. `ENABLE_API_DOCS` is unset.
4. **Cloudflare Pages.** Connected to Git with production branch `main`, root directory `frontend`, build command `npm run build`, output directory `dist`. Production variables: `NODE_VERSION`, `VITE_API_BASE`, `VITE_MAP_TILE_URL`, `VITE_MAP_TILE_SIZE`, `VITE_MAP_ATTRIBUTION`, `VITE_MAP_LOGO_URL`, `VITE_MAP_LOGO_LINK`.
5. **MapTiler production key.** A separate key from development, with Allowed HTTP origins set to `jamsphere-jamshedpur.pages.dev` only (no localhost).
6. **CSP tightened.** `connect-src` in `frontend/public/_headers` names `https://jamsphere-core-api.onrender.com` instead of `https://*.onrender.com`.
7. **security.txt.** `frontend/public/.well-known/security.txt` points reports to the GitHub issues and expires a year after it was written; renew it before then.

The sections below are the full step-by-step for a fresh setup.

## How the free tier behaves
- A free Render service sleeps after 15 minutes without traffic and takes about a minute to wake.
- The site sends `GET /health` to core-api as soon as it opens, without waiting for an answer. That call also starts waking ai-service in the background.
- A request that takes more than 3 s, or fails with a network error or 502/503/504, shows "The server is waking up on free hosting. This can take a minute or two." The site then retries with backoff (1, 2, 4, 8, then every 15 s) for up to 90 s before showing the normal error with Try again. A 4xx or any other 5xx is never retried.
- core-api waits at most `AI_TIMEOUT_S` (4 s) for ai-service. If ai-service is asleep, the plan uses the basic ranking with the usual note, and core-api wakes ai-service in the background (one ping at a time, at most once every 30 s) so the next plan can use it.
- Render's free hours are shared across the workspace. Two services awake all month use more than the allowance, so let them sleep. Do not add an uptime pinger.
- Memory is 512 MB, so gunicorn runs 1 worker with 2 threads and a 60 s timeout.
- Ask embeddings use Cloudflare Workers AI on the Workers Free plan, capped at `EMBED_DAILY_CAP` 500 calls a day in `render.yaml`; the Cloudflare account must stay on the free plan.

## 1. Render: core-api and ai-service
1. Push the branch you deploy (normally `main`) to GitHub.
2. Go to dashboard.render.com > New > Blueprint and connect `kritikagarg17/jamsphere`. Render finds `render.yaml` and lists `jamsphere-core-api` and `jamsphere-ai-service`, both free, in Singapore.
3. Render asks for the values marked `sync: false`. It asks only on this first creation:
   - `TRUSTED_PROXY_HOPS`: `1`, set by `render.yaml` (Render's proxy adds the visitor's IP to `X-Forwarded-For`; the rate limiter trusts that one entry only).
   - `CORS_ORIGINS`: the Pages origin, exact, with no trailing slash, for example `https://jamsphere-jamshedpur.pages.dev`. Add a custom domain after a comma if you have one. A `*` is refused at startup. If you don't know the Pages URL yet, enter a placeholder and change it in step 3 of the Pages section.
   - `AI_SERVICE_URL`: the ai-service public URL, `https://jamsphere-ai-service.onrender.com` (check the real one on the service page). Free services cannot receive private-network traffic, so it must be the public URL.
   - `AI_SERVICE_TOKEN`, asked for both services: one long random value, the same on both, for example from `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Never the local value `local-dev-token-not-a-secret` that `docker-compose.yml` and `.env.example` use, and never in the repo. ai-service refuses `/recommend` without it (401). If it is missing or the two differ, plans still work with the basic-ranking note, and core-api logs `recommender unavailable (http_401)`.
   - Leave `ENABLE_API_DOCS` unset on Render: ai-service then serves no `/docs`, `/redoc` or `/openapi.json`.
4. Click Apply. Wait for both services to show Live. The health check path for each is `/health`.
5. Check them:
   - `https://<core-api>.onrender.com/health` returns `{"status":"ok","service":"core-api"}`.
   - `https://<core-api>.onrender.com/health/deps` shows `"ai_service":"up"` (the first call may say down while ai-service wakes; the answer is cached for 30 s, and the endpoint is rate limited).
   - Make one plan on the site, then check the core-api logs: no `http_401` warning means the token matches.
   - `https://<core-api>.onrender.com/api/places?limit=1` returns one place.

To change a value later, open the service > Environment, edit it and save. That redeploys the service. Edits to `sync: false` values in `render.yaml` are ignored after the first creation.

## 2. MapTiler production key (optional; without it the maps use OSM tiles)
Use a separate key for production. Never reuse the development key.
1. cloud.maptiler.com > Account > API keys > New key, named for example `jamsphere-production`.
2. In the key's settings, under Allowed HTTP origins, add only the live domains, one per line, without protocol or port: `jamsphere-jamshedpur.pages.dev`, plus your custom domain if you use one. **Do not add `localhost`.** Development uses its own key with `localhost` in `frontend/.env.local`.
3. Save. The key is visible in the browser bundle; the origin restriction is what protects it.

## 3. Cloudflare Pages: frontend
1. dash.cloudflare.com > Workers & Pages > Create > Pages > Connect to Git, then pick `kritikagarg17/jamsphere`.
2. Build settings:

   | Setting | Value |
   |---|---|
   | Framework preset | Vite (or None) |
   | Production branch | `main` |
   | Root directory | `frontend` |
   | Build command | `npm run build` |
   | Build output directory | `dist` |

3. Environment variables (Production). They are build-time values, baked into the bundle:

   | Variable | Value |
   |---|---|
   | `NODE_VERSION` | `22` (same as CI) |
   | `VITE_API_BASE` | `https://<core-api>.onrender.com`, with no trailing slash |
   | `VITE_MAP_TILE_URL` | `https://api.maptiler.com/maps/streets-v4/{z}/{x}/{y}.png?key=<production key>`, or empty for OSM |
   | `VITE_MAP_TILE_SIZE` | `512` with the URL above, otherwise empty |
   | `VITE_MAP_ATTRIBUTION` | `<a href="https://www.maptiler.com/copyright/">&copy; MapTiler</a>` when MapTiler is used |
   | `VITE_MAP_LOGO_URL`, `VITE_MAP_LOGO_LINK` | as in `frontend/.env.example` (MapTiler free plan needs the logo) |
   | `SITE_URL` | optional; the production origin for canonical links and the sitemap. Empty means `https://jamsphere-jamshedpur.pages.dev`. Set it if the site moves to its own domain (see `docs/seo.md`) |

4. Save and Deploy. Note the URL (for example `https://jamsphere-jamshedpur.pages.dev`), and make sure `CORS_ORIGINS` on core-api matches it exactly.
5. `npm run build` ends with `scripts/prerender.ts`, which writes a real HTML file for every public route (`discover.html`, `places/<id>.html`, ...), a top-level `404.html`, `robots.txt`, `sitemap.xml` and `_redirects`, all from the route list in `frontend/scripts/seo/routes.ts` (see `docs/seo.md`). Pages serves `name.html` at `/name`. The generated `_redirects` holds only `/saved/* /saved 200`. There is no hand-written `_redirects` and no catch-all rule, because Pages follows rewrites even when a real file exists. Because `404.html` exists, Pages answers unknown URLs with status 404 instead of falling back to `index.html`. The build reads `../services/core-api/data`, so the Pages root directory must stay `frontend` inside the full repo checkout, and the build fails if that data is missing.
6. `frontend/public/_headers` (with `X-Robots-Tag: noindex` blocks for `/saved`, `/saved/*` and `/share` appended at build time) sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self)`, `X-Frame-Options: DENY` and a `Content-Security-Policy` on every path (see `docs/security.md`).
7. **CSP connect-src (done for the live site):** `_headers` names the exact core-api URL, `https://jamsphere-core-api.onrender.com`, not a `*.onrender.com` wildcard that would let the page call any Render app. If core-api ever moves, change it there and check `/plan` builds a day afterwards (a CSP block shows as a console error).

Changing a `VITE_` variable needs a new deployment: Deployments > latest > Retry deployment.

## Pre-launch checklist
- [ ] CI is green on the commit being deployed (core-api, ai-service, frontend).
- [ ] `python validate_places.py` passes. Unverified places still show their status.
- [ ] Render: both services are Live in Singapore, and `/health` on each returns ok.
- [ ] `CORS_ORIGINS` is the exact Pages origin (https, no trailing slash, no `*`).
- [ ] `AI_SERVICE_URL` is the ai-service public https URL. `/health/deps` reports `up`.
- [ ] `AI_SERVICE_TOKEN` is set to the same random value on both services, and a plan shows no basic-ranking note once ai-service is awake.
- [ ] `https://<ai-service>.onrender.com/docs` and `/openapi.json` return 404, and `POST /recommend` without the token returns 401.
- [ ] Pages: `VITE_API_BASE` points to core-api. Opening the site shows no CORS errors in the console.
- [ ] Refresh works on `/story`, `/plan`, `/discover`, a `/places/<id>` page and a `/story/<chapter>` page.
- [ ] Response headers on the site include the headers above, the CSP included (DevTools > Network > the document), and the console shows no CSP violations on `/plan`, `/discover?view=map` and `/story`.
- [x] `connect-src` names the real core-api URL, not `*.onrender.com`.
- [ ] Render: `TRUSTED_PROXY_HOPS=1` on both services (render.yaml sets it), so rate limits count real visitor IPs.
- [x] MapTiler production key: origins are the live domain only, with no localhost, and the credit and logo show on the map.
- [ ] Cold start: after 20 minutes idle, open `/plan` and make a plan. The waking note appears, then the plan arrives. If ai-service was asleep, the plan shows the basic-ranking note. The next plan uses the recommender.
- [ ] Phone check at 375px on the live URL.
- [ ] No `.env` or key in the repo (`git grep -nI "key="` finds only placeholders).

## Rolling back
- **Frontend:** Cloudflare Pages > the project > Deployments, pick the last good deployment, then the three-dot menu > Rollback to this deployment. It is instant, with no rebuild.
- **core-api or ai-service:** Render > the service > Events (or Deploys), find the last good deploy and click Rollback. Render redeploys that image. While rolled back, turn off Auto-Deploy in Settings so the next push does not undo it.
- **Through Git:** revert the bad commit on `main` (`git revert <sha>` and push). Both hosts rebuild from it. This is the lasting fix after a dashboard rollback.
- **Config only:** if a bad environment value caused it, put the old value back in the dashboard. Render redeploys on save; Pages needs Retry deployment.

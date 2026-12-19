# AI layer: Why this stop

Every place in a plan gets a short "Why this stop" reason. By default our own code writes it from the place data. An LLM can optionally reword it, and it is off by default.

## Design

```
POST /api/itinerary (core-api)
  ranking -> optimizer -> explain.Explainer
                            TemplateExplainer  (default; no LLM, no ai-service)
                            LlmExplainer       (LLM_ENABLED=true)
                              1. template reasons first, always
                              2. ONE call per plan: POST ai-service /explain, hard total limit 3 s
                              3. every rewrite checked (explain/validate.py); a failed one keeps its template text
ai-service /explain
  daily cap (usage.py) -> Provider.complete() -> parse {id: text}
  providers: CloudflareProvider (Workers AI REST, standard library urllib, no SDK)
```

- **Template reason** (`services/core-api/explain/template.py`): at most two short sentences and **110 characters**, built only from the stop's data and the visitor's choices. It says which of the visitor's interests the stop matches, then that it is open for the visit, or, when that is not established, the honest wording: "confirm hours before you go" (unverified), "hours not recorded, confirm before you go", "seen from outside, no opening hours" (`exterior_only`) or "event-based, confirm dates before you go" (`event_based`). "Open for your visit" is used only for a Spot-checked or Visited place with recorded hours. The second sentence is the travel time from the stop before, for example `Matches heritage and temple; open for your visit. 10–18 min by cab from Sakchi.` The fee, visit length and verification badge are already on the card, so they are left out. A long place name drops the "from …" part; the leg line above the card still names it. The free lunch slot has no reason (`why: null`), because its card already explains it.
- **What the LLM gets:** for each stop, only its id, its name and the template reason. No visitor text, no IP address and no other place.
- **Validation before showing** (`explain/validate.py`): a rewrite is rejected if it is empty, longer than **160 characters**, or contains markup or a link. It is also rejected if it names any place in the data that is not in this plan, or carries a run of capitalised words found nowhere in its template, the plan's stop names, zones or start point, or a short safe list (weekdays, months, units, transport, interest and group words, "Jamshedpur"); a single capitalised word that starts a sentence is allowed, but a run of two or more is checked even there. It is rejected if it contains a time, date or number that is not in the template reason. It is rejected if it calls the place open when the template did not, drops the "confirm" caution, or adds "visited by us" or "spot-checked". A rejected stop keeps its template text, and the others keep their AI text.
- **Fallbacks:** on timeout, error, cap reached, disabled, a rejection or ai-service stopped, the template text is shown. The response carries only a short code in `why_fallback`: `disabled`, `cap`, `timeout`, `error` or `rejected` (null when every stop's AI text was used). Provider error text, response bodies and the API token are never logged or returned. Logs show only a short code such as `http_429`.
- **If ranking already found ai-service asleep or down** (timeout or connection error), the explainer does not wait for it a second time and goes straight to the template.
- **The UI** labels each reason "Written from our place data" or "AI-assisted, checked against our place data". The reason arrives with the plan, so there is no layout shift. It prints with the plan, and saved plans keep it. Plans without reasons (from older servers, older saved plans or old share links) show no reason and still work.

## Response fields

`itinerary.stops[i].why`: `{ "text": "...", "source": "template" | "ai" }`, or `null` for the free lunch slot.
`why_fallback`: `null | "disabled" | "cap" | "timeout" | "error" | "rejected"`.

## Switches

| Variable | Service | Default | Meaning |
|---|---|---|---|
| `LLM_ENABLED` | core-api **and** ai-service | `false` | core-api calls `/explain` (and `/chat/rewrite` for Ask, `docs/ask.md`) only when true. ai-service calls the provider only when true. |
| `LLM_PROVIDER` | ai-service | `cloudflare` | Provider name. Unknown name or missing keys: treated as disabled. |
| `LLM_DAILY_CAP` | ai-service | `15` | Most provider calls per UTC day, one count shared by plans (one call per plan) and Ask answers (one call per answer). `0` stops all calls. |
| `CLOUDFLARE_ACCOUNT_ID` | ai-service | none | Cloudflare account id. |
| `CLOUDFLARE_API_TOKEN` | ai-service | none | API token with only the Workers AI permission. Secret. |
| `LLM_MODEL` | ai-service | `@cf/meta/llama-3.1-8b-instruct` | Optional: another Workers AI text model. |

Timeouts are fixed in code: core-api waits at most **3 s** in total for `/explain` (`explain/config.py`, `EXPLAIN_TIMEOUT_S`), and ai-service gives the provider 2.5 s.

## Turning the LLM on in Render

`render.yaml` sets `LLM_ENABLED: "false"` on both services, `LLM_PROVIDER: cloudflare` and `LLM_DAILY_CAP: "15"`. It holds no secret: `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are declared with `sync: false`, so their values live only in the Render dashboard.

1. In Cloudflare, keep the account on the **Workers Free plan**. Create an API token with only the *Workers AI* permission, and copy the account id.
2. In Render, open **jamsphere-ai-service**, then **Environment**, and add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Render does not prompt for new `sync: false` keys on an existing Blueprint, so add them by hand. Optionally add `LLM_MODEL` the same way.
3. In `render.yaml`, change `LLM_ENABLED` to `"true"` on **both** services in one commit and merge it. The Blueprint sync applies it and redeploys both services. A dashboard-only edit to `LLM_ENABLED` can be put back by the next Blueprint sync, so make the change in the file.
4. Build a plan on the live site: stops should say "AI-assisted". If they still say "Written from our place data", the response's `why_fallback` code says why.

To turn it off, set `LLM_ENABLED` back to `"false"` in `render.yaml`. On core-api alone, that stops every call.

Variables to add by hand in the Render dashboard (names only): `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, and optionally `LLM_MODEL`, all on jamsphere-ai-service.

## Limits

- **The daily cap is a SOFT guard.** It is an in-memory counter in ai-service (`usage.py`), shared with the future chat. It resets at UTC midnight, matching Cloudflare's free-allocation reset. It also resets on every restart, and free Render services spin down when idle and restart on the next request, so in practice more than `LLM_DAILY_CAP` calls a day can happen. Several workers or instances would each keep their own count. **The real protection is the Cloudflare account staying on the Workers Free plan, which errors instead of charging** once the daily free allocation is used. Those errors show up here as `why_fallback: "error"`.
- A failed or timed-out provider call still counts toward the cap.
- Per-IP rate limits are unchanged: core-api limits `/api/itinerary`, and ai-service limits `/explain` (120 a minute, since all of core-api's traffic shares one address).
- The validator is strict on purpose. A friendly rewrite that adds any number, or says "open" where the template did not, is rejected and the template is shown. It catches invented places, times, fees and verification claims. It cannot judge tone, and it does not catch a rewrite that leaves out a fact.
- If ai-service is asleep, the first plan uses template reasons while ranking wakes it.
- Tests use fake providers and a local fake ai-service only. No test calls a real API (`services/*/tests/test_explain.py`).

## Ask chat wording

The Ask page (`docs/ask.md`) can use the same switch, provider, 2.5 s provider timeout and daily cap. core-api sends only the matching note's id and text to `POST /chat/rewrite`, never the visitor's question, waits at most 3 s, and shows the rewrite only if `explain.check_rewrite` finds nothing added (at most 400 characters). Otherwise the note is shown as written.

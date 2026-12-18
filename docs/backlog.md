# JamSphere Backlog

Agile, solo, 2-3 day sprints. Copy each story into a GitHub issue on a Projects board (Backlog, In progress, Review, Done). Each story is one Claude Code session or branch.

Legend: **YOU** = only the developer can do it. **CC** = Claude Code builds it.

## Sprint 0: Foundation
- S0-1 (CC) Repo skeleton, CI, Docker Compose, two service stubs with health endpoints
- S0-2 (CC) Scaffold `frontend` with Vite, React, Tailwind, shadcn/ui; design tokens from the design brief
- S0-3 (YOU) Create GitHub repo, push, create Projects board and issues from this backlog
- S0-4 (YOU) Finish `docs/design-brief.md` choices and add 3 reference screenshots
- S0-5 (YOU) Install Claude Code tools (see `prompts/00-claude-code-setup.md`)
**Done when:** repo is live, CI is green, `docker compose up` starts both services.

## Sprint 1: Data and API
- [x] S1-1 (YOU) Fill `places.json` with 30+ verified places, using `data/places.template.json`
- [x] S1-2 (CC) `GET /api/places` with filters: category, open_at, kid_friendly, senior_friendly, max_fee
- [x] S1-3 (CC) `GET /api/places/<id>` and structured error responses
- [x] S1-4 (CC) Load places into MySQL, with a seed script that runs the validator first
- [x] S1-5 (CC) Validator in CI so bad data cannot be merged
**Done when:** the API serves 30+ verified places and filters work with tests.
**Status: done.** 34 spot-checked of 131 places; PRs #1, #2, #3. See `docs/sprint-1-review.md`.

## Sprint 2: Brain
- [x] S2-1 (CC) Keyword-search baseline (needed for evaluation) ([#6](https://github.com/kritikagarg17/jamsphere/pull/6))
- [x] S2-2 (CC) Content-based recommender (TF-IDF on tags and description, plus constraint filters) ([#7](https://github.com/kritikagarg17/jamsphere/pull/7))
- [x] S2-3 (CC) Travel times and fares between zones (12-zone matrix, areas mapped to zones), `GET /api/travel`, `GET /api/zones` ([#5](https://github.com/kritikagarg17/jamsphere/pull/5))
- [x] S2-4 (CC) Itinerary optimizer: time windows, visit durations, travel times, arrival and departure bounds ([#8](https://github.com/kritikagarg17/jamsphere/pull/8))
- [x] S2-5 (CC) `POST /api/itinerary`, with unit tests for closed place, impossible time, and empty result ([#9](https://github.com/kritikagarg17/jamsphere/pull/9))
**Done when:** itineraries are always feasible against the data.
**Status: done.** See `docs/sprint-2-review.md`.

## Sprint 3: Face
- [x] S3-1 (CC) Design system and layout shell ([#10](https://github.com/kritikagarg17/jamsphere/pull/10))
- [x] S3-2 (CC) Discover screen and place detail ([#11](https://github.com/kritikagarg17/jamsphere/pull/11), [#26](https://github.com/kritikagarg17/jamsphere/pull/26))
- [x] S3-3 (CC) Plan My Day form and timeline result ([#12](https://github.com/kritikagarg17/jamsphere/pull/12), [#14](https://github.com/kritikagarg17/jamsphere/pull/14), [#22](https://github.com/kritikagarg17/jamsphere/pull/22), [#23](https://github.com/kritikagarg17/jamsphere/pull/23))
- [x] S3-4 (CC) Map with react-leaflet (OSM tiles, plan route, Discover map, place map; see `docs/map.md`) ([#19](https://github.com/kritikagarg17/jamsphere/pull/19), [#20](https://github.com/kritikagarg17/jamsphere/pull/20), [#21](https://github.com/kritikagarg17/jamsphere/pull/21), [#24](https://github.com/kritikagarg17/jamsphere/pull/24), [#25](https://github.com/kritikagarg17/jamsphere/pull/25))
- [x] S3-5 (CC) Playwright screenshot review against the design brief ([#32](https://github.com/kritikagarg17/jamsphere/pull/32))
- [x] S3-6 (CC) Jamshedpur Story gallery ([#27](https://github.com/kritikagarg17/jamsphere/pull/27), [#28](https://github.com/kritikagarg17/jamsphere/pull/28), [#29](https://github.com/kritikagarg17/jamsphere/pull/29))
- [x] S3-7 (CC) Search and place stories data ([#11](https://github.com/kritikagarg17/jamsphere/pull/11), [#15](https://github.com/kritikagarg17/jamsphere/pull/15), [#16](https://github.com/kritikagarg17/jamsphere/pull/16), [#17](https://github.com/kritikagarg17/jamsphere/pull/17), [#18](https://github.com/kritikagarg17/jamsphere/pull/18))
- [x] S3-8 (CC) Home v2: postcard hero, mood stamps, moving navigation ([#30](https://github.com/kritikagarg17/jamsphere/pull/30), [#31](https://github.com/kritikagarg17/jamsphere/pull/31))
- Planner: (CC) Food stop: when the day is longer than 6 hours, reserve a 45-minute food stop that starts between 12:30 and 14:00 (a food place from the ranked list if one fits, otherwise a marked free slot), with optimizer tests. **Carried to Sprint 4.**
- API: (CC) `GET /api/interests` returning the interest words the ranker understands, each with how many places match, so the planner chips come from data instead of the hardcoded list in `frontend/src/lib/planForm.ts`. **Carried to Sprint 4.**
**Done when:** it looks distinct at 375px and 1280px, and a stranger can plan a day without help.
**Status: done**, except the two carried items. 11 brief deviations stay open. See `docs/sprint-3-review.md` and `docs/screenshots/`.

## Sprint 4: AI layer
- S4-1 (CC) ai-service: LLM explanations grounded on the shortlisted places
- S4-2 (CC) Validation step: reject any place ID not in the database
- S4-3 (CC) core-api to ai-service client with timeout and fallback (itinerary without explanations)
- S4-4 (CC) RAG chat over curated local notes (YOU write the notes: transport, seasons, tips)
- S4-5 (CC) Hallucination test harness over 100 generated itineraries
- S4-6 (CC) Natural-language query parser and voice search (browser speech to text feeds the same parser)
**Done when:** the planner works with ai-service stopped, and zero invented places appear in tests.

## Sprint 5: Trust and PWA
- S5-1 (CC) Last-verified badge and staleness warning
- S5-2 (CC) One-tap visitor reports (open, crowded, closed) with rate limiting
- S5-3 (CC) Save and share itinerary by link
- S5-4 (CC) PWA with offline itinerary
- S5-5 (CC) Admin page for places and reports
- S5-6 (CC) Visitor feedback: thumbs up or down on plans, and comments on places
**Done when:** a saved itinerary opens in airplane mode.

## Later
- (CC) Visitor photo upload with admin moderation
- (CC) Photo search on the 13 iconic landmarks with a pretrained model, reported with an honest accuracy number

## Sprint 6: Proof
- S6-1 (YOU) Write 50 visitor scenarios
- S6-2 (CC) Evaluation script: keyword vs recommender vs recommender plus optimizer, on relevance and feasibility
- [x] S6-3 (CC) Deploy (frontend on Cloudflare Pages, services on Render free) and a production Docker setup; see `docs/deploy.md`. **Live:** https://jamsphere-jamshedpur.pages.dev
- S6-4 (YOU) Test with 15-20 real people and record feedback
- S6-5 (YOU) README with architecture diagram, case study, 90-second demo video, resume bullets using real measured numbers
**Done when:** live link, real evaluation numbers, honest limitations section.

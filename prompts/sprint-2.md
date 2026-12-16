# Sprint 2 runbook: Brain (recommender, travel times, itinerary optimizer)

Done when: POST /api/itinerary returns a feasible, timed itinerary for a visitor request, the itinerary never contains a place that is closed at its visit time, the endpoint still works with ai-service stopped, and tag v0.3.0-sprint2 is pushed.

## Design in one paragraph
core-api owns the optimizer and the keyword baseline, so it always works. ai-service owns the scikit-learn recommender and is stateless: core-api sends it the candidate places and gets back ranked ids with scores. If ai-service is slow or down, core-api falls back to the baseline ranking and says so in the response (source: baseline). Travel times and fares come from the zone matrix, are approximate, and are labelled sourced or estimated.

## Rules for every prompt
- Fresh Claude Code session in C:\JamSphere. First message: Read CLAUDE.md and docs/design-brief.md, then wait. Then /clear between stories.
- One prompt at a time. Read the plan, reply approved before it codes. One branch and one PR per prompt. Merge when CI is green, then git checkout main and git pull.
- If Claude Code asks about the sandbox, Docker, or tags, remember: it cannot push tags and its Docker is not yours. You run those on your machine.

## Order
1. Before you start: commit travel_matrix.csv to main if not done. Optional: spot-check the 13 iconic places.
2. Claude Code: Prompt A (zones and travel API)
3. You: review the area-to-zone file (10 minutes)
4. Claude Code: Prompt B (keyword baseline)
5. Claude Code: Prompt C (recommender in ai-service)
6. Claude Code: Prompt D (optimizer)
7. Claude Code: Prompt E (itinerary endpoint and sprint review)
8. You: close the sprint

## Prompt A: zones and travel API

```
## Context
JamSphere, Sprint 2, story S2-3. services/core-api/data/travel_matrix.csv holds 66 zone pairs (12 zones) with distance, time range, shared auto, reserved auto, one-way cab, round-trip package, cab_recommended, verification (sourced or estimated) and source. places.json has 77 distinct area names but the matrix has only 12 zones. The developer wants the zone matrix to replace the earlier idea of a place-to-place matrix. Follow CLAUDE.md. Branch feat/zones-travel, open a PR.

## User story
As the planner, I need the travel time and fare range between any two places, so that itineraries are realistic.

## Acceptance criteria
- [ ] A loader parses travel_matrix.csv into numbers: minutes low and high, fare ranges as numeric low and high per mode, with Not available, Not direct and Not recommended becoming null. It is symmetric (A to B equals B to A). It rejects malformed rows with a clear error.
- [ ] data/area_zone_map.csv maps every distinct area in places.json to one of the 12 zones, columns: area, zone, confidence (sure or guess), reason. List the guesses first so the developer can review them. Do not drop any area.
- [ ] Every place gets its zone through that file. A test fails if any place has no zone.
- [ ] Same-zone travel uses a named constant (default 10 minutes, fare 0 to 100 for a short auto hop). Put it in one config place and tell me the value so I can confirm.
- [ ] GET /api/travel?from_zone=...&to_zone=... returns the entry or 400/404 in the standard error shape. GET /api/zones lists zones.
- [ ] Every travel entry carries verification (sourced or estimated) and a note that times are approximate.
- [ ] Tests for symmetry, nulls, unknown zone, same zone, and every place having a zone.

## Constraints
- No new dependencies. Do not change places.json. Do not invent fares: the data is in the CSV.

## Process
Propose a plan first. After coding, show me the guess rows of area_zone_map.csv and three example /api/travel responses.
```

## Your task: review area_zone_map.csv
- Open services/core-api/data/area_zone_map.csv in Excel.
- Fix the zone for every row where confidence is guess. Use the 12 zone names exactly as they appear in travel_matrix.csv.
- Tell Claude Code in the same session: I fixed the map, please re-run the tests and commit. Then merge the PR.

## Prompt B: keyword baseline

```
## Context
JamSphere, Sprint 2, story S2-1. Follow CLAUDE.md. Branch feat/baseline-ranker, open a PR.

## User story
As the system, I need a simple keyword ranking that always works, so that itineraries still work when the AI service is down and so we have a baseline to compare the recommender against.

## Acceptance criteria
- [ ] ranking/baseline.py in core-api: rank(places, query) where query has interests (list of words), group (any of kids, seniors, couple, friends, solo), month, and exclude_ids. It scores keyword overlap between interests and each place's name, tags, category and description, with tag matches weighted highest. It applies hard rules: kid_friendly when group has kids, senior_friendly when group has seniors, and drops places whose avoid_season contains the month. It returns the place ids with scores, best first, ties broken by id for stability.
- [ ] Places with access exterior_only or event_based are never returned.
- [ ] Pure function, no database access, fully deterministic.
- [ ] Tests for keyword scoring, each hard rule, tie breaking, empty interests (return a stable default ordering), and no matches.
- [ ] A short docs/ranking.md that explains the scoring so it can be described in an interview.

## Constraints
- No new dependencies.

## Process
Propose a plan first. After coding, show me the top 5 for the query interests=food,heritage group=seniors month=dec.
```

## Prompt C: recommender in ai-service

```
## Context
JamSphere, Sprint 2, story S2-2. Follow CLAUDE.md. Branch feat/recommender, open a PR.

## User story
As a visitor, I want places ranked by how well they match my interests and group, so that my itinerary feels personal.

## Acceptance criteria
- [ ] ai-service gets POST /recommend. Request: interests, group, month, exclude_ids, and a candidates list (each with id, name, category, tags, description, kid_friendly, senior_friendly, iconic, local_favorite, hidden_gem). The service is stateless and reads no database.
- [ ] It ranks with scikit-learn: TF-IDF over tags, category and description, cosine similarity to a query built from the interests and group, plus a small bounded boost for iconic, local_favorite and hidden_gem. Return id, score and matched_terms, best first, deterministic.
- [ ] core-api gets a client for it with a 3 second timeout (config constant). On timeout, connection error, or any non-200, core-api uses the baseline ranker from Prompt B and marks source as baseline. Otherwise source is recommender.
- [ ] Tests in ai-service for ranking order, boost bounds, empty candidates and bad input (422). Tests in core-api that prove the fallback: ai-service down, ai-service slow, and ai-service returning garbage.
- [ ] docs/ranking.md extended with how the recommender differs from the baseline.

## Constraints
- scikit-learn is approved as the one new ai-service dependency. Add nothing else without asking.

## Process
Propose a plan first. After coding, bring up docker compose if my machine allows, otherwise run the tests, and show me the top 5 from /recommend for the same query as the baseline.
```

## Prompt D: itinerary optimizer

```
## Context
JamSphere, Sprint 2, story S2-4. Follow CLAUDE.md, especially rule 4. Branch feat/optimizer, open a PR.

## User story
As a visitor with limited time, I want a day plan that fits opening hours and travel time, so that I never arrive at a closed place.

## Acceptance criteria
- [ ] planner/optimizer.py with a pure function plan(candidates, constraints). Candidates are ranked places with scores and zones. Constraints: date, start time, end time, start zone, group, and a maximum number of stops (default 6).
- [ ] It picks the subset and order that maximizes total score subject to: each place open for its whole visit (any slot of that weekday, split shifts allowed), visit duration from avg_visit_minutes, travel time between stops from the zone matrix using the high estimate, and everything finishing by end time. Use exact search over the best 8 candidates with pruning. State the complexity in docs.
- [ ] Waiting: if the visitor arrives before opening and the wait is 30 minutes or less, wait. Otherwise skip that place for that position. Make 30 a named constant.
- [ ] Each leg shows mode (walk, shared_auto, reserved_auto or cab) with minutes low and high, fare low and high, and verification. Propose the mode rules in your plan and wait for my approval: seniors and cab_recommended places favour cab, and shared auto is only used when a numeric shared fare exists.
- [ ] Output: ordered stops with arrive and depart times, legs, total fare range, and a dropped list with a reason for each candidate that did not fit (closed, too far, out of time, low score).
- [ ] Never output a stop whose time falls outside its opening hours. Add a property test that generates random inputs and checks this on every output.
- [ ] Tests: closed place, closes before arrival, impossible time budget, empty candidates, a single place, split shift, Zoo-style closed day, wait rule, same-zone hop, deterministic output.
- [ ] docs/optimizer.md with the algorithm in plain words and the complexity.

## Constraints
- No new dependencies. No LLM calls in this code. Deterministic.

## Process
Propose a plan first and include the mode rules. After coding, show me one itinerary for: Tatanagar Station zone, arrive 07:00 and leave 21:00, group seniors and kids, a Wednesday in December.
```

## Prompt E: itinerary endpoint and sprint review

```
## Context
JamSphere, Sprint 2, story S2-5 and sprint close. Follow CLAUDE.md. Branch feat/itinerary-api, open a PR.

## Acceptance criteria
- [ ] POST /api/itinerary accepts: date, start_time, end_time, start_zone, group, interests, optional exclude_ids, max_stops. It validates input with 400 in the standard error shape.
- [ ] Pipeline: hard filters, then the recommender (fallback baseline), then the optimizer. The response includes the itinerary, the dropped list, source (recommender or baseline), the approximate-times note, and the verification mix of the places used (how many unverified or spot-checked).
- [ ] An end-to-end test with ai-service stopped proves the endpoint still returns a valid itinerary with source baseline.
- [ ] README has a curl example. docs/backlog.md marks S2-1 to S2-5 done with PR links.
- [ ] docs/sprint-2-review.md: what shipped, test counts, what we learned, honest limits (approximate travel data, unverified places), and what Sprint 3 needs from the developer.

## Process
Propose a plan first. After coding, show me three itineraries for three different visitor requests.
```

## Close the sprint
- Merge all PRs and confirm CI is green on main.
- Run docker compose up --build on your machine, seed, then call POST /api/itinerary once with ai-service running and once after docker compose stop ai-service. Both must succeed.
- Move the Sprint 2 cards to Done.
- Run git fetch origin, then git tag v0.3.0-sprint2 on the merge commit shown by git log -1 origin/main, then git push origin v0.3.0-sprint2.
- Tell me the sprint is closed and we plan Sprint 3, the design and screens.
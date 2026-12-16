# Sprint 1 runbook: Data and API

Done when: the API serves all 131 places with working filters, at least 30 places are spot-checked, MySQL seeding works, CI is green on main, and tag v0.2.0-sprint1 is pushed.

## Rules for every prompt
- Start a fresh Claude Code session in C:\JamSphere. First message: Read CLAUDE.md and docs/design-brief.md, then wait.
- Paste one prompt at a time. Read its plan and reply approved before it codes.
- Each prompt works on its own branch and opens a pull request. You merge only when CI is green. Then run git checkout main and git pull before the next prompt.
- If a prompt fails or looks wrong, paste the error or the plan to me.

## Order
1. Claude Code: Prompt A (spot-check tool)
2. You: spot-check 30 places
3. Claude Code: Prompt B (API filters)
4. Claude Code: Prompt C (MySQL)
5. Claude Code: Prompt D (docs and sprint review)
6. You: close the sprint

## Prompt A: spot-check tool

```
## Context
JamSphere, Sprint 1, story S1-1. services/core-api/data/places.json holds 131 places, all verification "unverified". The developer will check places by hand against Google Maps and must not edit JSON. Follow CLAUDE.md. Work on branch feat/spotcheck-tool and open a PR.

## User story
As the developer, I want to verify places in a spreadsheet and import my corrections, so that verified data reaches places.json safely.

## Acceptance criteria
- [ ] scripts/spotcheck_export.py [--limit N] writes data/spotcheck.csv (UTF-8 with BOM so Excel opens it) with columns: id, name, area, maps_link, mon, tue, wed, thu, fri, sat, sun, entry_fee_inr, avg_visit_minutes, lat, lng, checked, my_source, my_notes
- [ ] Rows are ordered: iconic places first, then the rest by category. Default limit 30.
- [ ] maps_link is a Google Maps search URL built from the place name plus Jamshedpur
- [ ] Hours cells look like "06:00-12:00, 16:00-20:00" or "closed"
- [ ] scripts/spotcheck_import.py data/spotcheck.csv reads only rows where checked is yes. A blank cell keeps the existing value. A changed cell replaces it after parsing.
- [ ] For each imported row set verification to spot-checked, verified_source to my_source (default "Google Maps listing"), and last_verified to today's date in IST
- [ ] Imports run validate_places before writing and refuse to write on any error. They keep a backup copy of places.json and print a short summary of what changed.
- [ ] data/spotcheck.csv and the backup are in .gitignore
- [ ] Tests cover export, a round trip with a changed cell, a blank cell, a bad time, and refusal on invalid data

## Constraints
- Standard library only. Do not change the place schema. Do not touch places.json except through the import script.

## Process
Propose a plan first. After coding, run the tests, run the export, and show me the first 5 rows. Explain how the import stays safe.
```

## Your task: spot-check 30 places
- Open C:\JamSphere\services\core-api in the terminal and run: python scripts/spotcheck_export.py --limit 30
- Open data/spotcheck.csv in Excel
- For each row click the maps_link, compare opening hours, entry fee and pin location with the row
- Change only the cells that are wrong. Type new hours as 06:00-12:00, 16:00-20:00 or closed.
- Fill my_source (Google Maps listing, phone call, or visited) and type yes in checked. Leave checked empty for any place you could not confirm.
- Save the CSV, then run: python scripts/spotcheck_import.py data/spotcheck.csv
- Run python validate_places.py and python -m pytest -q, then commit places.json with message "data: spot-check 30 places" and push
- The dataset metadata said 135 places but the file holds 131, with IDs JSP-001 to JSP-131 and no gaps. So the count in the metadata was likely wrong. If you know of places that should be there, add them to a spreadsheet and send it to me.

## Prompt B: places API with filters

```
## Context
JamSphere, Sprint 1, stories S1-2 and S1-3. Follow CLAUDE.md. Branch feat/places-api, open a PR.

## User story
As a visitor, I want to filter places by what matters to me, so that I only see places that fit my day.

## Acceptance criteria
- [ ] GET /api/places supports: category, area, kid_friendly, senior_friendly, max_fee, season (a month like dec, matched against best_season), exclude_avoid_season (true removes places whose avoid_season contains the current or given month), open_at (ISO datetime, Asia/Kolkata), q (text match on name, tags, description), verification, and limit and offset for paging
- [ ] open_at: take the weekday and time from the datetime. A place is open if any slot for that weekday has start <= time < end. Slots that cross midnight count for the next day's early hours too. A place with an empty slot list that day is closed.
- [ ] Places with access exterior_only or event_based are excluded when open_at is given, unless include_irregular=true
- [ ] Filters combine with AND. Unknown params are ignored. Bad values return 400.
- [ ] GET /api/places/<id> returns one place or 404
- [ ] All errors use {"error": {"code": "...", "message": "..."}}
- [ ] Data access sits behind a small repository module (list, get) so storage can change without touching routes
- [ ] Every place is returned with all its fields, including source_id, altitude_m, access, iconic, notes and verification
- [ ] Tests cover each filter alone, combined filters, open_at at exactly opening time, exactly closing time, a closed day, a split-shift place, a midnight crossing, the irregular access rule, 400 and 404, and paging
- [ ] validate_places still passes in CI

## Constraints
- No new dependencies. Do not change the place schema.

## Out of scope
- Database, recommender, optimizer.

## Process
Propose a plan first. After coding, run the tests, start the API, and show me three example requests with their responses. Then explain how open_at is evaluated.
```

## Prompt C: MySQL storage and seed

```
## Context
JamSphere, Sprint 1, stories S1-4 and S1-5. Follow CLAUDE.md. Branch feat/mysql-storage, open a PR.

## User story
As the developer, I want places stored in MySQL, so that reports and admin features can be added later.

## Acceptance criteria
- [ ] MySQL service in docker-compose.yml with a named volume, credentials from .env, and .env.example updated
- [ ] SQLAlchemy models mirror the place schema, including all extra fields
- [ ] A seed script loads places.json into MySQL. It runs validate_places first and refuses to seed if there are errors.
- [ ] Re-running the seed is safe: existing rows are updated, nothing is duplicated
- [ ] The repository from Prompt B gets a MySQL implementation, selected by DATA_BACKEND=json or mysql, default json
- [ ] API responses are identical in both backends. Add a test that proves it.
- [ ] CI keeps using the json backend. The README explains how to run the mysql backend with docker compose.

## Constraints
- Ask before adding any dependency other than sqlalchemy and a MySQL driver.

## Process
Propose a plan first. After coding, bring everything up with docker compose, seed, call /api/places and /api/places/<id> in both backends, and show me the results. Then explain the schema and the seed flow.
```

## Prompt D: docs and sprint review

```
## Context
JamSphere, Sprint 1, finishing. Follow CLAUDE.md. Branch docs/sprint-1-review, open a PR.

## Acceptance criteria
- [ ] README has an API section with curl examples for every filter and one combined example
- [ ] docs/backlog.md marks finished Sprint 1 stories as done
- [ ] docs/sprint-1-review.md states what shipped, test count, how many places are unverified, spot-checked and visited (computed from places.json), what we learned, and what Sprint 2 needs from the developer: travel times and fare ranges between the main places
- [ ] Docker compose up works from a clean clone. Report anything that does not.

## Process
Propose a plan first, then do it and show me the review file.
```

## Close the sprint
- Merge all PRs, run git checkout main and git pull, and confirm CI is green
- Run docker compose up --build and open http://localhost:5000/api/places?category=nature&limit=3
- Move the Sprint 1 issues to Done on the GitHub board
- Run git tag v0.2.0-sprint1 and git push --tags
- Tell me the sprint is closed and what is in docs/sprint-1-review.md, and we plan Sprint 2
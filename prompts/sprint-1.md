# Sprint 1 prompts for Claude Code

Start a fresh session. First message: Read CLAUDE.md and docs/design-brief.md, then wait. Paste one prompt at a time. Approve each plan before it codes. Do not start Prompt 1 until services/core-api/data/places.json has real places in it.

## Prompt 1: places API with filters

```
## Context
JamSphere, Sprint 1, stories S1-2 and S1-3. places.json now holds real places. Follow CLAUDE.md.

## User story
As a visitor, I want to filter places by what matters to me, so that I only see places that fit my day.

## Acceptance criteria
- [ ] GET /api/places supports query params: category, area, kid_friendly, senior_friendly, max_fee, season (month like dec), open_at (ISO datetime, checked against that weekday's opening_hours), and q (simple text match on name, tags, description)
- [ ] Params combine with AND. Unknown params are ignored. Bad values return 400.
- [ ] GET /api/places/<id> returns one place or 404
- [ ] All errors use the shape {"error": {"code": "...", "message": "..."}}
- [ ] Data access sits behind a small repository module (list, get) so the storage can change later without touching routes
- [ ] Tests cover each filter alone, combined filters, open_at edge cases (exactly at opening time, exactly at closing time, closed day, midnight crossing if any place has it), 400 and 404 cases
- [ ] The place validator still passes and still runs in CI

## Constraints
- No new dependencies. Do not change the place schema.

## Out of scope
- Database, recommender, optimizer.

## Process
Propose a plan first. After coding, run the tests, then explain how open_at is evaluated so I can explain it in an interview.
```

## Prompt 2: MySQL storage and seed script

```
## Context
JamSphere, Sprint 1, stories S1-4 and S1-5.

## User story
As the developer, I want places stored in MySQL, so that reports and admin features can be added later and the resume claim about MySQL is true.

## Acceptance criteria
- [ ] MySQL service added to docker-compose.yml with a named volume, credentials from .env, and .env.example updated
- [ ] SQLAlchemy models mirror the place schema exactly
- [ ] A seed script loads places.json into MySQL, runs validate_places first, and refuses to seed if validation finds errors
- [ ] The repository from Prompt 1 gets a MySQL implementation, selected by env var DATA_BACKEND=json or mysql, default json
- [ ] CI keeps using the json backend so it needs no database. The mysql backend is tested locally through docker compose, and the README says how.
- [ ] Re-running the seed script is safe (updates existing rows, no duplicates)

## Constraints
- Ask before adding any dependency other than sqlalchemy and a MySQL driver.
- API responses must stay identical across both backends.

## Process
Propose a plan first. After coding, bring everything up with docker compose, seed, hit /api/places and /api/places/<id>, and show me the results. Then explain the schema and the seed flow.
```
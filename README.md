# JamSphere

A day planner for visitors to Jamshedpur, India. Tell it how much time you have, who you are with, and what you like, and it builds a realistic, timed itinerary with travel times and fare ranges.

> Status: Sprint 0 (foundation). See `docs/backlog.md`.

## Why
Visitors to Jamshedpur usually have a few free hours, not a free week. Existing tools list places but do not plan around opening hours, travel time, season, or who is travelling.

## Architecture
```
frontend (React + Vite)
      |
      v
core-api (Flask)  ---- timeout + fallback ---->  ai-service (FastAPI)
 places, optimizer,                               recommender, LLM explanations,
 reports, admin, DB                               RAG chat
```
`core-api` works without `ai-service`. If the AI service is down, planning still returns a valid itinerary, only without personalised explanations.

## Quick start
```bash
cp .env.example .env
docker compose up --build
# core-api:   http://localhost:5000/health
# ai-service: http://localhost:8000/health
```

Run tests locally:
```bash
cd services/core-api && python -m pip install -r requirements.txt && python -m pytest -q
cd services/ai-service && python -m pip install -r requirements.txt && python -m pytest -q
```

## Data
All place data lives in `services/core-api/data/places.json`, verified by the author and stamped with `last_verified` and `verified_source`. Run `python validate_places.py` before committing data changes.

To spot-check places by hand (from `services/core-api`):
1. `python scripts/spotcheck_export.py --limit 30` writes `data/spotcheck.csv` (iconic places first). Open it in Excel and use `maps_link` to compare each row.
2. Fix only wrong cells. Hours are `06:00-12:00, 16:00-20:00` or `closed`; `n/a` marks exterior-only and event-based places. Set `checked` to `yes` and fill `my_source`.
3. `python scripts/spotcheck_import.py data/spotcheck.csv` imports checked rows as `spot-checked`. It refuses to write if any cell is invalid or validation fails, and keeps `data/places.json.bak`.

## Honest limitations
Filled in during Sprint 6 (fares are approximate, data is verified at a point in time, and so on).

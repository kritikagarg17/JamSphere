# CLAUDE.md: JamSphere

Read this file and `docs/design-brief.md` at the start of every session.

## What this project is
JamSphere is an itinerary planner for **visitors from outside Jamshedpur, India**. A visitor says how much time they have, who they are with, and what they like, and gets a realistic, timed plan with travel times, fare ranges, and a short "why this stop" explanation. It is a portfolio project for internship applications, so quality, evidence, and explainability matter more than feature count.

**Status:** Sprints 0 to 6 done; tag v1.0.0 after the Sprint 6 close PR. Visitor testing not yet done. See `docs/backlog.md` and `docs/sprint-6-review.md`.

## Architecture (two services, modular inside)
- `services/core-api` (Flask): places, filters, itinerary optimizer, visitor reports, admin, database. **Must work even when ai-service is down.**
- `services/ai-service` (FastAPI): recommender (scikit-learn), LLM explanations, RAG chat. Called by core-api over HTTP with a short timeout.
- `frontend` (React + Vite + Tailwind, react-leaflet for maps, shadcn/ui as the base, React Bits used sparingly).
- Inside each service, one folder per feature (`planner/`, `reports/`, `chat/`). Modules talk only through their public interface, so any module can be extracted into its own service later.

## Hard rules
1. **Never invent places.** The LLM may only mention places returned by the recommender. Validate every place ID in LLM output against the database and reject unknown ones.
2. **Graceful degradation.** If ai-service times out or fails, core-api still returns a valid itinerary without explanations. Test this.
3. Every place has last_verified, verified_source and verification (unverified, spot-checked or visited). Do not fabricate timings, fees, fares or coordinates. Use null and flag it when unknown. Never present an unverified place as verified, and show its verification status wherever last_verified is displayed. Places with access exterior_only or event_based are never treated as normally open or closed.
4. The optimizer must respect opening hours, visit duration, and travel time. Write tests for edge cases (closed place, impossible travel time, empty result).
5. No secrets in the repo. Use `.env`, and keep `.env.example` updated.
6. Do not add dependencies without asking and explaining why.
7. Follow `docs/design-brief.md` for all UI work. No generic template look.

## How to work
- **Plan first.** For any story, propose a short plan and wait for approval before coding.
- One user story per session or branch. Small commits using Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- Write tests with the code. Run them before saying a story is done.
- For UI work: run the app, take screenshots with Playwright, and critique them against the design brief before finishing. Check mobile width (375px) first.
- Use Context7 for current library docs rather than guessing APIs.

## Commands
- Core API tests: `cd services/core-api && python -m pytest -q`
- AI service tests: `cd services/ai-service && python -m pytest -q`
- Validate place data: `cd services/core-api && python validate_places.py`
- Run everything: `docker compose up --build`

## Definition of done (every story)
- Acceptance criteria met and tested
- Tests and CI pass
- No console errors; mobile layout checked (for UI)
- README or docs updated if behaviour changed
- Short summary of changes given

## Out of scope for now
User accounts, payments, booking, native apps, anything beyond Jamshedpur.

## Visual references
 Before any UI work, look at the images in docs/references/ and read docs/design-brief.md. The home page follows ref-1-home.jpg, the trip planner follows ref-2-planner.jpg, and featured places follow ref-3-featured.jpg. Copy layout and feel only, never names, logos or copy. After building a screen, take Playwright screenshots at 375px and 1280px, compare them with the matching reference, and fix the differences before saying the story is done.

 ## Output Style
 Be terse. Plans: at most 15 lines, never restate the task. After coding, report in at most 8 lines: files changed, tests run with the result, and anything needing my decision. No explanations unless I type "explain", and then at most 5 lines on the key logic. Never print file contents or diffs I did not ask for. Never read services/core-api/data/places.json whole; use head, a short script, or grep. Ask one question at a time and include your recommended default. Do not repeat anything already in CLAUDE.md.
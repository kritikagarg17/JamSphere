# Sprint 0 prompts for Claude Code

Paste these one at a time, in order. Approve each plan before it codes.

## Prompt 1: verify the starter kit

```
## Context
JamSphere (see CLAUDE.md and docs/design-brief.md). Sprint 0, story S0-1.
The repo already has a starter kit: two service stubs, Docker Compose, CI, a place validator, and docs.

## User story
As the developer, I want to confirm the foundation works, so that later sprints build on solid ground.

## Acceptance criteria
- [ ] `python -m pytest -q` passes in services/core-api and services/ai-service
- [ ] `python validate_places.py` runs clean on the empty places.json
- [ ] `docker compose up --build` starts both services; /health and /health/deps respond
- [ ] Any problem you find is fixed with a small commit, or listed for me if it needs a decision

## Constraints
- Do not add dependencies. Do not restructure folders.

## Process
Run everything, report what passed and failed, propose fixes first, then apply them.
Finally, explain how /health/deps demonstrates graceful degradation.
```

## Prompt 2: scaffold the frontend

```
## Context
JamSphere, Sprint 0, story S0-2.

## User story
As the developer, I want a frontend foundation that already reflects our design brief, so that screens built later look consistent and distinctive.

## Acceptance criteria
- [ ] `frontend/` created with Vite + React + Tailwind + shadcn/ui
- [ ] Colour tokens and fonts from docs/design-brief.md configured as theme tokens (no default shadcn look left)
- [ ] One placeholder home page using real JamSphere wording, checked at 375px and 1280px with Playwright screenshots
- [ ] `npm run build` passes and CI's frontend job picks it up

## Constraints
- Only these dependencies unless you ask first: react, vite, tailwindcss, shadcn/ui, lucide-react, react-router, react-leaflet, motion.
- No emoji as icons. No purple gradients.

## Out of scope
- Real screens (Sprint 3), API calls, React Bits components.

## Process
Propose the plan first. After building, screenshot the page, critique it against the design brief, fix what's off, and explain the folder structure.
```

## Prompt 3: GitHub board

```
## Context
JamSphere, Sprint 0, story S0-3.

## User story
As the developer, I want the backlog in GitHub issues, so that I can run the project agile-style.

## Acceptance criteria
- [ ] One GitHub issue per story in docs/backlog.md, titled with the story ID, labelled with the sprint, and with the acceptance criteria in the body
- [ ] Stories marked YOU get the label `me`

## Process
List the issues you will create and wait for my approval before creating anything.
```

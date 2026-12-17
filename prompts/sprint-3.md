# Sprint 3 runbook: Face (design system, screens, map, story)

Done when: at 375px and 1280px the app looks distinct from a template, a stranger can plan a day without help, every place page shows its verification status, the Story gallery and search work, the planner still works with ai-service stopped, and tag v0.4.0-sprint3 is pushed.

## Design in one paragraph
The frontend (React, Vite, Tailwind, shadcn/ui, react-leaflet, Motion) talks only to core-api. There is no login: a visitor lands on Home and plans a day; plans are remembered on their own device. Screens: Home, Discover, Place detail, Plan My Day, Jamshedpur Story. Desktop has a pill nav on top, phones have a bottom tab bar (Home, Discover, Plan, Story). Features that arrive later (why this stop, chat, report, share) get hidden slots behind a FEATURES flag object, so nothing dead shows.

## Palette decision (your colours merged into the paper look)
Paper stays the base so the app does not feel corporate. Your colours become the accents.
- paper #F2EADA, card #FAF5EA, white #FFFFFF, ink #231F1A, sepia #6B5B45 (secondary text)
- leaf #2F6B3A (greenery: primary buttons, filter rail), leaf-deep #1F4A2A, leaf-soft #DCE8D2
- steel #56626B (steel gray: icons, borders, secondary UI), steel-soft #D9DDDF
- volt #1D4ED8 (electric blue: links, focus rings, route line, water on the map)
- signal #C0301C (red: closed, errors, postmark ink)
- spark #F4E63A (neon yellow: highlight fill behind key words, iconic badge, numbered map pins; always with ink text; never as text colour or a large area)
Proportion: about 60% paper and white, 25% leaf and steel, 10% volt, 5% signal and spark. Check WCAG AA on every pair.

## Photos and content rules
- Photos only from you (own photos) or free-licence sources (Wikimedia Commons CC BY, CC BY-SA, public domain). No Adobe Stock, no Google or Instagram images. Every photo needs a credit and licence recorded.
- Claude Code never downloads images from the web. You put files in the frontend's public/photos folder (Claude Code will tell you the exact path) and fill a CSV.
- Story text needs a source. A place with no source shows no story, never invented text.
- AI-generated images are layout references only, never shown as real photos of Jamshedpur.
- Until real photos exist, every photo slot shows a pen-sketch placeholder, so nothing is blocked.

## Rules for every prompt
- Fresh Claude Code session in C:\JamSphere. First message: Read CLAUDE.md and docs/design-brief.md, then wait. Then /clear between stories.
- One prompt at a time. Read the plan, reply approved before it codes. One branch and one PR per prompt. Merge when CI is green, then git checkout main and git pull.
- Dependencies pre-approved for this sprint: react-router-dom, tailwindcss, shadcn/ui with its radix packages, lucide-react, motion, leaflet, react-leaflet, @fontsource packages for Bricolage Grotesque, Instrument Sans and IBM Plex Mono, vitest, @testing-library/react, @playwright/test (dev). Anything else: ask.
- React Bits: at most 3 components in the whole app, and only if the plan names which.

## Order
1. You: start collecting photos and story sources (see Your tasks). This runs alongside the prompts.
2. Claude Code: Prompt A (design system, shell, backlog update)
3. Claude Code: Prompt B (data for stories and photos, search, Discover, Place detail)
4. Claude Code: Prompt C (Plan My Day)
5. Claude Code: Prompt D (map)
6. Claude Code: Prompt E (Jamshedpur Story gallery)
7. Claude Code: Prompt E2 (Home v2, textures, moving navigation)
8. Claude Code: Prompt F (screenshot review and sprint review)
9. You: close the sprint
Later, not in this sprint: the 3D walking corridor for the Story page (see the note after Prompt E2).

## Prompt A: design system and layout shell

```
## Context
JamSphere, Sprint 3, story S3-1. The frontend folder already exists from Sprint 0. Follow CLAUDE.md and docs/design-brief.md. Look at the images in docs/references/ before any UI work. Branch feat/design-shell, open a PR.

## User story
As a visitor, I open the app and immediately see a distinctive, consistent Jamshedpur look with clear navigation, so I trust it and know where to go.

## Acceptance criteria
- [ ] Update docs/design-brief.md: replace the Colour tokens section with this palette and the 60/25/10/5 proportion rule: paper #F2EADA, card #FAF5EA, white #FFFFFF, ink #231F1A, sepia #6B5B45, leaf #2F6B3A, leaf-deep #1F4A2A, leaf-soft #DCE8D2, steel #56626B, steel-soft #D9DDDF, volt #1D4ED8, signal #C0301C, spark #F4E63A (highlight only, always with ink text, never text colour). Amber and rust are retired. Pins are spark fill with ink number. Route line is volt and dotted. Postmark ink is signal. Keep everything else in the brief.
- [ ] Tailwind theme holds these tokens. Fonts are self-hosted through @fontsource (no Google CDN). Verify AA contrast for each text and background pair used and list any pair that fails.
- [ ] react-router with routes: /, /discover, /places/:id, /plan, /story. A 404 page in the same style.
- [ ] Shell: desktop pill nav on top (Home, Discover, Plan my day, Story, Saved) and a search field slot; at widths under 768px a bottom tab bar (Home, Discover, Plan, Story) with 44px tap targets. Skip link, visible focus ring in volt.
- [ ] Base components: Button, Chip, Card, Postmark (circular SVG brand mark with text on a circle, used as the Last verified badge when given a date and status), VerificationBadge (unverified, spot-checked, visited, with the last_verified date), TypewriterFact (IBM Plex Mono label and value), SketchPlaceholder (pen-line SVG: steel works skyline, roundabout, Dalma ridge), Skeleton.
- [ ] Paper grain background using CSS only (no image file).
- [ ] src/lib/api.ts: typed fetch for the existing endpoints (places, zones, travel, itinerary) with the standard {error:{code,message}} shape. Dev proxy so /api goes to core-api on port 5000. A small banner when core-api is unreachable.
- [ ] src/lib/features.ts exports FEATURES = { whyThisStop:false, chat:false, report:false, share:false }. Components render those slots only when true.
- [ ] Home page v1: paper panel hero with the headline, one primary button "Plan my day", the postmark, a pen sketch, and a typewriter caption. It accepts an optional photo; with no photo it shows the sketch layout. Mobile: photo or sketch on top, panel below.
- [ ] Motion: one entrance sequence per page (headline lines rise in a clip mask about 90 ms apart, nav fades up after). prefers-reduced-motion shows the finished page.
- [ ] Update docs/backlog.md with these stories: S3-6 Jamshedpur Story gallery, S3-7 search and place stories data; S4-6 natural-language query parser and voice search (browser speech to text feeds the same parser); S5-6 visitor feedback with thumbs on plans and place comments; Later: visitor photo upload with admin moderation, photo search on the 13 iconic landmarks with a pretrained model and an honest accuracy number; and Planner: reserve a 45-minute food stop around 12:30 to 14:00 on days longer than 6 hours (if not already listed).
- [ ] Vitest tests for the components and the api client. CI passes.

## Constraints
- No dependency outside the pre-approved list. No lorem ipsum, use real Jamshedpur wording. Lucide icons only, one stroke weight. No gradients except subtle paper shading. Never display a raw ranking score anywhere.

## Process
Propose a plan first (at most 15 lines). After coding, run the app and tell me the three things you are least sure about.
```

## Prompt B: place stories, photos, search, Discover, Place detail

```
## Context
JamSphere, Sprint 3, stories S3-2 and S3-7. Follow CLAUDE.md and docs/design-brief.md. Branch feat/discover-places, open a PR. Prompt A is merged.

## User story
As a visitor, I can search and browse Jamshedpur, read about a place's history, culture and food, and see how trustworthy its information is.

## Acceptance criteria
- [ ] Two CSV files so I never edit JSON: services/core-api/data/place_media.csv (place_id, file, caption, credit, license, source_url) and services/core-api/data/place_stories.csv (place_id, history, culture, food_notes, source_url, source_note). Create both with headers and a few clearly marked example rows that the validator skips. Loader merges them into the place API response as photos[] and story{} (null when absent).
- [ ] The validator rejects a photo row without credit and licence, and a story row without source_url or source_note. Unknown place_id is an error. Tests included. places.json itself is not changed.
- [ ] GET /api/places supports q (case-insensitive keyword over name, area, tags and aliases, plural-tolerant like the baseline) together with existing filters. Tests.
- [ ] Search UI: field in the nav and on Discover, results as you type with a short debounce, keyboard shortcut / to focus, empty-result message that suggests a category.
- [ ] Discover screen: featured stack of circular thumbnails for iconic places (structure of ref-3-featured, active one larger, dots), a Best right now row (open at this moment per hours), category chips, a list/map toggle (map arrives in the next prompt; hide the toggle until then). Layout must differ from a plain card grid.
- [ ] Place detail: photo gallery with credit line under each photo (SketchPlaceholder when none), TypewriterFact rows (fee, duration, best season, hours with access label for exterior_only and event_based), a Story section (history, culture, food and authentic things) shown only for fields that have a source, with the source link, the Postmark badge with last verified date and VerificationBadge, a visible note when a place is unverified. Report and share slots stay hidden behind FEATURES.
- [ ] Tests for the loader, validator, q search and the main components. CI passes.

## Constraints
- Never invent story text or photo credits. No downloading images. Do not change places.json.

## Process
Propose a plan first. After coding, show me what the Place detail page shows for one place with a story row and one without.
```

## Prompt C: Plan My Day

```
## Context
JamSphere, Sprint 3, story S3-3. POST /api/itinerary exists (see README for the exact fields). Follow CLAUDE.md and docs/design-brief.md. Look at docs/references/ref-2-planner.jpg. Branch feat/plan-my-day, open a PR.

## User story
As a visitor, I fill in a short form and get a realistic timed plan for my day that I can understand and trust.

## Acceptance criteria
- [ ] Three-panel layout on desktop (filter rail, map area, results), following ref-2. Mobile: form in a bottom sheet, results as a timeline below, map shown above the timeline once the map prompt lands (leave a placeholder panel for now).
- [ ] Form: date, start time, end time, start zone (from /api/zones, shown with readable names), group chips from the values the API accepts, interest chips, max stops. Client-side checks mirror the API rules and show friendly messages; 400 errors from the API are mapped to the field.
- [ ] Results timeline: for each stop show arrive and depart times, place name and area, visit minutes, any wait, access label for exterior_only, VerificationBadge, and the leg into the stop with mode icon, minutes range, fare range and the mode_reason sentence. Show suggested_departure as a banner when it differs from the start time. Show the total fare range labelled estimated travel cost, finish time and return to start zone.
- [ ] Show source honestly: a small note "Ranked with the AI recommender" or "Basic ranking used (AI service unavailable)". Always show the approximate-times note and the unverified warning when verification_mix has unverified stops.
- [ ] A collapsed "Why some places are missing" list built from dropped with plain-language reasons, and the filtered_counts.
- [ ] Never display score or objective. whyThisStop slot stays hidden behind FEATURES.
- [ ] The Your journey step bar (Choose, Shape, Review) reflects state. Loading shows the sketch skeleton. Empty plan shows a helpful message (no places fit, try a wider time window).
- [ ] The last 5 plans are remembered in localStorage (wrapped in try/catch, page works without it) and listed under Saved in the nav.
- [ ] Tests with mocked API: happy path, 400, empty plan, baseline source, suggested_departure. CI passes.

## Constraints
- Do not change backend behaviour. If you find an API gap, list it and ask.

## Process
Propose a plan first. After coding, show me the screen at 375px and 1280px for the Tatanagar Station, seniors and kids request.
```

## Prompt D: map

```
## Context
JamSphere, Sprint 3, story S3-4. Follow CLAUDE.md and docs/design-brief.md (Map section). Branch feat/map, open a PR. Prompts B and C are merged.

## User story
As a visitor, I see my plan and the places on a map so I understand where I am going.

## Acceptance criteria
- [ ] react-leaflet with OpenStreetMap tiles and a visible OSM attribution. No tile provider that needs an API key. Muted tint toward volt through CSS. Add a short note in docs/ that the public OSM tile server has a usage policy and a keyed provider is needed before a public launch.
- [ ] Plan map: numbered pins (spark fill, ink number, label), a dotted volt line between stops in visit order that draws on when a plan arrives, and a start and end marker. The line is straight, not a road route, and the map shows a small label "approximate route". Bounds fit the stops.
- [ ] Discover map view enabled by the toggle: all places as small pins by category, popup with name, area, verification badge and a link to the place page. Performance fine with 131 markers.
- [ ] Clicking a timeline stop highlights its pin and the reverse. Keyboard accessible, pins have labels for screen readers.
- [ ] If tiles fail to load, show a plain message and keep the list usable. prefers-reduced-motion skips the draw-on.
- [ ] Place detail gets a small map. Tests for the marker data builders. CI passes.

## Constraints
- No routing API. No new dependency beyond leaflet and react-leaflet.

## Process
Propose a plan first. After coding, show me the plan map and the Discover map at 375px and 1280px.
```

## Prompt E: Jamshedpur Story gallery

```
## Context
JamSphere, Sprint 3, story S3-6. Reference idea: a walk through framed photos along a gallery, as in the MotionSites print-gallery design (motion and structure only, do not copy its look, name or code). Follow CLAUDE.md and docs/design-brief.md. Branch feat/story-gallery, open a PR.

## User story
As a visitor, I learn the history and culture of Jamshedpur before choosing places, in a way that is pleasant to explore.

## Acceptance criteria
- [ ] Content comes from services/core-api/data/story_chapters.csv (id, order, title, year, text, photo_file, credit, license, source_url) served by GET /api/story. The validator rejects chapters without source_url, and photos without credit and licence. Create the file with headers and clearly marked draft example rows. Never invent history: chapters are only what I supply.
- [ ] /story shows a 2D gallery: framed photos on a paper wall that the visitor moves through by scrolling sideways, dragging, arrow keys or the on-screen arrows, with gentle parallax between frames. Clicking a frame opens the chapter page (title, year, text, photo with credit, source link, and links to related places by id when given).
- [ ] A Gallery / List toggle like the reference; the list view is the accessible default for screen readers and for prefers-reduced-motion.
- [ ] Phone layout: vertical scroll of frames, same chapter page. A SketchPlaceholder shows where a photo is missing.
- [ ] The Home page links to the Story with one line of copy. Tests. CI passes.
- [ ] Do not build a 3D version. Note in docs/ that a three.js corridor is a possible later upgrade and what it would cost on phones.

## Constraints
- No new dependency (Motion is enough). No images downloaded.

## Process
Propose a plan first. After coding, show me the gallery and one chapter page at 375px and 1280px.
```

## Prompt E2: Home v2, textures, moving navigation

```
## Context
JamSphere, Sprint 3, story S3-8. Prompts A to E are merged. Look at docs/references/ref-1-home.jpg and ref-3-featured.jpg again. Idea for the busy front page: a tourism site whose home page is full of categories and links; here it must feel like a postcard, not an icon grid. Follow CLAUDE.md and docs/design-brief.md. Branch feat/home-v2, open a PR.

## User story
As a visitor, I understand within seconds what JamSphere offers, where to start, and how far to trust it.

## Acceptance criteria
- [ ] Home keeps the ref-1 postcard hero. Below it, in this order: Browse by mood (one stamp-shaped tile per category with its real place count from the API, each linking to /discover with that category selected; tile shape made with CSS, perforated edge, slight tilt, no emoji); Iconic places (the featured stack from Discover, reused); Plan my day in three steps (Choose, Shape, Review) with the primary button; a Story teaser that shows one chapter only if story chapters exist; and How we label information (explains Unverified, Spot-checked, Visited and that times and fares are approximate, in plain words).
- [ ] The layout differs from section to section (no identical card grid repeated). 375px has no horizontal scroll and tap targets are at least 44px.
- [ ] Texture: a paper grain exists already; add a subtle grain overlay on photos with CSS (a pseudo-element above the image), never by modifying the image files. A React Bits Noise component may be used only if the plan names it and it counts toward the limit of 3.
- [ ] Moving navigation: the pill nav's active highlight slides between items (Motion layout animation); the bottom tab bar highlight moves the same way; route changes use a short fade. Nothing loops. prefers-reduced-motion turns all of it off.
- [ ] No claim in copy that is not backed by data. Tests for the mood tiles (counts, links) and for reduced motion. CI passes.

## Constraints
- No new dependency (Motion and CSS only). No images downloaded.

## Process
Propose a plan first. After coding, show me Home at 375px and 1280px.
```

Note on the 3D corridor: the MotionSites print-gallery idea (a first-person curved gallery you walk through) needs three.js, which is heavy on phones. The Story page from Prompt E is the 2D version and stays as the fallback for phones and reduced motion. Plan the 3D version after Sprint 6 as an optional upgrade, only if time is left.

## Prompt F: screenshot review and sprint review

```
## Context
JamSphere, Sprint 3, story S3-5 and sprint close. Follow CLAUDE.md and docs/design-brief.md. Branch feat/screenshot-review, open a PR. All earlier Sprint 3 PRs are merged.

## Acceptance criteria
- [ ] Playwright tests that open Home, Discover, a place page, Plan My Day with a generated plan, Story and a chapter at 375px and 1280px and save screenshots to docs/screenshots/. One end-to-end test plans a day through the UI against a running core-api, and another does it with ai-service stopped.
- [ ] Review each screenshot against docs/design-brief.md and the three references. List every deviation, fix the cheap ones, and put the rest in docs/sprint-3-review.md as numbered items.
- [ ] Run an accessibility check (axe through Playwright) on each screen and fix serious issues. Check no horizontal scroll at 375px and tap targets of at least 44px.
- [ ] README gets a Screens section with 4 screenshots. docs/backlog.md marks S3-1 to S3-7 done with PR links.
- [ ] docs/sprint-3-review.md: what shipped, test counts, deviations, honest limits (unverified data, approximate travel, straight-line routes, OSM tile policy, placeholder photos where used), and what Sprint 4 needs from me.

## Process
Propose a plan first. After coding, show me the review list.
```

## Your tasks during the sprint
- Photos: make a list of the 13 iconic places first. For each, use your own photo or find one on Wikimedia Commons (search Jamshedpur or the place name; accept only CC BY, CC BY-SA or public domain). Save files with the place id as the name. Fill place_media.csv: place_id, file, caption, credit, license, source_url. A hero photo of the city is the most valuable single image.
- Story sources: pick 6 chapter topics (for example the founding, Jamsetji Tata, the steel works, planned town design, Jubilee Park, Dalma and the forest, food culture). For each, find a trustworthy page (Tata Steel, Wikipedia, a museum or government page), write 3 to 5 sentences in your own words, and fill story_chapters.csv with the source link. For the 13 iconic places, do the same in place_stories.csv.
- Review each PR's screenshots on your phone width and tell me what feels off.

## Close the sprint
- Merge all PRs and confirm CI is green on main.
- Run docker compose up --build, open the app, plan a day once with ai-service running and once after docker compose stop ai-service. Both must work and the second must show the basic ranking note.
- Run git fetch origin, then git tag v0.4.0-sprint3 on the merge commit shown by git log -1 origin/main, then git push origin v0.4.0-sprint3.
- Tell me the sprint is closed and we plan Sprint 4, the AI layer.
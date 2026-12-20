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
- [x] Planner: (CC) Food stop: when the day is longer than 6 hours, reserve a 45-minute food stop that starts between 12:30 and 14:00 (a food place from the ranked list if one fits, otherwise a marked free slot), with optimizer tests. ([#39](https://github.com/kritikagarg17/jamsphere/pull/39))
- [x] API: (CC) `GET /api/interests` returning the interest words the ranker understands, each with how many places match, so the planner chips come from data instead of the hardcoded list in `frontend/src/lib/planForm.ts`.
**Done when:** it looks distinct at 375px and 1280px, and a stranger can plan a day without help.
**Status: done.** 11 brief deviations stay open. See `docs/sprint-3-review.md` and `docs/screenshots/`.

## Sprint 4: AI layer
- [x] S4-1 (CC) ai-service: LLM explanations grounded on the shortlisted places ([#43](https://github.com/kritikagarg17/jamsphere/pull/43); see `docs/ai-layer.md`)
- [x] S4-2 (CC) Validation step: reject any place ID not in the database ([#43](https://github.com/kritikagarg17/jamsphere/pull/43), [#45](https://github.com/kritikagarg17/jamsphere/pull/45))
- [x] S4-3 (CC) core-api to ai-service client with timeout and fallback (itinerary without explanations) ([#43](https://github.com/kritikagarg17/jamsphere/pull/43))
- [x] S4-4 (CC) RAG chat over curated local notes (YOU write the notes: transport, seasons, tips). `/ask`, answers from `data/local_notes.csv` only; see `docs/ask.md` and `docs/sprint-4-eval.md` ([#46](https://github.com/kritikagarg17/jamsphere/pull/46), [#47](https://github.com/kritikagarg17/jamsphere/pull/47), [#48](https://github.com/kritikagarg17/jamsphere/pull/48), [#50](https://github.com/kritikagarg17/jamsphere/pull/50))
- (CC) Small fix for later: `explain.check` (plan reasons) lets an invented name through at a sentence start when its last word is a safe word ("Riverside Lake is close by"). Use the stricter `unknown_name_strict` rule Ask uses, keep 0 false rejections in the harness. See `docs/sprint-4-eval.md`, Ask limits.
- [x] (YOU) Confirm the 3 expected ids marked `check` in `services/core-api/data/chat_eval_questions.csv` (confirmed: n02, none, none)
- (YOU) Write a held-out set of chat questions (the 40 were used to tune)
- [x] S4-5 (CC) Hallucination test harness over 100 generated itineraries (see `docs/sprint-4-eval.md`; both findings fixed) ([#44](https://github.com/kritikagarg17/jamsphere/pull/44), [#45](https://github.com/kritikagarg17/jamsphere/pull/45))
- [x] (CC) Ask: hybrid semantic retrieval (Cloudflare Workers AI bge-m3 embeddings after word matching, off by default), "Closest topics" buttons, and a 627-question dev/frozen eval set. See `docs/ask.md` and `docs/sprint-4-eval.md`. ([#49](https://github.com/kritikagarg17/jamsphere/pull/49))
- [x] (YOU) Run `powershell -ExecutionPolicy Bypass -File scripts\ask-semantic-setup.ps1`, then set `EMBEDDINGS_ENABLED` to `"true"` in `render.yaml` and commit `note_vectors.json`, `chat/config.py` and the two docs.
- (CC, later) Ask misses after the semantic change. No more word-list or threshold tuning this sprint. Two general safety rules (bare numbers, arithmetic and "current X" questions; permission questions need the activity in the note) cut word matching's frozen false answers from 6 to 1. Left: "What fish is sold at Chandil?" gets the Chandil note. Cost: "What is 112?" (3 questions) no longer matched by words. Frozen-half misses with the real model:
<!-- semantic-misses:start -->
Frozen half, hybrid: 59 answerable questions missed, 2 false answers.
- (en) Which airline flies to Sonari? — expected n01, got no note
- (hi) जमशेदपुर का अपना एयरपोर्ट कौन सा है? — expected n01, got no note
- (hinglish) bhubaneswar se jamshedpur flight kitne der ki hai — expected n01, got no note
- (hinglish) sonari se kaun si airline udti hai — expected n01, got no note
- (hinglish) bhubaneswar jamshedpur direct flight hai? — expected n01, got no note
- (hi) बिरसा मुंडा हवाई अड्डा से जमशेदपुर कितने घंटे लगते हैं? — expected n02, got no note
- (hi) जमशेदपुर के पास सबसे बड़ा एयरपोर्ट कौन सा है? — expected n02, got no note
- (hi) नजदीकी बड़ा हवाई अड्डा कौन सा है? — expected n02, got no note
- (hinglish) ranchi airport se gaadi se kitne ghante — expected n02, got no note
- (hinglish) ranchi tak flight phir jamshedpur kaise jaye — expected n02, got no note
- (hinglish) nearest bada airport ranchi hai kya — expected n02, got no note
- (en) jamshedpur railway stn name — expected n03, got no note
- (en) Which railway zone is Tatanagar in? — expected n03, got no note
- (hinglish) tatanagr station kaha hai — expected n03, got no note
- (hi) क्या डिमना चौक से रांची की बस मिलती है? — expected n04, got no note
- (hinglish) ranchi ke liye bus kahan se milegi — expected n04, got no note
- (hinglish) bus se ranchi kitne ghante — expected n04, got no note
- (en) What is the weather like in winter? — expected n06, got no note
- (hinglish) kis mahine aana sahi rahega — expected n06, got no note
- (hinglish) best season konsa hai ghoomne ka — expected n06, got no note
- (hinglish) garmi me aana thik hai kya — expected n06, got no note
- (hinglish) december me jaana acha hai kya — expected n06, got n01
- (en) What happens on Founder's Day in Jamshedpur? — expected n07, got no note
- (hi) 3 मार्च को जमशेदपुर में क्या होता है? — expected n07, got no note
- (hi) जमशेदजी टाटा की याद में कौन सा उत्सव होता है? — expected n07, got no note
- (hinglish) founders day lighting dekhne ka time kya hai — expected n07, got no note
- (hinglish) fondrs day jamshedpur — expected n07, got no note
- (hi) दलमा जाने का सबसे अच्छा मौसम कौन सा है? — expected n09|n06, got no note
- (hinglish) dalma sanctuary kitna bada hai — expected n09, got no note
- (hinglish) dalma pahad kitna uncha hai — expected n09, got no note
- (hi) जुबली पार्क कब बना था? — expected n10, got n07
- (hi) म्यूजिकल फाउंटेन का टिकट अलग है क्या? — expected n10, got no note
- (hinglish) fountain show ka ticket alag hai? — expected n10, got no note
- (hinglish) laser show ka time kya hai — expected n10, got no note
- (hinglish) bhuvneshwari temple kahan hai — expected n12, got no note
- (hinglish) jamshedpur ki sabse unchi jagah — expected n12, got no note
- (hinglish) buzurgo ke saath bhuvaneshwari mandir ja sakte hai? — expected n12, got no note
- (hinglish) chandil dam boating kis mausam me — expected n13, got no note
- (en) What is 112? — expected n14, got no note
- (hinglish) aag lagne pe kaun sa number — expected n14, got no note
- (hinglish) 112 kya hai — expected n14, got no note
- (hinglish) emergency me madad kaise milegi — expected n14, got n18
- (en) How old is the steel plant? — expected n15, got no note
- (hi) जमशेदपुर नाम कब रखा गया? — expected n15, got no note
- (hinglish) jamshedpur ka purana naam kya tha — expected n15, got no note
- (hinglish) pehla steel kab bana tata me — expected n15, got no note
- (en) Which part of the city is Jugsalai in? — expected n16, got no note
- (hi) जमशेदपुर के मुख्य इलाके कौन से हैं? — expected n16, got no note
- (hinglish) jubilee park kis area me hai — expected n16, got no note
- (hinglish) jamshedpur ke main area kaun se hai — expected n16, got no note
- (hinglish) sonari se adityapur kaise jude — expected n16, got no note
- (en) Good place for a family day out by a lake? — expected n17, got no note
- (hinglish) family ke saath picnic kahan — expected n17, got no note
- (hinglish) hudko lake — expected n17, got no note
- (hinglish) picnic manane ki jagah — expected n17, got no note
- (en) tata main hospitl location — expected n18, got no note
- (hi) एमजीएम अस्पताल कहाँ है? — expected n18, got no note
- (hi) सदर अस्पताल कहाँ है? — expected n18, got no note
- (hinglish) tmh kahan hai — expected n18, got no note
- (false answer) Is Hudco Lake safe at night? — got n17
- (false answer) What fish is sold at Chandil? — got n13
<!-- semantic-misses:end -->
- [x] S4-6 (CC) Natural-language query parser and voice search (browser speech to text feeds the same parser) ([#41](https://github.com/kritikagarg17/jamsphere/pull/41), [#42](https://github.com/kritikagarg17/jamsphere/pull/42); see `docs/query-parser.md`)
**Done when:** the planner works with ai-service stopped, and zero invented places appear in tests.
**Status: done.** Final Ask numbers and limits in `docs/ask.md`, Limits. Still open from Sprint 4:
- (CC) Plan reasons name gap: `explain.check` still lets an invented name through at a sentence start when its last word is a safe word (the "Small fix for later" above).
- (CC) Ask: about 1 in 4 answerable questions still get no note (hybrid frozen recall 74.8%; words only 68.4%). See the frozen-half misses above.
- (CC) Ask: Hinglish verb forms the terms list does not know, for example "ranchi ke liye bus kahan se milegi" (expected n04, no note).
- (CC) Ask: word matching false answers on questions worded with a note's place but about something no note covers, for example "What fish is sold at Chandil?" (gets n13).
- (YOU) Ask eval: the frozen half was partly touched while tuning, so it is no longer a clean test. Real visitor testing in Sprint 5 is the untouched test.
- (CC) Ask eval: re-measure hybrid on the frozen half; its numbers (recall 74.8%, wrong-note 1.3%, false-answer 2.5%) were measured before PR 50.
- (CC) CI: Playwright e2e tests do not run in CI, only locally.
- [x] (CC) Docs: `docs/screenshots/` has no footer screenshot. `e2e/screens.e2e.ts` now captures `footer-375.png` and `footer-1280.png` ([#65](https://github.com/kritikagarg17/jamsphere/pull/65)).
- Best Practices 96 on /plan (PageSpeed mobile) is accepted. Likely cause: map tiles at 1x on high-density screens; sharper tiles would double tile requests against the free MapTiler quota.
- (YOU) Ask: "Where is the zoo?" gets no note. Note n08 needs a verified location line from an official source; then rerun `scripts/ask-semantic-setup.ps1`. No code change.
- Ask: "Is Dalma worth visiting?" stays a no-note answer on purpose: it asks for an opinion, and the notes hold none.
- Ask: after n08 gained the verified location sentences (20 Dec 2026), "Which animals can I see?" and "What wild animals are there?" no longer show n08 as "also in our notes" (0.059 against the 0.060 cut-off); not tuned, per the stopping rule.

## To verify by hand (from the PR 38 honesty scan)
- [x] (CC) **Figures in place descriptions with no recorded source.** Unsourced figures, records and founder names removed or softened in 55 descriptions; figures with a source in `place_stories.csv` or `local_notes.csv` kept. `tests/test_description_figures.py` fails if a description gains a figure without a source.
- (YOU) **Sources of the 97 unverified places.** The app now labels `verified_source` on an unverified place "Details first gathered from" (Spot-checked and Visited places keep "Source"), so it no longer reads as a check. It is still where the details were first gathered (for example Justdial or local city directories): spot-check these places against a named source to move them to Spot-checked. Place ids: `jubilee-park`, `dimna-lake`, `jayanti-sarovar-jubilee-lake`, `sir-dorabji-tata-park`, `sumant-moolgaokar-park-telco-park`, `subarnarekha-marine-drive-walk`, `birsanagar-sunday-park-zone-1b-park`, `chandil-dam`, `burudih-lake`, `beldih-lake`, `baridih-recreation-park`, `subarnarekha-gandhi-ghat`, `palna-dam`, `phuldungri-hillock`, `patamda-rural-valley-hills`, `russi-modi-centre-for-excellence-rmce`, `tribal-culture-centre-tcc`, `bhuvaneshwari-temple`, `golpahari-temple-pahari-maa-mandir`, `rankini-mandir-jadugora`, `st-george-s-church`, `bistupur-jama-masjid`, `parsi-fire-temple-agiary-exterior-view`, `keenan-stadium`, `jrd-tata-sports-complex`, `amadubi-rural-tourism-village`, `xlri-xavier-school-of-management-campus`, `surya-mandir-sun-temple`, `sai-baba-temple-kagalnagar`, `ram-mandir-bistupur`, `kali-bari-mandir-bistupur-northern-town`, `pardih-kali-mandir-prachin-kali-mandir`, `shyama-kali-mandir-burmamines`, `ayyappa-temple-bistupur`, `birla-temple-cable-town`, `beldih-baptist-church`, `sakchi-jama-masjid`, `bharat-sevashram-sangha`, `the-madrasi-hotel`, `caf-regal-bharucha-building`, `brubeck-bakery-caf`, `bistupur-khau-gali`, `sakchi-khau-gali-street-food-hub`, `novelty-restaurant`, `bhatia-milk-shake`, `d-road-shingara-stall`, `frank-s-chinese`, `anand-veg-restaurant`, `binod-pav-bhaji`, `prabir-s-egg-roll`, `gopal-dosa-manohar-chaat`, `le-bon-caf-bakery`, `equinox-restaurant`, `cinnamon-the-sonnet-hotel`, `zodiac-little-italy-fortune-centre-point`, `zirca-the-alcor-hotel`, `bon-appetit`, `the-blue-diamond-bistupur`, `the-blue-diamond-sakchi`, `dosa-king`, `softy-corner`, `pind-balluchi`, `mocha-caf-bar`, `guild-45`, `moon-brewery-restaurant`, `chai-break-caf-bar`, `the-chocolate-room`, `brewer-s-the-coffee-bar`, `brown-town-roastery-caf`, `new-chappan-bhog`, `mithila-sweets-bakery`, `kewat-litti`, `tandoori-hut-south-park`, `madrasi-sammelani-canteen`, `al-karim-food-van-beldih-lake`, `tata-steel-zoological-park`, `bistupur-main-market-kamani-centre`, `sakchi-bazaar`, `jamshedpur-coin-museum-numismatic-society`, `jus-jumpin-smaaash-gaming-arena`, `golmuri-golf-course-view-heritage`, `sonari-airport-aero-club-viewpoint`, `chandra-pacific-mall`, `nagarmal-shopping-mall`, `kadma-market`, `jugsalai-chowk-bazaar`, `kharangajhar-market`, `rabindra-bhavan-tagore-society`, `united-club-northern-town-boulevards`, `dalma-wildlife-sanctuary-hilltop-shiva-temple`, `dalma-trekking-trail-makulakocha-to-pindrabera`, `dharagiri-falls`, `tata-steel-adventure-foundation-tsaf-climbing-wall`, `satbahini-waterfall`, `jubilee-park-marine-drive-dawn-cycling-loop`, `pindrabera-forest-rest-house-viewpoint`, `dimna-patamda-scenic-foothill-cycling-drive`.

## Sprint 5: Trust and PWA
- [x] S5-1 (CC) Last-verified badge and staleness warning. **Done differently** ([#10](https://github.com/kritikagarg17/jamsphere/pull/10)): `VerificationBadge` shows status and last checked date everywhere; no age-based staleness warning.
- [x] S5-2 (CC) One-tap visitor reports (open, crowded, closed) with rate limiting. **Done differently** ([#53](https://github.com/kritikagarg17/jamsphere/pull/53), [#54](https://github.com/kritikagarg17/jamsphere/pull/54)): pre-filled Google Form and weekly digest, no in-app report.
- [x] S5-3 (CC) Save and share itinerary by link. **Done** ([#34](https://github.com/kritikagarg17/jamsphere/pull/34); link tests and fixes [#67](https://github.com/kritikagarg17/jamsphere/pull/67)).
- [x] S5-4 (CC) PWA with offline itinerary: offline use and new app icons ([#58](https://github.com/kritikagarg17/jamsphere/pull/58); see `docs/offline.md`)
- S5-5 (CC) Admin page for places and reports. **Dropped:** reports live in a Google Sheet and places are edited in `places.json` under the validator, so a page would add auth and attack surface for one editor.
- [x] S5-6 (CC) Visitor feedback: thumbs up or down on plans, and comments on places. **Done differently** ([#53](https://github.com/kritikagarg17/jamsphere/pull/53)): the same Google Form takes feedback on plans and places; no thumbs or public comments.
- [x] (CC) Home speed: faster LCP, no layout shift, route chunks, asset caching ([#52](https://github.com/kritikagarg17/jamsphere/pull/52))
- [x] (CC) Report links to the feedback Google Form (Ask, place pages, footer) ([#53](https://github.com/kritikagarg17/jamsphere/pull/53))
- [x] (CC) Reports process and weekly digest (see `docs/reports.md`) ([#54](https://github.com/kritikagarg17/jamsphere/pull/54))
- [x] (CC) Browse-intent block in Ask: browsing and listing questions get Discover and Plan my day ([#55](https://github.com/kritikagarg17/jamsphere/pull/55))
- [x] (CC) Digest header matching ([#56](https://github.com/kritikagarg17/jamsphere/pull/56))
- [x] (CC) Back-button history for Ask and Describe your day ([#57](https://github.com/kritikagarg17/jamsphere/pull/57))
- [x] (CC) Header emblem ([#59](https://github.com/kritikagarg17/jamsphere/pull/59))
- [x] (CC) User testing kit (see `docs/user-testing.md`) ([#60](https://github.com/kritikagarg17/jamsphere/pull/60))
**Done when:** a saved itinerary opens in airplane mode.
**Status: closed.** See `docs/sprint-5-review.md`. Still open from Sprint 5:
- [x] (CC) Story chapters open offline: the service worker caches `GET /api/story` like the other API paths ([#67](https://github.com/kritikagarg17/jamsphere/pull/67)).
- [x] (CC) The planner refuses a day before today in India time, in the form and in core-api (400); today stays allowed ([#67](https://github.com/kritikagarg17/jamsphere/pull/67)).
- The time form cannot enter 24:00.
- [x] (CC) Playwright test opens a saved plan's link on a device without the plan; the page now also offers Plan my day ([#67](https://github.com/kritikagarg17/jamsphere/pull/67)).
- [x] (CC) Playwright test opens a share link with the server unreachable; the page now offers Try again ([#67](https://github.com/kritikagarg17/jamsphere/pull/67)).
- The offline "Reporting needs a connection" Playwright check failed once on 20 Dec and passed on rerun (possible flake). Separately, the offline place-page check raced: it left the place page before the place's API answer was cached; fixed in perf/home-images by waiting for that answer.
- "Is Jubilee Park free?" returns the Jubilee Park note, which does not say whether entry is free; needs a verified entry line from an official source chosen by the owner.

## Later
- (CC) Visitor photo upload with admin moderation
- (CC) Photo search on the 13 iconic landmarks with a pretrained model, reported with an honest accuracy number

## Sprint 6: Proof
- (YOU) Ask chat: write a third fresh set of 15 to 20 questions, not shown to Claude before it is scored; fresh sets 1 and 2 are now tuned dev sets. Include questions worded with a place name but about something no note covers.
- [x] S6-1 (YOU) Write 50 visitor scenarios. **Done differently** ([#62](https://github.com/kritikagarg17/jamsphere/pull/62)): 4 scenarios run against the real API with a rerun script, in `docs/scenarios.md`.
- S6-2 (CC) Evaluation script: keyword vs recommender vs recommender plus optimizer, on relevance and feasibility. **Dropped for v1.0.0:** no labelled relevance set exists to score against; feasibility is already covered by optimizer tests and the 100-itinerary harness. Needs visitor-labelled data first.
- [x] S6-3 (CC) Deploy (frontend on Cloudflare Pages, services on Render free) and a production Docker setup; see `docs/deploy.md` ([#33](https://github.com/kritikagarg17/jamsphere/pull/33), [#36](https://github.com/kritikagarg17/jamsphere/pull/36)). **Live:** https://jamsphere-jamshedpur.pages.dev
- S6-4 (YOU) Test with 15-20 real people and record feedback. **Not done yet:** kit ready in `docs/user-testing.md`; no visitor has been tested.
- [x] S6-5 (YOU) README with architecture diagram, case study, 90-second demo video, resume bullets using real measured numbers. **Done differently** ([#63](https://github.com/kritikagarg17/jamsphere/pull/63)): README with Mermaid diagram, honest numbers and limits; no demo video or resume bullets in the repo.
- [x] (CC) Planner scenarios with real API output ([#62](https://github.com/kritikagarg17/jamsphere/pull/62))
- [x] (CC) README rewrite ([#63](https://github.com/kritikagarg17/jamsphere/pull/63))
- [x] (CC) Unsourced figures removed from place descriptions ([#64](https://github.com/kritikagarg17/jamsphere/pull/64))
- [x] (CC) WebP for Home photos, footer screenshot test, offline test race ([#65](https://github.com/kritikagarg17/jamsphere/pull/65))
- [x] (YOU) Verified location lines for zoo note n08 ([#66](https://github.com/kritikagarg17/jamsphere/pull/66))
- [x] (CC) Story offline, past dates, plan link tests ([#67](https://github.com/kritikagarg17/jamsphere/pull/67))
- [x] (CC) Dotted Jubilee Park background picture ([#68](https://github.com/kritikagarg17/jamsphere/pull/68))
- [x] (CC) Story chapters open offline from every view ([#69](https://github.com/kritikagarg17/jamsphere/pull/69))
**Done when:** live link, real evaluation numbers, honest limitations section.
**Status: closed; v1.0.0.** See `docs/sprint-6-review.md`. Visitor testing (S6-4) is not yet done.

### Problems seen in `docs/scenarios.md` (PR 62), not yet fixed
- (CC) Planner leaves time unused while dropping places "did not fit" (scenario b, day 1 ends 15:26 of 18:00).
- (CC) A free lunch break with no place counts toward `max_stops`.
- (CC) Same-zone legs show fare ₹0–100 and a fixed 10–10 minutes; a ₹0 auto fare is not realistic.
- (CC) The legs list holds a "→ Lunch break" pseudo-leg (mode `none`, 0–0 min, ₹0–0).
- (CC) The plan waits (21 min in scenario b, day 2) to start a lunch break that is not at a place.
- (CC) Weak interest matches: a gaming arena as a "food" stop; `why` lines name tags the visitor did not ask for.
- (CC) No end buffer before the end time (for example to catch a train).
- (YOU) Most scenario stops are unverified places (flagged, but common).
- (CC) The planner cannot take party size, ages, walking effort, multi-day trips or arrival ("pahunchenge" ignored).
- (CC) Lunch note says "45-minute lunch" while the stop shown is 50 or 60 minutes.
- (CC) Cab-only legs make the senior half-day plan the most expensive though it is the shortest.

# Sprint 2 review: Brain

Closed 2026-12-16. Goal: itineraries are always feasible against the data. **Met for the data we have.** Every stop sits inside its opening hours, every leg uses the high travel estimate, and every trip gets back to its start zone by the end time. A 500-case property test and a brute-force comparison check this. "Feasible against the data" is not the same as feasible on the ground: see Honest limits.

## What shipped
| Story | What | PR |
|---|---|---|
| S2-1 | Keyword baseline ranker. It is the fallback and the yardstick for the recommender. | [#6](https://github.com/kritikagarg17/jamsphere/pull/6) |
| S2-2 | TF-IDF recommender in ai-service. core-api calls it with a 3 s timeout, checks every returned id against the ids it sent, and falls back to the baseline on any failure. | [#7](https://github.com/kritikagarg17/jamsphere/pull/7) |
| S2-3 | 12-zone travel matrix (66 pairs) and an area-to-zone map, plus `GET /api/travel` and `GET /api/zones` | [#5](https://github.com/kritikagarg17/jamsphere/pull/5) |
| S2-4 | Exact-search day optimizer: opening hours and split shifts, travel-mode rules, travel penalty, a reason for every dropped place | [#8](https://github.com/kritikagarg17/jamsphere/pull/8) |
| S2-5 | `POST /api/itinerary`: validation, hard filters with `filtered_counts`, recommender or baseline, optimizer, `verification_mix`. A first stop that opens late now moves the departure (`suggested_departure`) instead of emptying the plan. | [#9](https://github.com/kritikagarg17/jamsphere/pull/9) |

## Tests
- core-api: **769 tests**. 764 pass and 5 skip (the MySQL integration tests, which need `MYSQL_TEST_URL`). Sprint 1 had 85. Most of the growth is generated cases: 500 seeds of the opening-hours property test and 15 brute-force checks in `test_optimizer.py` (565 tests in that file). `test_itinerary_api.py` adds 41.
- ai-service: **28 tests**, all passing (Sprint 1: 1).
- Graceful degradation: `test_end_to_end_real_data_ai_service_stopped` points core-api at a port nothing listens on. It still gets a valid itinerary from the real `places.json`, with `source: "baseline"`.
- `validate_places.py`: 131 places, no errors.

## What we learned
- **Ranking changes the day more than the optimizer does.** Same three requests, recommender vs baseline: the couple's heritage and food day started at Birla Temple instead of Bistupur Jama Masjid, and the solo sunrise morning had only one stop in common (Bhuvaneshwari Temple). So S6-2 (evaluation) needs to measure ranking separately from feasibility.
- **The stop limit ends the day early.** A 09:00 to 18:00 heritage and food day hit 6 stops by 14:26. That isn't a bug, but a visitor will see half a free afternoon. A food stop (new story S3-6) and better visit durations matter more than more stops.
- **A strict rule can give a silent empty plan.** The 30-minute wait limit used to apply to the first stop too, so a day starting at 09:00 with only an 11:00 opener came back empty. Moving the wait into `suggested_departure` fixed it and kept the limit between stops.
- **Counting what was removed builds trust.** `filtered_counts` (for example `{"event_based": 1, "kids": 7}`) explains a short plan without listing 100 places.
- **Pure functions paid off.** The optimizer has no I/O, so the property and brute-force tests run 565 cases in under 2 seconds.

## Honest limits
- **Travel data is approximate.** 50 of 66 zone pairs are `estimated`, and 61 of 66 travel times are straight-line (Haversine) estimates times a road factor, not checked on a map. Travel inside one zone is a flat 10 minutes and ₹0–100. There is no traffic or time-of-day effect. The plan uses the high estimate, so it should be early rather than late, but fares can be off.
- **17 of 77 area-to-zone mappings are guesses.** Far places such as Satbahini Falls and Amadubi sit in the nearest zone, so their travel times come out low.
- **Most places are unverified.** 97 of 131 places are unverified, including 10 of the 13 iconic ones. In the three sample plans in the S2-5 PR, 11 of 13 stops are unverified. The API reports this in `verification_mix` and per stop, and adds a "check opening hours" note, but the hours themselves are unconfirmed.
- **No meal breaks or rest time.** Visit durations are averages from the data, not measured.
- **The recommender is TF-IDF over short tags.** Interests that aren't in the tag vocabulary ("scuba diving") return an empty plan. The API says so with an empty `stops` list, but it gives no suggestion yet.
- Not run here: `docker compose up --build` from a clean clone, and the MySQL tests.

## What Sprint 3 needs from the developer (YOU)
1. **Real photos of Jamshedpur.** An aerial at golden hour for the home page (to replace `ref-1-aerial-crop.jpg`), and one photo each for about 8 featured places. Use your own photos or ones with a clear licence, and note the source for each.
2. **A map tile choice.** The design brief asks for a muted free tile layer. Confirm that a no-key provider (for example OpenStreetMap standard tiles with attribution) is acceptable, or name one.
3. **Spot-check the 10 unverified iconic places** (Jubilee Park, Dimna Lake, the zoo, Dalma and others). Every first-time plan will show them.
4. **Check the 5 busiest routes on a map** (Tatanagar Station to Bistupur, Sakchi, Dimna, Telco and Jubilee Park): minutes at about 10:00 and 18:00, with the date checked. This replaces the most-used straight-line estimates.
5. **Lunch habits for S3-6.** When do visitors and locals eat lunch, and which 5-10 food places are the best default lunch stops by zone?
6. Run `docker compose up --build` from a clean clone and note anything that fails.

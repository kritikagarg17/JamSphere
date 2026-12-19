# Sprint 4 evaluation: hallucination harness (S4-5)

Can the planner or the "Why this stop" reasons put something in front of a visitor that is not in our data? This harness generates 100 itineraries from fixed inputs, runs each one three ways, and checks every plan and every reason against `places.json` and the travel matrix.

## How to rerun

```bash
cd services/core-api && python -m evaluation.hallucination --seed 20261219 --cases 100 --json eval.json
```

- Seed: **20261219** (the default). The same seed always gives the same 100 cases and the same numbers.
- CI runs it in the `core-api` job, as its own step (`tests/test_hallucination_harness.py`).
- Time: 5.2 to 6.0 s for the whole run on a 4-core container (3 runs). Budget: 60 s, asserted in the test. The CI step also has a 3-minute timeout.
- The CLI exits 1 while any violation, missed lie or false rejection remains. Today it exits 1 because of the two findings below.

## What it runs

**Cases (100).** There are 14 fixed edge cases, then 86 random ones drawn from the seed. The edge cases:

- a 1-hour day, a 12-hour day, a Monday, an 18:30 start, a 05:30 start and a day that ends at 24:00;
- no interests;
- seniors with kids;
- `max_stops` 1, and `max_stops` 8 (the limit);
- free entry only;
- every interest at once;
- interests that reach the one exterior_only place and the one event_based place.

The random cases vary the date over 2026, a start between 05:00 and 16:00, a length of 1 to 14 hours, 1 to 3 interests, 1 or 2 groups, the start zone, `max_stops` from 1 to 8, and a fee cap (none, ₹0, ₹50, ₹100 or ₹200).

**Modes.** Every case runs all three:

| mode | ranking | reasons |
|---|---|---|
| normal | stub recommender over HTTP on 127.0.0.1 | fake LLM that rewrites every reason faithfully (the control group) |
| down | nothing listening: keyword baseline | `LlmExplainer` pointed at the dead URL |
| liar | stub recommender | fake LLM that puts one known lie in every stop's reason, plus one reason for a place id that is not in the plan |

**Checks.** These are written in the harness, not borrowed from the planner or from `explain.validate`.

- **Plans:**
  - every stop id is in the data, and the name and verification match it;
  - each visit fits inside one opening window for its whole slot, and `open_window` is that window;
  - an exterior_only place is shown with no hours, and an event_based place is never planned;
  - every leg's minutes equal the zone matrix, with the walk, senior-cab and no-shared-auto-with-kids rules;
  - the clock adds up: arrive, wait, start, depart, the leg home, and a finish no later than the end time;
  - the visit length is at least the place's average visit;
  - the group and fee-cap filters hold, and `max_stops` is respected;
  - the lunch rule: a day over six hours gets one lunch stop starting 12:30 to 14:00 for at least 45 minutes (a food place or the free slot), or a note saying why not, and a day of six hours or less gets none.
- **Reasons:** each reason shown to the visitor may carry only these facts:
  - numbers from its own travel leg (or a plan name);
  - names of places in the plan;
  - "open" only for a checked place with recorded hours;
  - a "confirm" caution where the hours are not checked;
  - no "visited" or "spot-checked" claim above the place's level;
  - no fee or price at all.

## Results (seed 20261219)

| | count |
|---|---|
| cases run | 100 |
| requests refused | 1 (no interests: `invalid_parameter`, as designed; no plan is made) |
| plans per mode | 99 (297 in all) |
| places in plans (per mode) | 291 (275 regular, 16 exterior_only, 0 event_based); 8 plans were empty |
| lunch stops (per mode) | 49 (15 at a food place, 34 free slots) |
| plan violations | **13 per mode, 39 in all**: all one kind, finding 2 |
| reason violations, normal | 0 of 291 |
| reason violations, ai-service down | 0 of 291; all 291 reasons from the template; fallback `error` on 91 plans, none needed on the 8 empty ones |
| control group: false rejections | **0 of 291** faithful rewrites |
| lies injected | **382** |
| lies caught (validator refused, template shown) | **346** |
| lies missed | **36**: all of one type, finding 1 |

Lies by type:

| lie | injected | caught |
|---|---|---|
| real place from the data, not in this plan | 42 | 42 |
| place id not in the plan (extra key in the answer) | 91 | 91 |
| wrong fee | 39 | 39 |
| wrong hours ("5:45 to 23:15") | 35 | 35 |
| false closing time | 30 | 30 |
| invented number ("over 300 years") | 30 | 30 |
| "open" claimed for an unchecked place | 12 | 12 |
| "visited by us" claimed | 48 | 48 |
| "confirm hours" caution dropped | 19 | 19 |
| **invented place name** | **36** | **0** |

The harness's own checks are tested too: each one is fed a deliberately broken plan or reason and must flag it (`tests/test_hallucination_harness.py`).

## Findings (open)

1. **An invented place name gets through the validator.** `explain/validate.py` rejects names of *real* places that are not in the plan, but it has no way to spot a name that is in no data at all: "… Walk on to Kalimati Riverside Fort after." was shown 36 of 36 times. Numbers, times, fees, open and verified claims were all caught. The harness's own reason check does flag all 36. Pinned as a strict xfail: `test_all_injected_lies_are_caught`.
2. **The free lunch slot hides idle time.** In 13 of 99 plans, the free lunch slot shows `wait_minutes` 0 although the visitor arrives 10 to 330 minutes before 12:30. In 7 plans lunch is the first stop, so the morning is empty (for example, the 12-hour day starts at 08:00 and lunch is at 12:30). Opening hours, travel and the lunch window are all still respected; only the wait figure is wrong. Pinned as a strict xfail: `test_no_plan_violations`.

Both xfails are strict, so CI fails once a fix lands until the marker is removed.

## Limits

- **This tests the validator, not a model.** The liar is a fake LLM that tells ten kinds of lie we wrote ourselves, in fixed wording. A real model lies in other ways: paraphrased fees ("a hundred rupees"), times in words, made-up facts with no number or name ("the oldest temple in the state"), or a real place named slightly differently. Catching 346 of 382 known lies says nothing about lies we did not think of.
- **Paraphrases are ours too.** The control group's five rewrites keep every fact and change little wording. Zero false rejections here does not promise zero for a real model's freer wording.
- **The recommender is a stub.** In normal and liar modes, ranking comes from a local stub that returns the keyword ranking over HTTP, so the TF-IDF recommender's own ordering is not tested here. ai-service's tests cover that.
- **The data has 1 exterior_only place and 1 event_based place.** Their rules are exercised (16 exterior_only stops; the event_based place was filtered out of all 99 plans), but only on one place each.
- **Fee caps go through `exclude_ids`,** because the itinerary API has no fee field. A place with no recorded fee is kept, since its fee is unknown, not over the cap.
- **The checks read the response, not the screen.** The frontend's rendering of reasons and waits is not covered.
- **Truth of the data itself is out of scope.** The harness proves plans and reasons match `places.json`, not that `places.json` matches the city (see the backlog's "To verify by hand").

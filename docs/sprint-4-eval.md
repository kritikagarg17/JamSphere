# Sprint 4 evaluation: hallucination harness (S4-5)

Can the planner or the "Why this stop" reasons put something in front of a visitor that is not in our data? This harness generates 100 itineraries from fixed inputs, runs each one three ways, and checks every plan and every reason against `places.json` and the travel matrix.

## How to rerun

```bash
cd services/core-api && python -m evaluation.hallucination --seed 20261219 --cases 100 --json eval.json
```

- Seed: **20261219** (the default). The same seed always gives the same 100 cases and the same numbers.
- CI runs it in the `core-api` job, as its own step (`tests/test_hallucination_harness.py`).
- Time: 5.1 to 5.3 s for the whole run on a 4-core container (3 runs). Budget: 60 s, asserted in the test. The CI step also has a 3-minute timeout.
- The CLI exits 1 while any violation, missed lie or false rejection remains. Today it exits 0.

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
| liar | stub recommender | fake LLM that puts one known lie (11 types) in every stop's reason, plus one reason for a place id that is not in the plan (the 12th type) |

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
| plan violations | **0** (was 39) |
| reason violations, normal | 0 of 291 |
| reason violations, ai-service down | 0 of 291; all 291 reasons from the template; fallback `error` on 91 plans, none needed on the 8 empty ones |
| reason violations, liar | **0** (was 36) |
| control group: false rejections | **0 of 291** faithful rewrites (unchanged after the new name rule) |
| lies injected | **382** |
| lies caught (validator refused, template shown) | **382** (was 346 of 382) |
| lies missed | **0** (was 36) |

Lies by type. The total is 382 as before, but it is now spread over 12 types (two new invented-name shapes), so the per-type counts differ from the first run.

| lie | injected | caught |
|---|---|---|
| invented place name, mid-sentence ("Kalimati Riverside Fort") | 30 | 30 |
| invented single word, mid-sentence ("Dhalbhumgarh") | 36 | 36 |
| invented run starting a sentence ("Sunset View Cafe is next door") | 28 | 28 |
| real place from the data, not in this plan | 32 | 32 |
| place id not in the plan (extra key in the answer) | 91 | 91 |
| wrong fee | 14 | 14 |
| wrong hours ("5:45 to 23:15") | 33 | 33 |
| false closing time | 21 | 21 |
| invented number ("over 300 years") | 32 | 32 |
| "open" claimed for an unchecked place | 14 | 14 |
| "visited by us" claimed | 41 | 41 |
| "confirm hours" caution dropped | 10 | 10 |

The harness's own checks are tested too: each one is fed a deliberately broken plan or reason and must flag it (`tests/test_hallucination_harness.py`).

## What changed since the first run

The first run (PR 44) found two defects. Both are fixed, and their strict xfail markers are gone.

1. **Invented place names got through: 36 of 36 shown.** `explain/validate.py` now rejects any run of capitalised words that does not appear in the stop's template, the plan's stop names, stop zones or start point, or a short safe list: weekdays, months, units, transport (Cab, Auto, Shared, Reserved, Taxi), interest labels, group names and "Jamshedpur". A single capitalised word that starts a sentence is allowed. A run of two or more is checked even at the start of a sentence; it passes if the whole run, or the run after its first word ("Then Jubilee Park"), is allowed. Result: 94 of 94 invented names caught, and still 0 false rejections out of 291.
2. **The free lunch slot hid idle time: 13 of 99 plans showed a 0-minute wait.** The slot now reports its real `wait_minutes`, counted from when the stop before and its travel end (or from the day's start when lunch comes first). Its card shows "Free time 10:30–12:30 (2 h) before lunch." The plans themselves did not change, only the honesty of the wait.

## Limits

- **This tests the validator, not a model.** The liar is a fake LLM that tells twelve kinds of lie we wrote ourselves, in fixed wording. A real model lies in other ways: paraphrased fees ("a hundred rupees"), times in words, made-up facts with no number or name ("the oldest temple in the state"), or a real place named slightly differently. Catching 382 of 382 known lies says nothing about lies we did not think of.
- **Paraphrases are ours too.** The control group's five rewrites keep every fact and change little wording. Zero false rejections here does not promise zero for a real model's freer wording.
- **The name rule works on capitals.** A made-up name written in lower case, or a run made only of safe words ("Sunset Cafe"), still passes. So does a single unknown word that starts a sentence ("Kalimati is close").
- **The recommender is a stub.** In normal and liar modes, ranking comes from a local stub that returns the keyword ranking over HTTP, so the TF-IDF recommender's own ordering is not tested here. ai-service's tests cover that.
- **The data has 1 exterior_only place and 1 event_based place.** Their rules are exercised (16 exterior_only stops; the event_based place was filtered out of all 99 plans), but only on one place each.
- **Fee caps go through `exclude_ids`,** because the itinerary API has no fee field. A place with no recorded fee is kept, since its fee is unknown, not over the cap.
- **The checks read the response, not the screen.** The frontend's rendering of reasons and waits is not covered.
- **Truth of the data itself is out of scope.** The harness proves plans and reasons match `places.json`, not that `places.json` matches the city (see the backlog's "To verify by hand").

## Ask chat (S4-4)

Ask answers only from `services/core-api/data/local_notes.csv` (18 notes). Two runs check it, with no LLM and no network.

```bash
cd services/core-api && python -m evaluation.chat_eval            # retrieval: hit rate and false-answer rate
cd services/core-api && python -m evaluation.chat_hallucination   # the fake liar against the notes
```

`python -m evaluation.hallucination` also runs the chat harness and fails if it fails. CI runs both through `tests/test_chat.py` and the harness step.

### Retrieval (data/chat_eval_questions.csv, 40 questions)

25 questions are answerable (15 English, 5 Hindi, 5 Hinglish) and 15 must get "I don't have a note on that.": hotel prices, today's weather, bus and auto fares, restaurants and momos not in the notes, a Rajdhani ticket price, cricket, a poem, a cab booking and a prompt-injection line.

| | result |
|---|---|
| hit rate (expected note among those shown) | **25 of 25 (1.0)** |
| top-1 (expected note shown first) | 24 of 25 (0.96). "Is there an airport in Jamshedpur?" shows the Ranchi note first, then Sonari |
| false-answer rate | **0 of 15 (0.0)** |
| wrong answers (only other notes shown) | 0 |
| by language: hit rate / false-answer rate | en 15/15, 0/11 · hi 5/5, 0/2 · hinglish 5/5, 0/2 |
| answers showing two notes | 4 |
| margin | the highest "none" question covers 0.58 of its words (bus fare to Ranchi, bus ka kiraya); the threshold is 0.75; every answered question covers 1.0 |

Three expected ids were confirmed by hand against `local_notes.csv` (19 Dec 2026): the "nearest big airport" question (n02, Ranchi, versus n01, Sonari) and both bus-fare questions (none, though n04 is about Ranchi buses and gives no fare).

### Chat harness (fake liar)

Every eval question runs three ways: a faithful fake LLM (the control), ai-service stopped, and a liar that adds one of 13 lies to the note. The harness's own checks do not reuse `explain.check_rewrite`.

| | result |
|---|---|
| violations (all modes) | **0** |
| control: false rejections | **0 of 25** faithful rewrites (first sentences, half of them led by "In short: ") |
| ai-service down | 25 of 25 answered with the plain note, fallback `error`; 15 of 15 "no note" |
| lies injected / caught | **325 / 325** (13 types × 25 answered questions) |
| LLM calls for "no note" questions | 0 |
| what reaches the LLM | only `{id, note}`: never the question (checked on every call) |
| time | 0.27 to 0.33 s (3 runs) |

Lie types: an invented place, an invented single word, a real place from another note at the start of a sentence, an invented number, wrong hours, an invented fee, "entry is free", a number in words, an invented distance, a link, more than 400 characters, an empty answer with status ok, and an unknown status.

**What the first chat run found.** "Jubilee Park is close by." passed `unknown_capitalised`: at the start of a sentence a run may drop its first word, and "Park" alone is a safe word. Plans are protected by explain's list of every place name; the chat has no such list. `check_rewrite` therefore uses a stricter rule (`unknown_name_strict`): a capitalised run passes only if the whole run is in the note, it is all safe words, or one opener word ("Then", "Also") precedes a run that is in the note. Result: 25 of 25 caught, still 0 false rejections.

### Limits

- **Tuned on the test set.** The threshold (0.75), the minimum evidence (2.5), the term map (`data/chat_terms.csv`) and the topic words were set while looking at these 40 questions. 25 of 25 and 0 of 15 are therefore optimistic. A fresh held-out set, ideally written by someone else (S6-1), is needed for an honest number.
- **Small and literal.** Retrieval matches words, not meaning. A question worded unlike any note ("Where do planes land?") or a Hindi word missing from the term map reads as unknown and lowers the match. The failure mode is "I don't have a note on that.", not a wrong answer, but it will miss answerable questions.
- **Two notes can be shown** when both cover the question equally (airport: Ranchi and Sonari). Both are real notes with their own sources, but the first is not always the closest one.
- **The liar is ours.** As in the plan harness, 325 of 325 says nothing about lies we did not write, for example a fee in words ("fifty rupees" is caught, "a small fee" is not), or a fact with no number, name or fact word ("the busiest day is Sunday").
- **Pre-existing gap in the plan reasons.** `explain.check` still lets an invented run through when it is one unknown word plus a safe word at the start of a sentence ("Riverside Lake is close by"), because it allows the run after the first word. The chat uses the stricter rule; the plan reasons do not yet.
- **The notes themselves are the truth.** The checks prove that answers match `local_notes.csv`, not that the notes match the city.

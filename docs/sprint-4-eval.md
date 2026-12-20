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

### Retrieval, set 1: data/chat_eval_questions.csv (40 questions, tuned)

25 questions are answerable (15 English, 5 Hindi, 5 Hinglish) and 15 must get "I don't have a note on that.": hotel prices, today's weather, bus and auto fares, restaurants and momos not in the notes, a Rajdhani ticket price, cricket, a poem, a cab booking and a prompt-injection line.

**This set is tuned.** The first version scored 25 of 25 with 0 false answers, but the threshold, the term map and the topic words were set while looking at these questions. The live chat then failed on questions the owner wrote. After the recall fix below it scores 25 of 25, top-1 25 of 25 (was 24), 0 of 15 false answers, 0 wrong answers, in every language. That number is still tuned.

Three expected ids were confirmed by hand against `local_notes.csv` (19 Dec 2026): the "nearest big airport" question (n02, Ranchi, versus n01, Sonari) and both bus-fare questions (none, though n04 is about Ranchi buses and gives no fare).

### Retrieval, set 2: data/chat_eval_fresh.csv (fresh set 1, 15 questions, plus 11 "none" rows)

Written by the owner, not by Claude: 10 answerable (English and Hinglish) and 5 that must get no note (a taxi fare, a hotel, today's rain, a joke, and "Is Jubilee Park free to enter?", where n10 is also accepted because it says the fountain show is ticketed and states no fee). An expected id of `none|n10` means: no note, or only those notes.

| | before the fix | after the fix |
|---|---|---|
| correct | **6 of 15** | **15 of 15** |
| answerable found | 1 of 10 | 10 of 10 (top-1 10 of 10) |
| false answers on "none" | 0 of 5 | 0 of 5 |

Why the 9 failed before (top coverage against the 0.75 threshold): filler words that were not in the term map counted as unknown words with the highest idf and pulled coverage down: "get off" (0.61), "into" (0.50), "baje" (0.63), "seeing" (0.60), "lagta" and an unmapped "kitna time" (n03 0.66 ahead of n05 0.46), "avoid", "because" and "heat" (0.23), "something goes wrong" (0.19), "rehta" (0.59). "naam kisne rakha" matched nothing (n15 says "renamed").

**Added after review: 11 "none" rows** that sound plausible but are not in the notes: population (English and Hinglish), literacy, mayor, crime rate, tourists per year, the city's area and altitude, a train ticket price, how many elephants are in Dalma, and how deep Dimna Lake is. Before the second fix 2 of these 11 got a note, both Dalma (population, how many elephants); after it 0 of 11 do. The 10 answerable questions still all pass (26 of 26 in all).

**The after-fix number is also optimistic.** The fix was made while looking at these 15 questions, so fresh set 1 is now tuned too. A second fresh set, written by someone else and not looked at before it is scored, is needed for an honest number (backlog).

### Retrieval, set 3: data/chat_eval_fresh2.csv (fresh set 2, 15 questions, now a dev set)

Written by the owner and first run live on the deployed PR 47 build: 12 answerable (English and Hinglish), 3 that must get no note or no fee (a metro, momos, and Dalma's entry fee, where n09 is also accepted because it says there is no confirmed fee). Each answerable row has `expected_text`, words the short answer must contain ("6 platforms", "Rs 30", "44 degrees"...).

| | tuned (40) | fresh set 1 (26) | fresh set 2 (15) |
|---|---|---|---|
| before (PR 47 code) | 40/40 | 26/26 | **10/15**: live, 4 answerable questions got no note; run here, the same 4 plus "When was Jubilee Park built?" showing the Founder's Day note (a wrong note, not a false answer) |
| after | 40/40 | 26/26 | **15/15**, every expected_text in the short answer |
| false answers | 0 | 0 | 0 |

Why the 4 missed (scores on PR 47): "leave" and "cheaper" were in no note, and the rule "no word unknown to every note" blocked n04 (coverage 0.68, next 0.47) and n08 (0.64, next 0.20). "Dalma mein kaun sa jaanwar" had "sa" as an unknown filler, but the real gap was that "jaanwar" did not reach Dalma's elephants, so the zoo note led at 0.33. "How hot does it get in May?" had no unknown word: "get in" was read as an entry-fee phrase, so "May" was lost, and n06 matched 1 of 2 words with a 0.06 lead.

**Fresh set 2 is now a dev set, not a test set.** The fix below was made while looking at it, so 15 of 15 is optimistic like the other two. An honest number needs a third set that nobody has tuned on.

### The recall fix (no new dependency)

- **Stemming** (`chat/terms.py`, `norm_word`): plural s/es/ies, -ing, -ed, a final e. Applied to notes and questions alike.
- **Stop words**: a general list of English, Hindi and Hinglish question and filler words (what, which, should, kya, kitna, kaise, kab, bataiye, क्या, कैसे, because, avoid...), not only the words from these questions.
- **Aliases** in `data/chat_terms.csv` for every note topic, in English, Hindi and Hinglish (reach, airport, station, bus, road, best time, season, festival, zoo, elephant, boating, timings, entry, temple, hill, nearby, emergency, hospital, history, name, steel...). Question vocabulary only, mapped to the English words the notes use; no facts. 1241 rows.
- **The no-note rule** (`chat/config.py` `Rule`, `chat/retrieve.py` `top`). A note answers if no strict intent blocks it and either
  - *strong*: it covers at least 0.75 of the question and has at least 2.5 idf of evidence, or
  - *partial*: it covers at least 0.5, matches at least 2 of the question's words, leads the next note by at least 0.15 of coverage, and every question word is known to some note.
  A matched word counts with the idf of the word the note has, so a broad alias cannot borrow a rare word's weight.
- **Partial matches must be in one sense**: at least half of the question's content words must match, and at least 2 of them must be in the same sentence of the note (topic words count for every sentence).
- **Strict intents**: weather, hotel, taxi, booking, the live clock ("what time is it"), counts ("how many", "kitne log") and facts about the city as a whole (population, literacy, mayor, crime, altitude, area, size) never get a note; "today" with a season word never does; a price, fare or "free" question (including "train ticket") gets a note only if that note has a fee word. "How many km" and "how many hours" still map to distance and travel time.

### The second fix: direct answers and fewer blocks (no new dependency)

- **Unknown words no longer block.** A word no note has only lowers coverage. Instead, an explicit list of intents the notes never answer blocks: weather and live rain, hotel and stays, taxi, booking, metro, restaurant tips ("where can I get good X", common dishes), depths, the clock, "how many" and city-wide facts. Price, fare, cost, "cheaper" and "free" need a note with a fee word. Seasonal rain ("When is the monsoon?") still gets n06; only rain with "today" is blocked as live weather.
- **General vocabulary** (now 1416 rows): fillers such as sa, si, dikhta, milta, hoga, sakta, wala, kindly, actually; and synonyms for every topic: animal/jaanwar/wildlife/jungle → animal, wildlife, elephant; hot/heat/garmi/temperature/summer and cold/sardi/thand; in May/May mein; cheaper/discount/concession/sasta and child/kids/bachche; leave/depart/board/bus stand/bus adda; platform; built/banaya/opened; river/nadi, jheel, baandh, naav; aspatal, clinic; metro, food and stay words. "built" no longer maps to "founder", and the ambiguous "get in" alias is gone.
- **Names-only check.** A note that matches only the place names of a question with an unknown word ("swim", "wifi") is not shown. "stop"/"halt"/"rukti" now map to train, so "Does the Duronto stop at Tatanagar?" is not caught by it.
- **Sense ranking.** Among notes within 0.15 of the best coverage, the one with the most question words in one sentence comes first ("When was Jubilee Park built?" is the park's opening in n10, not the Founder's Day lights at the park in n07, which is still shown as "Also in our notes").
- **Two close notes.** The second note needs 0.4 (was 0.7) of the first one's cosine, so "Which animals can I see?" shows Dalma and the zoo.
- **Short answer.** The note's 1 or 2 best-matching sentences, verbatim, with the sentence before any back-reference ("It", "The two"...), and "Show full note" for the rest. The eval checks `expected_text` against this short answer. If the AI wording is on, it rewrites only these sentences and is checked against them. Sources are deduplicated and labelled (site plus page name, or "source n").
- **Harness.** Also checks that each excerpt is made only of its note's sentences and that no source label repeats: 0 violations, 325 of 325 lies caught, 0 of 25 false rejections.

### What an unseen probe found (not in either file)

20 extra questions, written by Claude after the fix, so they are also not independent. After the second fix 15 behave correctly (11 answered with the right note, 4 correctly get no note: "What time is it?", "Can I swim in Dimna Lake?", "Is Dimna Lake open at night?" and the population question). 5 answerable ones get no note ("When was the first steel made?", "Which areas are in south Jamshedpur?", "Is Jubilee Park big?", "Zoo ticket price", "How tall is Bhuvaneshwari temple?"). The one **false answer** it found, "What is the population of Jamshedpur?" showing the Dalma note (which mentions the elephant population), is fixed by the city-fact and count intents above and is now a "none" row in fresh set 1.

### Retrieval, large set: data/chat_eval_large.csv (word matching vs hybrid)

Written for the semantic retrieval change, after three rounds of word-list fixes kept missing fresh Hindi and Hinglish questions. 26 questions per note (12 English, 5 Hindi in Devanagari, 9 Hinglish: typos, short forms, other word orders, indirect wording) and 159 that must get no note (hotels, fares, live weather, restaurants, bookings, off-topic, prompt injection, city facts the notes lack, and near-misses such as swimming at Dimna Lake or parking at Jubilee Park). The `half` column splits it 50/50 per note and language: **dev** (314) is used to choose `SEM_THRESHOLD`; **frozen** (313) is never used for tuning, and its numbers are the ones to quote. Questions were written by Claude Code, not by the project owner, so they are not a fully independent test.

Word matching alone, measured here with no network (`python scripts/eval_semantic.py` adds the hybrid rows):

| Half | Recall | Wrong-note rate | False-answer rate | English recall | Hindi recall | Hinglish recall |
|---|---|---|---|---|---|---|
| frozen (234 + 79 none) | 68.4% | not re-measured¹ | 1.3% (1 of 79) | 79.8% | 60.0% | 58.9% |
| dev (234 + 80 none) | 66.2% | 0.4% | 5.0% (4 of 80) | 75.9% | 52.0% | 61.8% |

¹ The 0.9% wrong-note rate shown here before was carried over from PR 49 and was not re-measured after PR 50, as `README.md` and `docs/ask.md` also say.

After the hour words fix (`chat_terms.csv` only: घंटा/घंटे/घंटों, ghanta/ghante/ghanton, मिनट/minute/mint, दिन/din, कितने टाइम, kitna waqt and similar map to `take hour`; लगेंगे, lagenge, lag jata are stop words; किलोमीटर and km map to `km`). Before it, on the same code: frozen 67.1% recall (English 79.8%, Hindi 57.5%, Hinglish 56.7%), dev 65.8%, false answers unchanged. It gained 3 frozen and 1 dev answers, lost none, and the tuned, fresh 1 and fresh 2 sets still get every answer.

Before the two safety rules below, the frozen half was 67.9% recall and 7.6% false answers (6 of 79), the dev half 66.2% and 5.0%.

Word matching's 6 false answers on the frozen half were "What is 2+2?" (bus and airport notes, from "2 to 3 hours"), "Who is the current chairman of Tata Sons?" (Founder's Day), "Is swimming allowed at Chandil Dam?", "What fish is sold at Chandil?", "Is parking free at Jubilee Park?" and "Is photography allowed in Bhuvaneshwari temple?". The owner then asked for two general safety rules (`chat/retrieve.py`, used by word matching and hybrid alike):

1. **Numbers.** A bare number never makes a match on its own, and arithmetic ("2+2", "5 times 3") and "who is the current X" questions get no note and no "Closest topics".
2. **Permission and activity questions** (swimming, photography or camera, parking, drones, camping, fishing, smoking or alcohol, pets): the answering note must mention the activity in its own text, so "Is parking free at Jubilee Park?" no longer gets the park note. "Can I" alone is not a trigger, because "Can I see elephants at Dalma?" is a normal question.

They fix 5 of the 6. "What fish is sold at Chandil?" still gets the Chandil note (it says local fish is sold, but not which). Their cost: the three "What is 112?" questions (one dev, two frozen) now get no note from word matching, because 112 is a bare number. **Caveat:** these rules were written after reading the frozen half's false answers, so on these questions the frozen half is no longer untouched; the other 308 frozen questions were not looked at for them.

Hybrid (filled in by `scripts/eval_semantic.py --write-docs`, run by `scripts/ask-semantic-setup.ps1` with the real model):

<!-- semantic-eval:start -->
SEM_THRESHOLD 0.53, chosen on the dev half. Headline: the frozen half.

| Set | Used for tuning | Mode | Recall | Wrong-note rate | False-answer rate |
|---|---|---|---|---|---|
| large_frozen (234 + 79 none) | no | lexical | 67.1% | 0.9% | 1.3% |
| large_frozen (234 + 79 none) | no | hybrid | 74.8% | 1.3% | 2.5% |
| large_dev (234 + 80 none) | yes (threshold) | lexical | 65.8% | 0.4% | 5.0% |
| large_dev (234 + 80 none) | yes (threshold) | hybrid | 74.8% | 0.4% | 6.2% |
| tuned (25 + 15 none) | yes (earlier) | lexical | 100.0% | 0.0% | 0.0% |
| tuned (25 + 15 none) | yes (earlier) | hybrid | 100.0% | 0.0% | 0.0% |
| fresh_1 (10 + 16 none) | yes (earlier) | lexical | 100.0% | 0.0% | 0.0% |
| fresh_1 (10 + 16 none) | yes (earlier) | hybrid | 100.0% | 0.0% | 0.0% |
| fresh_2 (12 + 3 none) | yes (earlier) | lexical | 100.0% | 0.0% | 0.0% |
| fresh_2 (12 + 3 none) | yes (earlier) | hybrid | 100.0% | 0.0% | 0.0% |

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
<!-- semantic-eval:end -->

20 Dec 2026: n08 changed (two verified location sentences). Words-only frozen eval unchanged (recall 68.4%, false-answer 1.3%); hybrid not re-measured (no keys in the container); chat harness 325 of 325 lies caught.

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

- **Semantic retrieval is the last retrieval change this sprint.** After `--tune` sets the threshold on the dev half, no word list or threshold is changed again. Whatever the frozen half still misses is listed in the block above and in the backlog, with the real numbers.
- **Word matching answers first.** Hybrid only fills in when word matching finds nothing, so word matching's own false answers (1 of 79 frozen "none" questions after the safety rules) remain with embeddings on. Tuning allows hybrid to add at most 2 points of false-answer rate on the dev half and no false answer on the older sets' "none" rows.
- **The large set was written by Claude Code,** in the same session as the code, so its wording may suit the notes better than real visitors' questions do. The owner's untouched third set (backlog, Sprint 6) is still the honest test.

- **Tuned on all three sets.** The rule, the term map (`data/chat_terms.csv`) and the topic words were set while looking at the 40 questions, fresh set 1 and fresh set 2. 40 of 40, 26 of 26, 15 of 15 and 0 false answers are therefore optimistic. Fresh set 2 found 4 misses live; a third set nobody has tuned on is needed for an honest number.
- **Unknown words now lower the score instead of blocking,** with one exception: when the question has a word no note has and the note matches only the question's place names (words the notes write capitalised, such as Dimna, Lake, Jubilee, Park), the answer is "I don't have a note on that." So "Can I swim in Dimna Lake?" and "Is there wifi at Jubilee Park?" get no note, while "Is Dimna Lake open at night?" (open is not a name) gets the timings sentence. A question whose unknown word is not a name and whose other words are generic can still get a related sentence that does not answer it.
- **Small and literal.** Retrieval matches words, not meaning. A question worded unlike any note ("Where do planes land?") or a Hindi word missing from the term map reads as unknown and lowers the match. The failure mode is "I don't have a note on that.", not a wrong answer, but it will miss answerable questions.
- **Two notes can be shown** when both cover the question equally ("Dalma trek": the hills trip and the temple). Both are real notes with their own sources, but the first is not always the closest one.
- **The liar is ours.** As in the plan harness, 325 of 325 says nothing about lies we did not write, for example a fee in words ("fifty rupees" is caught, "a small fee" is not), or a fact with no number, name or fact word ("the busiest day is Sunday").
- **Pre-existing gap in the plan reasons.** `explain.check` still lets an invented run through when it is one unknown word plus a safe word at the start of a sentence ("Riverside Lake is close by"), because it allows the run after the first word. The chat uses the stricter rule; the plan reasons do not yet.
- **The notes themselves are the truth.** The checks prove that answers match `local_notes.csv`, not that the notes match the city.

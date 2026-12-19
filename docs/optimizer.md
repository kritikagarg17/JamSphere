# Day-plan optimizer

`services/core-api/planner/optimizer.py` holds `plan(candidates, constraints, matrix)`. It is pure and deterministic: no database, no network, no LLM, no randomness. The travel matrix is passed in, so the function never reads a file.

## Inputs
- **candidates**: ranked places (from the recommender or the baseline), each with `score` and `zone` plus its place fields (`opening_hours`, `closed_days`, `access`, `avg_visit_minutes`, `needs_cab`, `lat`, `lng`).
- **constraints**: `date`, `start` and `end` (HH:MM), `start_zone`, `end_zone` (defaults to `start_zone`), `group`, `max_stops` (default 6).
- **matrix**: the zone travel matrix (`travel.load_travel_matrix()`).

## The algorithm in plain words
1. **Clear out what can never fit.**
   - `event_based` places have no regular hours.
   - Places with no visit duration or an unknown zone can't be planned.
   - Places closed on that weekday (`closed_days`, or no slot) are dropped.
   - `exterior_only` places stay in with no hours check, since you can look at a building at any time.
2. **Keep the best 8** (`SEARCH_POOL`) by score, ties broken by id. The rest are dropped as `low_score`.
3. **Work out every leg once.** For every pair (start → place, place → place, place → end) it picks a travel mode with the rules below. It uses the **high** time estimate, so the plan is safe when traffic is bad.
4. **Try every order, with pruning.** A depth-first search builds routes one stop at a time. For each next stop:
   - arrival = when you left the last stop + the high travel time;
   - the whole visit must sit inside one opening window, and split shifts count as separate windows;
   - arriving early: wait if the place opens within 30 minutes (`MAX_WAIT_MIN`), otherwise that place can't go at this position (it may still fit later in the day);
   - the first stop is the exception: it may wait any length of time. When that wait is over 30 minutes the visitor simply leaves later, and the plan returns `suggested_departure` (start + wait) with the first stop's wait set to 0;
   - after the visit, the trip must still get back to `end_zone` by `end`.
5. **Keep the best route:** the highest objective.
   - Scores are scaled so the best open candidate is 1.0, which makes recommender and baseline scores comparable.
   - The objective is the sum of the stops' scaled scores minus `TRAVEL_PENALTY_PER_MIN` (0.003) for every travel minute, return leg included, using the high estimate.
   - An hour on the road costs 0.18, so a far place has to be clearly better than a near one to earn the trip. Ties go to the earlier return, then the cheaper high fare, then the id order. That last rule makes the output fully deterministic.
6. **Explain the rest.** Every candidate that isn't a stop is dropped with a reason:

| reason | meaning |
|---|---|
| `closed` | closed that weekday, or not open long enough at any time you could be there |
| `too_far` | travel there and back leaves no time for the visit, or it fits but the extra travel costs more than it adds |
| `out_of_time` | fits on its own, but not alongside higher-scoring stops, or the stop limit was reached |
| `low_score` | outside the top 8 |
| `event_based` | no regular hours to plan around |
| `missing_data` | visit duration or zone unknown |

## Pruning
At each step: if the objective so far plus the best unused scaled scores (one per remaining slot, assuming no more travel) can't beat the best complete route, that branch stops. The bound never underestimates, so pruning never loses the best route. A test checks this against brute force on random inputs. Branches also stop as soon as a stop can't open in time, can't fit its visit, or leaves no time to get home.

## Complexity
With a pool of n = 8 and k = `max_stops` = 6, the search visits at most P(8,0) + P(8,1) + … + P(8,6) = 1 + 8 + 56 + 336 + 1,680 + 6,720 + 20,160 = **28,961** partial routes, each in O(n) time. That is O(n! / (n−k)!) in general, exponential in k. It is fine because n is fixed at 8: worst case (8 always-open places, 6 stops) is about 0.1 s, and real opening hours prune most branches. Pre-filtering and legs cost O(m log m + n²) for m candidates.

## Travel modes (`planner/config.py`)
Inside one zone:
- **walk** if the two places are at most 0.5 km apart in a straight line (`WALK_MAX_KM`) and there are no seniors. Time is distance × 1.3 at 4 km/h, high = low × 1.25, fare ₹0, `estimated`.
- otherwise a **reserved auto** hop: 10 min, ₹0–100, a rough estimated range.

Between zones, the first rule that holds **and** has a numeric fare on that route:

| order | mode | when | mode_reason |
|---|---|---|---|
| 1 | cab | seniors in group | seniors in group |
| 2 | cab | matrix says cab recommended | cab recommended for this route |
| 3 | cab | destination has `needs_cab` | this place needs a cab |
| 4 | reserved_auto | kids in group | kids in group: a reserved auto, not a shared one |
| 5 | shared_auto | always | shared auto runs on this route |
| 6 | reserved_auto | always | no shared auto on this route |
| 7 | cab | always | no auto fare known for this route |

So shared auto is only used when the route has a numeric shared fare. Each leg carries `mode`, `mode_reason`, `minutes` and `fare_inr` (low and high), `fare_note` (such as "via Sakchi"), and `verification` from the matrix (`estimated` for walks and same-zone hops). The total fare is the sum of the legs: cab and auto fares are per vehicle, shared auto is per person, and entry fees are not included.

## Lunch (`planner/config.py`)
A day longer than six hours (end minus start) gets one lunch stop that starts between 12:30 and 14:00 and lasts 45 minutes, or the food place's own visit time if that is longer. Lunch does not count toward `max_stops`. After the search picks the visits, lunch is fitted in this order, re-timing the whole day each time with the same rules (opening hours, waits, travel, end time):

1. A food stop already in the plan, moved to the position where it falls in the lunch window.
2. The ranked food places (`category` contains `food`, regular hours only: `exterior_only` and `event_based` places are never lunch), best score first, at the position that finishes earliest. The place must be open for the whole lunch.
3. A free slot named "Lunch break": no place, no venue, no travel (a leg with `mode` `none` and 0 minutes), eaten near the previous stop.

While lunch is fitted, the first place of the day may wait any time, as in the search: when the only free lunch comes first (the day's places open in the afternoon), lunch is taken near the start point and `suggested_departure` becomes the time to leave after it, instead of a long wait. If none fits, the lowest-ranked visit is dropped (reason `lunch`, with a note) and step 1-3 run again. The loop always ends: it stops when one visit is left, and then the plan keeps all its visits with no lunch and a note. A day that does not reach the window (starts after 14:00, or ends before 13:15) or has no visits gets no lunch; the first case gets a note. Shared plans (`plan_sequence`) never reorder, add or drop places for lunch: a food stop of the plan becomes lunch only where it already is, else the free slot, else a note. `constraints["lunch"] = False` turns lunch off (used by tests of the search itself).

## Output
`suggested_departure` (equals `start` unless the first stop opens late), `stops` (order, kind, arrive, visit_start, depart, wait_minutes, open_window, access, score; `kind` is `visit` or `lunch`, and the free lunch slot has `id`, `zone` and `open_window` null; its `wait_minutes` is the free time from when the stop before, or the day's start, ends to the start of lunch, shown as "Free time" on its card), `objective`, `travel_minutes_high`, `legs` (one more than stops: the last one returns to `end_zone`), `total_fare_inr`, `total_score`, `finish`, `dropped` and `notes`.

## Known limits
- The penalty counts minutes, not rupees. A cheap long ride and an expensive short one cost the same, and fare only breaks ties.
- 0.003 per minute is a judgement call. Before the penalty, the Wednesday seniors-and-kids demo went to Burudih Lake for ₹3,625–5,048; with it, it stays in town for ₹967–1,600.
- A long wait is only allowed before the first stop. Between stops the 30-minute limit still holds, so a mid-day gap (for example a place that reopens at 16:00) is not filled with waiting.
- Matrix times don't depend on the mode, and there are no rest stops besides lunch.
- Lunch is fitted after the search, not inside it, so a plan that is better with lunch in mind can be missed. Before the free slot, a lunch wait follows the 30-minute rule; the free slot may start after any gap.

# Baseline ranking

`services/core-api/ranking/baseline.py` holds `rank(places, query)`, a keyword ranker with no machine learning. It has two jobs:

1. **Fallback.** If ai-service is slow or down, core-api still ranks places and builds an itinerary.
2. **Baseline.** The scikit-learn recommender has to beat it to justify itself.

It is a pure function: no database, no network, no randomness, and it never changes its input. The same query always gives the same answer.

## Query
| field | meaning |
|---|---|
| `interests` | list of words, e.g. `["food", "heritage"]` |
| `group` | any of `kids`, `seniors`, `couple`, `friends`, `solo` |
| `month` | `dec` or `December`, any case |
| `exclude_ids` | place ids to skip (already in the plan, or rejected) |

An unknown group or month raises `ValueError`.

## Step 1: hard rules (filter)
A place is removed before scoring if any of these is true:
- its `access` is `event_based` (no fixed hours to plan around);
- the group has kids and `kid_friendly` is not `true`;
- the group has seniors and `senior_friendly` is not `true`;
- `avoid_season` contains the month;
- its id is in `exclude_ids`.

Unknown (`null`) friendliness counts as "no", so the ranker never guesses in the visitor's favour. `exterior_only` places stay in. Each result carries `access`, so the optimizer can skip the opening-hours check for them and the UI can label them "exterior view".

## Step 2: score (keyword overlap)
Text is lowercased and split on anything that is not a letter or digit, so the tag `street-food` gives `street` and `food`. A trailing plural "s" is dropped (`temples` matches `temple`).

For each interest word, the place earns the weight of every field the word appears in:

| field | weight | why |
|---|---|---|
| tags | 3 | hand-picked, the strongest signal |
| category | 2 | broad but reliable |
| name | 2 | short and specific |
| description | 1 | long, so the noisiest |

A word counts once per field, so a description that repeats "food" five times earns 1, not 5. The score is the sum over all interests. The result also lists `matched`, the interest words that hit, which feeds the "why this stop" line.

**Worked example.** Interest `food`. Café Regal has a tag `parsi-food` (+3), category `food` (+2) and "food" in its description (+1), so it scores 6. A place that mentions food only in its description scores 1.

## Step 3: order
- Highest score first, ties broken by id (alphabetical), so output never depends on input order.
- With interests given, places scoring 0 are dropped. No match returns `[]`.
- With no interests, every allowed place is returned with score 0: iconic places first, then local favourites, then by id.

## Known limits
- Exact words only. "Biryani" does not match "food" unless the place is tagged or categorised as food. The recommender should handle meaning, not just spelling.
- Many ties. For `food, heritage` with seniors in December, several places score 6 and the id decides between them. Popularity, distance and opening hours are not considered here; the optimizer handles time and distance.
- Interests are not weighted against each other: a place strong on one interest can outrank one that is moderate on both.

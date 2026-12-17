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

# Recommender (ai-service)

`POST /recommend` in `services/ai-service` ranks candidates with scikit-learn. core-api calls it through `recommend/client.py` and falls back to the baseline above when it can't be used.

## Request and response
Request: `interests`, `group`, `month`, `exclude_ids` and `candidates`, a list of places with `id, name, category, tags, description, kid_friendly, senior_friendly, iconic, local_favorite, hidden_gem`. A bad body returns 422. Response: `{"results": [{id, score, matched_terms}]}`, best first, ties broken by id.

The service is stateless and reads no database: it ranks only the candidates it is sent, so it cannot return a place core-api does not know.

## How it scores
1. **Documents.** Each candidate's tags are repeated 3 times, its category twice and its description once, the same field weights as the baseline. Words are split the same way (lowercase, hyphens split, plural "s" dropped).
2. **TF-IDF.** A `TfidfVectorizer` (with `sublinear_tf`) is fitted on that request's candidates. A word that appears in few places (`dosa`) counts for more than one that appears in many (`food`).
3. **Query.** Every interest word has weight 1. The group adds the words below. Each group's words share a total weight of 0.5 (`GROUP_TOTAL_WEIGHT`), so seniors' four words get 0.125 each and kids' five get 0.1. A group can reorder matches but never outweigh one interest. A group word that is also an interest keeps weight 1. Each word is multiplied by its IDF and the vector is normalised.
4. **Similarity.** The score is the cosine similarity between the query and each place, usually 0.1 to 0.4 for a short query.
5. **Boost.** iconic +0.03, local favourite +0.02, hidden gem +0.02, capped at +0.05 in total (`BOOSTS`, `BOOST_CAP`). The cap is kept small so a famous place can't beat a clearly better match.
6. **Filter.** With interests given, a place must match at least one interest word. Group words reorder the matches but never add a place on their own. With no interests, places are ordered by boost, then id.

`GROUP_TERMS` (in `recommender/rank.py`, recommender only; the baseline does not use them):

| group | words |
|---|---|
| kids | family, park, picnic, zoo, boating |
| seniors | quiet, peaceful, spiritual, garden |
| couple | sunset, cafe, lake, romantic |
| friends | adventure, street, cafe, trek |
| solo | walking, museum, cafe, quiet |

These are our own choices, picked from words that appear in place tags and descriptions, not learned from data.

## Hard rules and fallback
core-api applies the baseline's hard rules (`filter_places`) before calling: it drops `event_based` places, applies the kids/seniors flags, the `avoid_season` month and `exclude_ids`. ai-service checks the kids/seniors flags and `exclude_ids` again as a safety net. The month is validated but not used for scoring, because candidates do not carry `avoid_season`.

The client waits `RECOMMENDER_TIMEOUT_S` (4 s, `recommend/config.py`; `AI_TIMEOUT_S` overrides it). On a timeout or connection error it also wakes ai-service in the background (`recommend/warmup.py`, see `docs/deploy.md`). It falls back to the baseline and returns `source: "baseline"` with a `fallback_reason` when:
- the call times out or cannot connect;
- the response is not 200;
- the body is not valid JSON or is the wrong shape;
- it holds an id that was not sent, or a duplicate id;
- a score is not a finite number.

Otherwise it returns `source: "recommender"`. Both sources return `{id, score, matched_terms, access}`.

## Baseline vs recommender
| | baseline | recommender |
|---|---|---|
| runs in | core-api, always | ai-service, may be down |
| word value | fixed per field | per field, times rarity (IDF) |
| score | whole numbers, many ties | 0 to ~1, few ties |
| long descriptions | a word counts once | sublinear term frequency, normalised by length |
| group | filter only | filter, plus `GROUP_TERMS` in the query |
| popularity | only when interests are empty | bounded boost, at most +0.05 |

Example, food + heritage, seniors, December: the baseline ties Bistupur Jama Masjid with Café Regal at 6, because one passing mention of "food stalls" in the mosque's description earns a point. The recommender puts Birla Temple, Kali Bari Mandir and Jama Masjid on top (0.20 to 0.23): the capped seniors words nudge quiet places up, and `food` (in 46 of 131 places) has a low IDF, so heritage matches still lead.

## Known limits
- Still bag-of-words: no synonyms ("biryani" is not "food") and no meaning.
- `GROUP_TOTAL_WEIGHT = 0.5` is a judgement call, chosen so the group nudges and never leads. Tune it once there is evaluation data.
- IDF is fitted per request, so the same place can score differently when the candidate set changes. Ordering for a given request is still deterministic.

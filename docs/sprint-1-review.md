# Sprint 1 review: Data and API

Closed 2026-12-16. Goal: the API serves 30+ verified places and filters work with tests. **Met.**

## What shipped
| Story | What | PR |
|---|---|---|
| S1-1 | 131 places in `places.json`, plus a spot-check CSV export and safe import tool | [#1](https://github.com/kritikagarg17/jamsphere/pull/1) |
| S1-2 | `GET /api/places` with 13 filters (category, area, kid/senior friendly, max_fee, season, exclude_avoid_season, open_at, include_irregular, q, verification, limit, offset) | [#2](https://github.com/kritikagarg17/jamsphere/pull/2) |
| S1-3 | `GET /api/places/<id>`, with structured `{"error": {code, message}}` responses for 400 and 404 | [#2](https://github.com/kritikagarg17/jamsphere/pull/2) |
| S1-4 | MySQL storage behind `DATA_BACKEND`, plus an idempotent seed that validates the data first | [#3](https://github.com/kritikagarg17/jamsphere/pull/3) |
| S1-5 | Validator runs in CI before tests, so bad data cannot be merged | [#3](https://github.com/kritikagarg17/jamsphere/pull/3) |

## Tests
- core-api: **85 tests**. 80 pass and 5 skip. The 5 skips are the MySQL integration tests, which need `MYSQL_TEST_URL`. CI does not set it, so they skip there too. Sprint 2 should add a MySQL service to CI.
- ai-service: 1 test (health), passing.
- `validate_places.py`: 131 places checked, no errors.
- CI on `main`: core-api, ai-service and frontend all green.

## Place verification (computed from `services/core-api/data/places.json` on main)
| Status | Places |
|---|---|
| unverified | 97 |
| spot-checked | 34 |
| visited | 0 |
| **total** | **131** |

S1-1 counts as done because 34 places are spot-checked (the target was 30). By category: food 46, heritage 30, nature 24, family 21, adventure 10. Every place has fee, hours and coordinates filled in, but for the 97 unverified places those values are still unconfirmed.

## What we learned
- **The famous places are the least checked.** 12 of the 13 places flagged `iconic` are unverified, including Jubilee Park, Dimna Lake, Tata Steel Zoological Park and Dalma. A visitor's first plan will almost certainly include them, so they come first in the next spot-check.
- **Opening hours were the hardest part to get right.** Slots that cross midnight, `closed_days`, and the `exterior_only` and `event_based` access types all needed explicit rules and tests. Places with irregular access are kept out of `open_at` results unless the caller asks for them.
- **An unknown fee must not count as free.** `max_fee` excludes places whose fee is null, so the filter never promises something it cannot back up.
- **The storage swap was cheap because routes only talk to the repository.** A parity test proves the JSON and MySQL backends return identical API responses. This is the module boundary CLAUDE.md asks for.
- **Validate before seeding and in CI.** That catches bad data at the door, not in the optimizer.

## What Sprint 2 needs from the developer (YOU)
The optimizer cannot be honest without real travel legs, and these must not be made up (hard rule 3). For each pair below, please give:
- the mode (auto, cab, walk or bus)
- typical minutes, plus the peak-hour minutes if different
- the fare range in INR
- the source and date

Mark unknown values as null. 31 places have `needs_cab: true`, so cab fares matter most.

**Hubs (most places sit near one of these):** Bistupur, Sakchi, Jubilee Park, Kadma, Sonari, Telco Colony, Golmuri, Northern Town.

**Main places to connect to the nearest hub and to each other:**
- `jubilee-park`, `tata-steel-zoological-park`, `founder-s-statue-jamsetji-tata-statue`
- `dimna-lake`, `dimna-lake-boating-water-sports-zone`
- `dalma-wildlife-sanctuary-hilltop-shiva-temple`
- `hudco-lake-park`, `bhuvaneshwari-temple`
- `rivers-meet-domuhani-confluence`, `kadma-biodiversity-park`, `rankini-mandir-kadma`
- `russi-modi-centre-for-excellence-rmce`, `keenan-stadium`, `jrd-tata-sports-complex`
- `bistupur-main-market-kamani-centre`, `the-madrasi-hotel`, `fakira-chanachur-tulsi-bhavan`
- `chandil-dam-boating-point-island-view`, `sitarampur-dam`, `galudih-barrage`, `ghatshila-subarnarekha-riverfront-bibhuti-mancha` (day trips: one leg from Bistupur is enough)

Also wanted, not blocking:
- Spot-check the 12 unverified iconic places.
- Run `docker compose up --build` from a clean clone on your machine, and note anything that fails. This was not run in the sandbox this sprint.

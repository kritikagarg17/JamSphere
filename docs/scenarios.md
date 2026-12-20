# Planner scenarios: what JamSphere really produces

Four visitor scenarios run against the real planner and the real query parser, through the same endpoints the
frontend calls (`POST /api/itinerary`, `POST /api/parse-query`). The plans below are pasted exactly as the API
returned them: nothing is rounded, reordered or improved. Comments are kept apart, under each plan.

## How these were run

- Run on 2026-12-20 (a Sunday) from branch `docs/scenarios` (main at `8273b59`), with the repo's own data
  (`DATA_BACKEND=json`, `services/core-api/data/places.json`).
- core-api under gunicorn and ai-service under uvicorn, started with the same commands and settings as the
  Dockerfiles and `docker-compose.yml` (`AI_TIMEOUT_S=4`, the local `AI_SERVICE_TOKEN` from `.env.example`).
- `LLM_ENABLED=false`, the `.env.example` default (no LLM keys in the repo). So `source` is `recommender` (the
  ai-service ranking was used), but every "why this stop" line is the built-in template (`why_fallback: disabled`),
  not an LLM sentence.
- Plan date: 2026-12-21, a **Monday**, which is what "kal" (tomorrow) means on the run day. Scenario b's second day
  is Tuesday 2026-12-22. Some places close on Mondays, so another date can give a different plan.

### Rerun

```bash
cd services/ai-service && AI_SERVICE_TOKEN=local-dev-token-not-a-secret python -m uvicorn main:app --port 8000
```

```bash
cd services/core-api && AI_SERVICE_TOKEN=local-dev-token-not-a-secret AI_SERVICE_URL=http://127.0.0.1:8000 DATA_BACKEND=json LLM_ENABLED=false python -m gunicorn --bind 127.0.0.1:5000 app:app
```

```bash
python scripts/run_scenarios.py --date 2026-12-21
```

The script uses the standard library only and prints Markdown; `--json-dir DIR` also saves the raw responses.
`docker compose up --build` works too (core-api on port 5000), but needs MySQL settings in `.env`. "Kal" in
scenario d is resolved by the server's clock, so to reproduce it exactly, run on 2026-12-20 or pass `--date`
as the day after the run.

## Mapping scenarios to real inputs

`POST /api/itinerary` accepts only `date`, `start_time`, `end_time`, `start_zone` (one of 12 zones), `group`
(`kids`, `seniors`, `couple`, `friends`, `solo`), `interests` (words such as `park`, `food`, `nature`, `heritage`,
`lake`), `exclude_ids`, `max_stops` (1–8) and `place_ids`. Inputs the scenarios ask for that have no field:

| Scenario asks for | Closest real input |
|---|---|
| Family of three, child aged 7 | `group: ["kids"]` (no party size, no ages) |
| Arriving at Tatanagar station | `start_zone: "Tatanagar Station"` (also the form's default zone) |
| Two days | Two one-day requests; day 2 sends day 1's place ids as `exclude_ids`. The planner and the form plan one day only; the parser notes "days" but cannot use it. |
| Couple with elderly parents | `group: ["couple", "seniors"]` |
| Easy walking only | No field. `seniors` is the only lever. |
| Half a day | 09:00–13:00 (my choice; the scenario gives no hours) |
| Interests for scenario c | `park`, `lake` (my choice; the scenario names none and the API requires at least one) |
| Start zone and times for b, d | Form defaults: Tatanagar Station, 09:00–18:00 for b; d uses the parsed times |
| `max_stops` | 6, the form's default, for every request |

---

## a. Family with a 7-year-old, one day, parks and food

**Visitor:** a family of three with a 7-year-old, in at Tatanagar station at 10:00, out at 19:00.

Request:

```json
{"date": "2026-12-21", "start_time": "10:00", "end_time": "19:00", "start_zone": "Tatanagar Station", "group": ["kids"], "interests": ["park", "food"], "max_stops": 6}
```

HTTP 200

- mon 2026-12-21, window 10:00–19:00, suggested departure 10:00, finish 18:47 back at Tatanagar Station
- Total travel (high): 127 min; total fare: ₹460–870
- source: `recommender`, fallback_reason: `None`, why_fallback: `disabled`
- verification_mix: `{"spot-checked": 2, "unverified": 4, "visited": 0}`; filtered_counts: `{"event_based": 1, "kids": 7}`

| # | Kind | Place | Zone | Arrive | Wait | Visit | Depart | Open | Fee ₹ | Access | Verification (last_verified) | Why (source) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | visit | Baridih Recreation Park | Golmuri & Sidhgora | 10:27 | 0 min | 10:27, 35 min | 11:02 | 05:30-19:30 | 0 | regular | unverified (2026-12-16) | Matches park; confirm hours before you go. 14–27 min by reserved auto from Tatanagar Station. (template) |
| 2 | visit | Sidhgora Town Hall Park & Pond | Golmuri & Sidhgora | 11:12 | 0 min | 11:12, 45 min | 11:57 | 05:30-20:00 | 0 | regular | spot-checked (2026-12-16) | Matches family and park; open for your visit. 10 min by reserved auto from Baridih Recreation Park. (template) |
| 3 | lunch | Sakchi Khau Gali & Street Food Hub | Sakchi & Jubilee Park | 12:15 | 15 min | 12:30, 50 min | 13:20 | 07:00-22:00 | 0 | regular | unverified (2026-12-16) | Your lunch stop; confirm hours before you go. 10–18 min by reserved auto from Sidhgora Town Hall Park & Pond. (template) |
| 4 | visit | Jubilee Park | Sakchi & Jubilee Park | 13:30 | 0 min | 13:30, 120 min | 15:30 | 05:00-21:00 | 0 | regular | unverified (2026-12-16) | Matches park and picnic; confirm hours before you go. 10 min by reserved auto. (template) |
| 5 | visit | Bhatia Park | Kadma | 15:52 | 0 min | 15:52, 60 min | 16:52 | 05:30-20:00 | 0 | regular | spot-checked (2026-12-16) | Matches family and park; open for your visit. 12–22 min by reserved auto from Jubilee Park. (template) |
| 6 | visit | Jus Jumpin & Smaaash Gaming Arena | Bistupur & Northern Town | 17:14 | 0 min | 17:14, 75 min | 18:29 | 11:00-21:30 | 250 | regular | unverified (2026-12-16) | Matches family and food; confirm hours before you go. 11–22 min by reserved auto from Bhatia Park. (template) |

| Leg | From → To | Mode | Minutes | Fare | Fare note | Estimate |
|---|---|---|---|---|---|---|
| 1 | Tatanagar Station → Baridih Recreation Park | reserved_auto | 14–27 | ₹120–160 | null | estimated |
| 2 | Baridih Recreation Park → Sidhgora Town Hall Park & Pond | reserved_auto | 10–10 | ₹0–100 | rough range | estimated |
| 3 | Sidhgora Town Hall Park & Pond → Sakchi Khau Gali & Street Food Hub | reserved_auto | 10–18 | ₹70–110 | null | sourced |
| 4 | Sakchi Khau Gali & Street Food Hub → Jubilee Park | reserved_auto | 10–10 | ₹0–100 | rough range | estimated |
| 5 | Jubilee Park → Bhatia Park | reserved_auto | 12–22 | ₹90–130 | null | sourced |
| 6 | Bhatia Park → Jus Jumpin & Smaaash Gaming Arena | reserved_auto | 11–22 | ₹100–140 | null | estimated |
| 7 | Jus Jumpin & Smaaash Gaming Arena → Tatanagar Station | reserved_auto | 10–18 | ₹80–130 | null | sourced |

Notes:
- Times and fares are approximate; travel times use the high estimate.
- Cab and reserved auto fares are per vehicle; shared auto is per person. Entry fees are not included.
- To fit a 45-minute lunch, Sumant Moolgaokar Park (Telco Park) was left out.
- Some stops are unverified: check opening hours before you go.

Dropped:
- Tata Steel Zoological Park: closed (closed on Mondays)
- Nicco Jubilee Amusement Park: out_of_time (stop limit of 6 reached with higher-scoring places)
- Sumant Moolgaokar Park (Telco Park): lunch (left out to make room for the lunch break)
- Brubeck Bakery & Café: out_of_time (stop limit of 6 reached with higher-scoring places)
- Birsanagar Sunday Park (Zone 1B Park): low_score (outside the top 8 open places)
- Kadma Biodiversity Park: low_score (outside the top 8 open places)
- Jayanti Sarovar (Jubilee Lake): low_score (outside the top 8 open places)
- Tandoori Hut (South Park): low_score (outside the top 8 open places)
- Al Karim Food Van (Beldih Lake): low_score (outside the top 8 open places)
- Balbir Fried Chicken (BFC): low_score (outside the top 8 open places)
- P&M Hi-Tech City Centre Mall: low_score (outside the top 8 open places)
- Prabir's Egg Roll: low_score (outside the top 8 open places)
- Kewat Litti: low_score (outside the top 8 open places)
- Bistupur Khau Gali: low_score (outside the top 8 open places)

**Good:** every stop is open when visited, the zoo is correctly dropped as closed on Mondays, and the plan uses a
reserved auto for the whole family with a stated reason. Fares are per vehicle and add up to the total.

**Weak:** four of six stops are unverified. Only one real food stop (lunch); the "food" match for the last stop is
a gaming arena. The family is back at the station at 18:47, 13 minutes before the 19:00 end, with no buffer for a
train. Two same-zone legs show a fare of ₹0–100 and a fixed 10 minutes.

---

## b. Solo traveller, two days, nature and history

**Visitor:** one person with two full days, interested in nature and history (`heritage` is the closest interest).

Request:

```json
{"date": "2026-12-21", "start_time": "09:00", "end_time": "18:00", "start_zone": "Tatanagar Station", "group": ["solo"], "interests": ["nature", "heritage"], "max_stops": 6}
```

HTTP 200

- mon 2026-12-21, window 09:00–18:00, suggested departure 09:00, finish 15:26 back at Tatanagar Station
- Total travel (high): 116 min; total fare: ₹230–505
- source: `recommender`, fallback_reason: `None`, why_fallback: `disabled`
- verification_mix: `{"spot-checked": 1, "unverified": 4, "visited": 0}`; filtered_counts: `{"event_based": 1}`

| # | Kind | Place | Zone | Arrive | Wait | Visit | Depart | Open | Fee ₹ | Access | Verification (last_verified) | Why (source) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | visit | Jayanti Sarovar (Jubilee Lake) | Sakchi & Jubilee Park | 09:25 | 0 min | 09:25, 60 min | 10:25 | 06:00-18:00 | 0 | regular | unverified (2026-12-16) | Matches nature and walking; confirm hours before you go. 15–25 min by shared auto from Tatanagar Station. (template) |
| 2 | visit | Birla Temple (Cable Town) | Golmuri & Sidhgora | 10:43 | 0 min | 10:43, 35 min | 11:18 | 06:00-12:00 | 0 | regular | unverified (2026-12-16) | Matches heritage and quiet; confirm hours before you go. 10–18 min by shared auto. (template) |
| 3 | visit | Baridih Recreation Park | Golmuri & Sidhgora | 11:28 | 0 min | 11:28, 35 min | 12:03 | 05:30-19:30 | 0 | regular | unverified (2026-12-16) | Matches nature and quiet; confirm hours before you go. 10 min by reserved auto from Birla Temple (Cable Town). (template) |
| 4 | visit | Sidhgora Town Hall Park & Pond | Golmuri & Sidhgora | 12:13 | 0 min | 12:13, 45 min | 12:58 | 05:30-20:00 | 0 | regular | spot-checked (2026-12-16) | Matches nature and walking; open for your visit. 10 min by reserved auto from Baridih Recreation Park. (template) |
| 5 | lunch | Lunch break | null | 12:58 | 0 min | 12:58, 45 min | 13:43 | null | null | null | None (None) | null |
| 6 | visit | Sumant Moolgaokar Park (Telco Park) | Telco & Birsanagar | 14:08 | 0 min | 14:08, 50 min | 14:58 | 05:30-20:00 | 0 | regular | unverified (2026-12-16) | Matches nature and quiet; confirm hours before you go. 13–25 min by cab from Sidhgora Town Hall Park & Pond. (template) |

| Leg | From → To | Mode | Minutes | Fare | Fare note | Estimate |
|---|---|---|---|---|---|---|
| 1 | Tatanagar Station → Jayanti Sarovar (Jubilee Lake) | shared_auto | 15–25 | ₹20–25 | null | sourced |
| 2 | Jayanti Sarovar (Jubilee Lake) → Birla Temple (Cable Town) | shared_auto | 10–18 | ₹15–25 | null | sourced |
| 3 | Birla Temple (Cable Town) → Baridih Recreation Park | reserved_auto | 10–10 | ₹0–100 | rough range | estimated |
| 4 | Baridih Recreation Park → Sidhgora Town Hall Park & Pond | reserved_auto | 10–10 | ₹0–100 | rough range | estimated |
| 5 | Sidhgora Town Hall Park & Pond → Lunch break | none | 0–0 | ₹0–0 | null | estimated |
| 6 | Sidhgora Town Hall Park & Pond → Sumant Moolgaokar Park (Telco Park) | cab | 13–25 | ₹170–230 | null | estimated |
| 7 | Sumant Moolgaokar Park (Telco Park) → Tatanagar Station | shared_auto | 18–28 | ₹25–25 | via Sakchi | sourced |

Notes:
- Times and fares are approximate; travel times use the high estimate.
- Cab and reserved auto fares are per vehicle; shared auto is per person. Entry fees are not included.
- No food place on your list fits at lunchtime, so the plan keeps a free lunch break: eat near where you are.
- Some stops are unverified: check opening hours before you go.

Dropped:
- Ghatshila Subarnarekha Riverfront (Bibhuti Mancha): out_of_time (did not fit alongside higher-scoring stops)
- Chandil Dam: out_of_time (did not fit alongside higher-scoring stops)
- Burudih Lake: out_of_time (did not fit alongside higher-scoring stops)
- Beldih Lake: low_score (outside the top 8 open places)
- Kali Bari Mandir (Bistupur / Northern Town): low_score (outside the top 8 open places)
- Bistupur Jama Masjid: low_score (outside the top 8 open places)
- Parsi Fire Temple (Agiary) Exterior View: low_score (outside the top 8 open places)
- Tinplate Kali Mandir: low_score (outside the top 8 open places)
- Jubilee Park: low_score (outside the top 8 open places)
- Birsanagar Sunday Park (Zone 1B Park): low_score (outside the top 8 open places)
- Sitarampur Dam: low_score (outside the top 8 open places)
- Russi Modi Centre for Excellence (RMCE): low_score (outside the top 8 open places)
- Beldih Club & Golf Course Surroundings: low_score (outside the top 8 open places)
- Rankini Mandir (Kadma): low_score (outside the top 8 open places)
- Kadma Biodiversity Park: low_score (outside the top 8 open places)

Request:

```json
{"date": "2026-12-22", "start_time": "09:00", "end_time": "18:00", "start_zone": "Tatanagar Station", "group": ["solo"], "interests": ["nature", "heritage"], "max_stops": 6, "exclude_ids": ["jayanti-sarovar-jubilee-lake", "birla-temple-cable-town", "baridih-recreation-park", "sidhgora-town-hall-park-pond", "sumant-moolgaokar-park-telco-park"]}
```

HTTP 200

- tue 2026-12-22, window 09:00–18:00, suggested departure 09:00, finish 17:06 back at Tatanagar Station
- Total travel (high): 125 min; total fare: ₹245–455
- source: `recommender`, fallback_reason: `None`, why_fallback: `disabled`
- verification_mix: `{"spot-checked": 1, "unverified": 4, "visited": 0}`; filtered_counts: `{"event_based": 1, "excluded": 5}`

| # | Kind | Place | Zone | Arrive | Wait | Visit | Depart | Open | Fee ₹ | Access | Verification (last_verified) | Why (source) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | visit | Sitarampur Dam | Adityapur & Jugsalai | 09:24 | 0 min | 09:24, 60 min | 10:24 | 06:00-17:30 | 0 | regular | spot-checked (2026-12-16) | Matches nature and quiet; open for your visit. 12–24 min by cab from Tatanagar Station. (template) |
| 2 | visit | Kali Bari Mandir (Bistupur / Northern Town) | Bistupur & Northern Town | 10:44 | 0 min | 10:44, 35 min | 11:19 | 06:00-12:00 | 0 | regular | unverified (2026-12-16) | Matches heritage and quiet; confirm hours before you go. 10–20 min by shared auto from Sitarampur Dam. (template) |
| 3 | visit | Beldih Lake | Bistupur & Northern Town | 11:29 | 0 min | 11:29, 40 min | 12:09 | 05:30-20:00 | 0 | regular | unverified (2026-12-16) | Matches nature and quiet; confirm hours before you go. 10 min by reserved auto. (template) |
| 4 | lunch | Lunch break | null | 12:09 | 21 min | 12:30, 45 min | 13:15 | null | null | null | None (None) | null |
| 5 | visit | Jubilee Park | Sakchi & Jubilee Park | 13:30 | 0 min | 13:30, 120 min | 15:30 | 05:00-21:00 | 0 | regular | unverified (2026-12-16) | Matches nature and walking; confirm hours before you go. 8–15 min by shared auto from Beldih Lake. (template) |
| 6 | visit | Birsanagar Sunday Park (Zone 1B Park) | Telco & Birsanagar | 15:58 | 0 min | 15:58, 40 min | 16:38 | 05:30-19:30 | 0 | regular | unverified (2026-12-16) | Matches nature and walking; confirm hours before you go. 16–28 min by shared auto from Jubilee Park. (template) |

| Leg | From → To | Mode | Minutes | Fare | Fare note | Estimate |
|---|---|---|---|---|---|---|
| 1 | Tatanagar Station → Sitarampur Dam | cab | 12–24 | ₹160–260 | null | estimated |
| 2 | Sitarampur Dam → Kali Bari Mandir (Bistupur / Northern Town) | shared_auto | 10–20 | ₹20–30 | 1 transfer via Sakchi/Bistupur | estimated |
| 3 | Kali Bari Mandir (Bistupur / Northern Town) → Beldih Lake | reserved_auto | 10–10 | ₹0–100 | rough range | estimated |
| 4 | Beldih Lake → Lunch break | none | 0–0 | ₹0–0 | null | estimated |
| 5 | Beldih Lake → Jubilee Park | shared_auto | 8–15 | ₹15–15 | null | sourced |
| 6 | Jubilee Park → Birsanagar Sunday Park (Zone 1B Park) | shared_auto | 16–28 | ₹25–25 | null | sourced |
| 7 | Birsanagar Sunday Park (Zone 1B Park) → Tatanagar Station | shared_auto | 18–28 | ₹25–25 | via Sakchi | sourced |

Notes:
- Times and fares are approximate; travel times use the high estimate.
- Cab and reserved auto fares are per vehicle; shared auto is per person. Entry fees are not included.
- No food place on your list fits at lunchtime, so the plan keeps a free lunch break: eat near where you are.
- Some stops are unverified: check opening hours before you go.

Dropped:
- Ghatshila Subarnarekha Riverfront (Bibhuti Mancha): out_of_time (did not fit alongside higher-scoring stops)
- Chandil Dam: out_of_time (did not fit alongside higher-scoring stops)
- Burudih Lake: out_of_time (did not fit alongside higher-scoring stops)
- Kadma Biodiversity Park: low_score (outside the top 8 open places)
- Dalma Trekking Trail (Makulakocha to Pindrabera): low_score (outside the top 8 open places)
- Bistupur Jama Masjid: low_score (outside the top 8 open places)
- Palna Dam: low_score (outside the top 8 open places)
- Dimna Lake: low_score (outside the top 8 open places)
- Parsi Fire Temple (Agiary) Exterior View: low_score (outside the top 8 open places)
- Tinplate Kali Mandir: low_score (outside the top 8 open places)
- Beldih Club & Golf Course Surroundings: low_score (outside the top 8 open places)
- Hudco Lake & Park: low_score (outside the top 8 open places)
- Narwa Pahar Riverbed & Hills: low_score (outside the top 8 open places)
- Russi Modi Centre for Excellence (RMCE): low_score (outside the top 8 open places)
- Rankini Mandir (Kadma): low_score (outside the top 8 open places)

**Good:** day 2 repeats no place from day 1, and shared autos are used where the solo traveller can take them,
keeping fares low (₹230–505 and ₹245–455 a day).

**Weak:** day 1 ends at 15:26 with 2½ hours unused, while Chandil Dam, Ghatshila riverfront and Burudih Lake are
dropped as "did not fit". History is thin: two temples in two days, and the free lunch break takes one of the six
stop slots. On day 2 the traveller waits 21 minutes to start a lunch break that is not at any place. Two days are
only possible by hand with `exclude_ids`; the site cannot do it.

---

## c. Couple with elderly parents, half a day, easy walking

**Visitor:** a couple travelling with elderly parents, a morning only, who need easy walking.

Request:

```json
{"date": "2026-12-21", "start_time": "09:00", "end_time": "13:00", "start_zone": "Tatanagar Station", "group": ["couple", "seniors"], "interests": ["park", "lake"], "max_stops": 6}
```

HTTP 200

- mon 2026-12-21, window 09:00–13:00, suggested departure 09:00, finish 12:59 back at Tatanagar Station
- Total travel (high): 89 min; total fare: ₹739–1099
- source: `recommender`, fallback_reason: `None`, why_fallback: `disabled`
- verification_mix: `{"spot-checked": 0, "unverified": 3, "visited": 0}`; filtered_counts: `{"event_based": 1, "seniors": 29}`

| # | Kind | Place | Zone | Arrive | Wait | Visit | Depart | Open | Fee ₹ | Access | Verification (last_verified) | Why (source) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | visit | Beldih Lake | Bistupur & Northern Town | 09:18 | 0 min | 09:18, 40 min | 09:58 | 05:30-20:00 | 0 | regular | unverified (2026-12-16) | Matches lake and quiet; confirm hours before you go. 10–18 min by cab from Tatanagar Station. (template) |
| 2 | visit | Jayanti Sarovar (Jubilee Lake) | Sakchi & Jubilee Park | 10:13 | 0 min | 10:13, 60 min | 11:13 | 06:00-18:00 | 0 | regular | unverified (2026-12-16) | Matches lake and park; confirm hours before you go. 8–15 min by cab from Beldih Lake. (template) |
| 3 | visit | Sumant Moolgaokar Park (Telco Park) | Telco & Birsanagar | 11:41 | 0 min | 11:41, 50 min | 12:31 | 05:30-20:00 | 0 | regular | unverified (2026-12-16) | Matches lake and park; confirm hours before you go. 16–28 min by cab from Jayanti Sarovar (Jubilee Lake). (template) |

| Leg | From → To | Mode | Minutes | Fare | Fare note | Estimate |
|---|---|---|---|---|---|---|
| 1 | Tatanagar Station → Beldih Lake | cab | 10–18 | ₹150–250 | null | sourced |
| 2 | Beldih Lake → Jayanti Sarovar (Jubilee Lake) | cab | 8–15 | ₹120–180 | null | sourced |
| 3 | Jayanti Sarovar (Jubilee Lake) → Sumant Moolgaokar Park (Telco Park) | cab | 16–28 | ₹220–320 | null | sourced |
| 4 | Sumant Moolgaokar Park (Telco Park) → Tatanagar Station | cab | 18–28 | ₹249–349 | null | sourced |

Notes:
- Times and fares are approximate; travel times use the high estimate.
- Cab and reserved auto fares are per vehicle; shared auto is per person. Entry fees are not included.
- Some stops are unverified: check opening hours before you go.

Dropped:
- Hudco Lake & Park: out_of_time (did not fit alongside higher-scoring stops)
- Burudih Lake: too_far (103 min there and 103 min back leave no time for a 120 min visit)
- Dimna Lake: out_of_time (did not fit alongside higher-scoring stops)
- Baridih Recreation Park: out_of_time (did not fit alongside higher-scoring stops)
- Jubilee Park: out_of_time (did not fit alongside higher-scoring stops)
- Bhatia Park: low_score (outside the top 8 open places)
- Tata Steel Zoological Park: closed (closed on Mondays)
- Sidhgora Town Hall Park & Pond: low_score (outside the top 8 open places)
- Kadma Biodiversity Park: low_score (outside the top 8 open places)
- Telco Recreation Club & Telco Plaza: low_score (outside the top 8 open places)
- Birsanagar Sunday Park (Zone 1B Park): low_score (outside the top 8 open places)
- Patamda Rural Valley & Hills: low_score (outside the top 8 open places)
- Rankini Mandir (Kadma): low_score (outside the top 8 open places)
- Brubeck Bakery & Café: low_score (outside the top 8 open places)
- Sir Dorabji Tata Park: low_score (outside the top 8 open places)
- Founder's Statue (Jamsetji Tata Statue): low_score (outside the top 8 open places)
- Bistupur Gurudwara Sahib: low_score (outside the top 8 open places)

**Good:** a calm plan of three lakes and parks with no waits; every leg is a cab, which suits older travellers,
and `seniors` filtered out 29 places.

**Weak:** all three stops are unverified, and nothing says how much walking each needs, so "easy walking" is
not checked. The plan ends at 12:59 against a 13:00 end, with one minute to spare. Cabs for four legs cost
₹739–1099 for a half day.

---

## d. "Describe your day" in Hinglish

**Visitor:** a family typing "Kal subah 9 baje pahunchenge, bachche ke saath, shaam 6 baje tak, park aur khana"
in the Describe your day box.

The plan request below uses the parser's fields as the form does when every chip is kept
(`frontend/src/lib/describe.ts` `applyChips`); zone and stop limit stay at the form defaults.

Request: `{"text": "Kal subah 9 baje pahunchenge, bachche ke saath, shaam 6 baje tak, park aur khana"}`

HTTP 200

| Field | Value | Label | Source words | Lang | Use |
|---|---|---|---|---|---|
| date | "2026-12-21" | Monday 21 Dec | kal | hi-Latn | form |
| time | {"end": "12:00", "start": "06:00", "window": "morning"} | Morning 06:00–12:00 | subah | hi-Latn | form |
| group | "kids" | With kids | bachche | hi-Latn | form |
| time | {"end": "20:00", "start": "16:00", "window": "evening"} | Evening 16:00–20:00 | shaam | hi-Latn | form |
| interest | "park" | Parks | park | en | form |
| interest | "food" | Food | khana | hi-Latn | form |
| start_time | "09:00" | Start 09:00 | 9 baje | hi-Latn | form |
| end_time | "18:00" | End 18:00 | 6 baje | hi-Latn | form |

Ignored: `[{"lang": null, "word": "pahunchenge"}]`; declined: `[]`

understood: `{"categories": [], "date": "2026-12-21", "days": null, "end_time": "18:00", "group": ["kids"], "hours": null, "interests": ["park", "food"], "kid_friendly": true, "max_fee": null, "senior_friendly": null, "start_time": "09:00", "time_of_day": ["morning", "evening"]}`

Request:

```json
{"date": "2026-12-21", "start_time": "09:00", "end_time": "18:00", "start_zone": "Tatanagar Station", "group": ["kids"], "interests": ["park", "food"], "max_stops": 6}
```

HTTP 200

- mon 2026-12-21, window 09:00–18:00, suggested departure 09:00, finish 17:47 back at Tatanagar Station
- Total travel (high): 132 min; total fare: ₹530–870
- source: `recommender`, fallback_reason: `None`, why_fallback: `disabled`
- verification_mix: `{"spot-checked": 2, "unverified": 4, "visited": 0}`; filtered_counts: `{"event_based": 1, "kids": 7}`

| # | Kind | Place | Zone | Arrive | Wait | Visit | Depart | Open | Fee ₹ | Access | Verification (last_verified) | Why (source) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | visit | Baridih Recreation Park | Golmuri & Sidhgora | 09:27 | 0 min | 09:27, 35 min | 10:02 | 05:30-19:30 | 0 | regular | unverified (2026-12-16) | Matches park; confirm hours before you go. 14–27 min by reserved auto from Tatanagar Station. (template) |
| 2 | visit | Sidhgora Town Hall Park & Pond | Golmuri & Sidhgora | 10:12 | 0 min | 10:12, 45 min | 10:57 | 05:30-20:00 | 0 | regular | spot-checked (2026-12-16) | Matches family and park; open for your visit. 10 min by reserved auto from Baridih Recreation Park. (template) |
| 3 | visit | Jubilee Park | Sakchi & Jubilee Park | 11:15 | 0 min | 11:15, 120 min | 13:15 | 05:00-21:00 | 0 | regular | unverified (2026-12-16) | Matches park and picnic; confirm hours before you go. 10–18 min by reserved auto. (template) |
| 4 | lunch | Brubeck Bakery & Café | Bistupur & Northern Town | 13:30 | 0 min | 13:30, 60 min | 14:30 | 09:00-22:30 | 0 | regular | unverified (2026-12-16) | Your lunch stop; confirm hours before you go. 8–15 min by reserved auto from Jubilee Park. (template) |
| 5 | visit | Bhatia Park | Kadma | 14:52 | 0 min | 14:52, 60 min | 15:52 | 05:30-20:00 | 0 | regular | spot-checked (2026-12-16) | Matches family and park; open for your visit. 11–22 min by reserved auto from Brubeck Bakery & Café. (template) |
| 6 | visit | Jus Jumpin & Smaaash Gaming Arena | Bistupur & Northern Town | 16:14 | 0 min | 16:14, 75 min | 17:29 | 11:00-21:30 | 250 | regular | unverified (2026-12-16) | Matches family and food; confirm hours before you go. 11–22 min by reserved auto from Bhatia Park. (template) |

| Leg | From → To | Mode | Minutes | Fare | Fare note | Estimate |
|---|---|---|---|---|---|---|
| 1 | Tatanagar Station → Baridih Recreation Park | reserved_auto | 14–27 | ₹120–160 | null | estimated |
| 2 | Baridih Recreation Park → Sidhgora Town Hall Park & Pond | reserved_auto | 10–10 | ₹0–100 | rough range | estimated |
| 3 | Sidhgora Town Hall Park & Pond → Jubilee Park | reserved_auto | 10–18 | ₹70–110 | null | sourced |
| 4 | Jubilee Park → Brubeck Bakery & Café | reserved_auto | 8–15 | ₹60–90 | null | sourced |
| 5 | Brubeck Bakery & Café → Bhatia Park | reserved_auto | 11–22 | ₹100–140 | null | estimated |
| 6 | Bhatia Park → Jus Jumpin & Smaaash Gaming Arena | reserved_auto | 11–22 | ₹100–140 | null | estimated |
| 7 | Jus Jumpin & Smaaash Gaming Arena → Tatanagar Station | reserved_auto | 10–18 | ₹80–130 | null | sourced |

Notes:
- Times and fares are approximate; travel times use the high estimate.
- Cab and reserved auto fares are per vehicle; shared auto is per person. Entry fees are not included.
- To fit a 45-minute lunch, Sumant Moolgaokar Park (Telco Park) was left out.
- Some stops are unverified: check opening hours before you go.

Dropped:
- Tata Steel Zoological Park: closed (closed on Mondays)
- Nicco Jubilee Amusement Park: out_of_time (stop limit of 6 reached with higher-scoring places)
- Sumant Moolgaokar Park (Telco Park): lunch (left out to make room for the lunch break)
- Birsanagar Sunday Park (Zone 1B Park): low_score (outside the top 8 open places)
- Kadma Biodiversity Park: low_score (outside the top 8 open places)
- Jayanti Sarovar (Jubilee Lake): low_score (outside the top 8 open places)
- Tandoori Hut (South Park): low_score (outside the top 8 open places)
- Al Karim Food Van (Beldih Lake): low_score (outside the top 8 open places)
- Balbir Fried Chicken (BFC): low_score (outside the top 8 open places)
- P&M Hi-Tech City Centre Mall: low_score (outside the top 8 open places)
- Sakchi Khau Gali & Street Food Hub: low_score (outside the top 8 open places)
- Prabir's Egg Roll: low_score (outside the top 8 open places)
- Kewat Litti: low_score (outside the top 8 open places)
- Bistupur Khau Gali: low_score (outside the top 8 open places)

**Good:** the parser read the sentence correctly: tomorrow, 09:00 to 18:00, with kids, parks and food.
"subah"/"shaam" only add time-of-day chips that the explicit "9 baje" and "6 baje" override, so they do no harm.
The plan is close to scenario a, as it should be.

**Weak:** "pahunchenge" (we will arrive) is ignored, so the parser does not know the visitor is arriving, and the
start zone stays at the default. Four of six stops are unverified, and lunch at Brubeck Bakery takes 60 minutes.

---

## Problems seen

Not fixed here; listed for the backlog.

1. **Unused time with places left out (b, day 1).** The day ends at 15:26 of an 18:00 window while three places
   are dropped as "did not fit alongside higher-scoring stops".
2. **A free lunch break uses a stop slot.** With `max_stops: 6`, the "Lunch break" that names no place counts as one
   of the six (b, both days), so each day has only five places.
3. **Same-zone legs:** fare `₹0–100` (`rough range`) and a fixed 10–10 minutes (a, b, d). A ₹0 reserved auto fare is
   not realistic.
4. **Lunch-break pseudo-leg:** the legs list holds a leg "→ Lunch break" with mode `none`, 0–0 min, ₹0–0.
5. **Waiting before a free lunch break** (b, day 2): 21 minutes of waiting to start a break that is not at a place.
6. **Weak interest matches:** a gaming arena is the second "food" stop (a, d); `why` lines name tags the visitor
   did not ask for ("Matches park and picnic", "Matches heritage and quiet"). History gets two stops in two days (b).
7. **No end buffer:** a ends 13 minutes before the end time and c one minute before; nothing allows for catching a
   train.
8. **Most stops are unverified:** 4/6 (a), 4/5 and 4/5 (b), 3/3 (c), 4/6 (d). Each is flagged, and the plan notes say
   so.
9. **Inputs the planner cannot take:** party size, ages, walking effort, multi-day trips, and arrival (parser
   ignores "pahunchenge").
10. **Lunch note wording:** "To fit a 45-minute lunch…" while the lunch stops shown are 50 (a) and 60 (d) minutes;
    the planner uses the place's own visit time when it is longer (`planner/config.py`).
11. **Half-day cost for seniors:** cab-only legs make c the most expensive plan (₹739–1099) though it is the shortest.

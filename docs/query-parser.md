# Query parser: "Describe your day"

A visitor types a sentence in English, Hindi (Devanagari) or Hinglish. `POST /api/parse-query` turns it into the planner's form fields and answers with what it understood, what the visitor said no to, and which words it skipped. The Plan page shows these as chips the visitor can remove, then **Fill the form** fills the form. Nothing is built until the visitor presses Build my day.

It is deterministic and rule-based (`services/core-api/query/`). No LLM, no fuzzy matching, no new dependency.

## API

`POST /api/parse-query` with `{"text": "..."}` (one string field, anything else is a 400).

```json
{
  "understood": {"interests": ["lake"], "categories": [], "group": ["kids"], "kid_friendly": true,
                 "senior_friendly": null, "max_fee": 0, "date": "2026-12-20", "time_of_day": ["morning"],
                 "start_time": "06:00", "end_time": "12:00", "hours": null, "days": null},
  "chips": [{"field": "interest", "value": "lake", "label": "Lakes", "source": "झील", "lang": "hi", "use": "form"}],
  "declined": [{"field": "interest", "value": "temple", "label": "Temples", "source": "mandir", "lang": "hi-Latn"}],
  "ignored": [{"word": "quiet", "lang": null}],
  "truncated": false,
  "nothing_understood": false,
  "prompt": null
}
```

- `use: "form"` chips fill a form field: interests, group, date, start and end time.
- `use: "noted"` chips are understood but the planner cannot use them yet: entry fee (`max_fee`), categories, and a number of days. They are shown under "Noted, but the planner can't use it yet" and change nothing.
- `lang` is `hi` for Devanagari, `hi-Latn` for Hindi in Roman letters, `en`, or `null` for unknown words. The UI puts it on the element as `lang`.
- When no chip is understood, `prompt` asks the visitor to name what they like, who is with them, or how many hours they have.

**Privacy and limits.** The sentence is never logged or stored. The request log line has only method, path, status and time. The route has its own rate limit of 10 per minute per IP (`ratelimit.py`), tighter than the itinerary's 20. Only the first 300 characters are read (`truncated: true` beyond that), and bodies over 16 KB are refused with 413.

## What it understands

Words live in `services/core-api/data/query_synonyms.csv` (`word, language, maps_to, status`). Only `status=active` rows are used. `to_confirm` rows wait for a human check and are switched off. A test fails if a row points to an unknown target or interest, or if two active rows conflict.

| maps_to | Examples |
|---|---|
| `interest:<id>` (only ids from `GET /api/interests`) | temples, mandir, मंदिर, टेम्पल; lake, jheel, झील, लेक |
| `category:<id>` (noted) | restaurant, dhaba, ढाबा (also `interest:food`) |
| `group:<id>` | kids, bachche, बच्चे; friends, dost, दोस्त; wife, पत्नी; alone, akele, अकेले; grandparents, dadi, नानी |
| `time:<window>` | morning, subah, सुबह; evening, shaam, शाम; full day, pura din, पूरा दिन |
| `date:` / `day:` | today, aaj, आज; tomorrow; Sunday, ravivar, रविवार, संडे |
| `fee:0` | free, muft, मुफ़्त, फ्री |
| `fee_word` | fee, ticket, फ़ीस, टिकट (only meaningful when negated, see below) |
| `num:<n>` | two, do, दो; five, paanch, पाँच |
| `unit:` | hours, ghante, घंटे; days, din, दिन; baje, बजे; am, pm; rupees, ₹, रुपये |
| `neg:forward` / `neg:backward` | no, not, without, skip, bina / nahi, mat, नहीं, मत, छोड़ो, के बिना |
| `join` / `break` | and, or, aur, ya, और, या / but, lekin, par, लेकिन, पर |
| `mark:start` / `mark:end` | from, after, se, से / till, by, to, tak, तक |
| `filler` | with, my, ke, saath, के, साथ: carry no request; never shown as skipped |

### Time-of-day windows (IST)

The only copy is `TIME_WINDOWS` in `services/core-api/query/windows.py`. A test checks that this table matches it.

| window | start | end |
|---|---|---|
| early_morning | 05:30 | 08:30 |
| morning | 06:00 | 12:00 |
| afternoon | 12:00 | 16:00 |
| evening | 16:00 | 20:00 |
| night | 19:00 | 22:00 |
| full_day | 09:00 | 18:00 |

When a sentence names several windows, the day runs from the earliest start to the latest end. Clock times win over windows. Hours count from the start (`morning, 3 hours` gives 06:00 to 09:00). With hours and no start, the end moves from the form's current start. An end at or before the start is dropped. The frontend applies the same rule (`frontend/src/lib/describe.ts`), so removing a chip updates the times.

## Rules

1. **Normalisation before matching.** The text goes through Unicode NFC and casefolding. Zero-width characters are removed. Curly apostrophes are straightened, and apostrophes inside words are dropped (don't becomes dont). Latin accents are stripped (café becomes cafe). The Devanagari nukta is removed (फ़ीस becomes फीस) and chandrabindu is read as anusvara (पाँच becomes पांच). Devanagari digits ०–९ become 0–9. Matching is exact on whole words after this, longest phrase first (up to 4 words). Typos are not matched.
2. **Numbers count only next to a unit or a time of day.** This covers digits and number words: `4 hours`, `दो घंटे`, `do ghante`, `6 baje`, `₹100`, `shaam 6`. A number standing alone is skipped. "दो" in "काम करके दो" means "give", and it is skipped.
3. **Clock hours are not guessed.** `13:00` to `23:59` are read as they are. An hour from 1 to 12 needs am or pm, or a time of day in the same clause (`subah 9 baje`, `शाम 6 बजे`). Otherwise it is skipped (`9 baje`, `from 9 to 5`). English markers come before a time (`from 9am`, `till 6pm`) and Hindi ones after it (`9 बजे से`, `5 baje tak`). Without a marker, the first time is the start and the second is the end.
4. **Negation.** English negation words apply to the keyword just after them (`no temples`). Hindi ones apply to the keyword just before them (`मंदिर नहीं`). Up to two other words may sit in between. If nothing is found in that direction, the other direction is tried (`mat le jao mandir`). Negation carries across and, or, aur, ya, और and या (`no temples or parks` negates both). It stops at punctuation (including ।) and at but, lekin, magar, par, लेकिन, मगर and पर.
5. **A negated keyword is never selected.** It is listed under "You said no to" (`declined`). If the form already had that interest or group, Fill the form removes it. The planner has no interest exclusions, so nothing else is sent.
6. **Negated fee words mean free.** `no entry fee`, `without ticket`, `बिना फ़ीस`, `फ़ीस नहीं`, `bina ticket`, `ticket ke bina` and `fees nahi` all set `max_fee` to 0. Negating `free` itself (`not free`) is shown as declined.
7. **Dates use Asia/Kolkata.** A weekday means its next date, today included. `kal`/`कल` is read as tomorrow and `parso`/`परसों` as the day after tomorrow.
8. **Unknown words are reported, never guessed.** Every word that is not a filler and was not used is listed under "Words I skipped". If nothing is understood, the visitor is asked what they want.
9. **Interests are only the planner's.** An interest word that `GET /api/interests` does not serve (no place matches it) is skipped.

## Limits

- "free" always means free entry, so "I'm free in the evening" sets free entry. Remove the chip if that's wrong.
- It handles one day. "2 days" is noted but does not plan a second day.
- Times like "6 in the evening" are not read. Only a time of day right next to the number is used (`evening 6`, `shaam 6 baje`).
- No spelling tolerance: `templs` and `mandr` are skipped. Add common spellings to the CSV instead.
- Chips show the visitor's words after normalisation (lowercase, no nukta).
- "kal" can mean yesterday or tomorrow and is read as tomorrow because a plan is always about the future.
- "parents" is read as seniors, which can be wrong for young parents, and visitors can fix it in the chips.

## Voice input

The "Speak instead" button on Describe your day uses the browser's own speech recognition (Web Speech API, no library). The transcript goes into the box and through this same parser, and the visitor still checks the chips and taps Fill the form. The button is hidden where the browser has no speech recognition (Firefox, most desktop Safari). The browser cannot detect the language, so an EN / हिन्दी switch sets `en-IN` or `hi-IN`: the default is `hi-IN` when `navigator.language` starts with `hi`, else `en-IN`, and the choice (only the language code) is kept in `localStorage` key `jamsphere.voiceLang`. When nothing is heard or the result is empty, a "Didn't catch that? Try …" button retries once in the other language. Listening stops after 15 seconds with no result. `hi-IN` transcripts come back in Devanagari, often with English words spelt in Devanagari (संडे, लेक, किड्स); `tests/test_query_voice.py` checks all three kinds. Mixed Hindi and English speech quality depends on the browser and must be tried on a real phone. The nav search bar has no microphone: it matches English place names, so a Hindi transcript would find nothing.

## Words waiting for confirmation (status=to_confirm)

Earlier review: the project owner switched on `kal`, `कल`, `parso`, `परसों`, the parents words (`parents`, `mom and dad`, `mummy papa`, `माता-पिता` and others), `dada`, `nana`, `nashta`, `तालाब`, `बाग`, `भोर`, `रोमांच`, and removed `son`, `daughter`, `yaar`, `yaaron`, `hotel` and `होटल`. A new uncertain word goes in with `status=to_confirm` and is listed here.

Waiting now (from voice search: hi-IN transcripts spell English words in Devanagari). Until switched on they show under Words I skipped:

| word | would map to |
|---|---|
| `इवनिंग` | `time:evening` |
| `फोर` | `num:4` |
| `आवर्स` | `unit:hours` |
| `आवर` | `unit:hours` |
| `विद` | `filler` |

## Files

- `services/core-api/query/`: `normalize.py`, `lexicon.py` (CSV loader and checks), `windows.py`, `parser.py`, `routes.py`
- `services/core-api/data/query_synonyms.csv`
- Tests: `tests/test_query_parser.py` (example sentences in all three languages), `tests/test_query_voice.py` (speech-style transcripts), `tests/test_query_api.py`, `tests/test_query_synonyms.py`
- Frontend: `src/components/planner/DescribeDay.tsx`, `src/components/planner/VoiceInput.tsx`, `src/lib/speech.ts`, `src/lib/describe.ts`, `src/describe.test.tsx`, `e2e/describe.e2e.ts`

# Ask about Jamshedpur

A small chat on `/ask` that answers only from our own notes, `services/core-api/data/local_notes.csv` (columns `id, topic, note, source_url, date_checked, can_change`). The notes are written and checked by hand; the code never edits them.

## How an answer is made

1. **Question.** `POST /api/ask {"question": "..."}`. It must be 1 to 200 characters after trimming (400 `question_too_long` above that). Rate limit: 6 per minute per IP, the tightest in the API. The question is never logged or stored, the response is sent with `Cache-Control: no-store`, and nothing is kept after the answer.
2. **Words.** The question is normalised like the planner's (`query.normalize`: Devanagari, Hinglish, accents). Phrases are looked up in `data/chat_terms.csv` (vocabulary only: हवाई अड्डा → airport, kab → time, stop words), then in the planner's `query_synonyms.csv`, read only (its filler words are dropped and its interest words become the interest, for example मंदिर → temple).
3. **Retrieval.** TF-IDF in plain Python (`chat/retrieve.py`), weighted like the ai-service recommender (smooth idf, sublinear tf). Words are stemmed and stop words dropped (`chat/terms.py`); question words in English, Hindi and Hinglish map to the notes' English words through `data/chat_terms.csv` (vocabulary only). Each note is indexed with its topic's words and its own text. A note's score is the idf-weighted share of the question's words it contains; a word that no note has keeps the highest idf, so "hotel price" covers little of any note. A word that no note has lowers the score but never blocks an answer on its own, unless the note matches only the question's place names ("Can I swim in Dimna Lake?": no note). Only an explicit list of intents the notes never answer does: weather and live rain, hotel and stays, taxi, booking, metro, restaurant tips ("where can I get good momos"), depths, the live clock, "how many" counts and facts about the city as a whole (population, literacy, mayor, crime, altitude, area). Browsing and listing questions (places to visit or see, places in or near an area, things to do, tourist spots, attractions, sightseeing, where to go, what to see; for example ghumne ki jagah, dekhne layak jagah, जमशेदपुर में क्या देखें) are blocked too: only phrases map to `browse` in `data/chat_terms.csv`, never "visit" or "place" alone, and "things to do at" a named place still answers. The reply is "I don't have a note on that. Discover and Plan my day list places." with a `links` field (`/discover`, `/plan`) that never goes through the AI rewrite; the page renders only those two exact paths as links. `data/chat_eval_live.csv` holds such questions from live use, kept out of every tuning set. A price, fare, cost or "free" question gets a note only if that note has a fee word. Two safety rules read the question text itself: a bare number never makes a match on its own, and arithmetic ("2+2") and "who is the current X" questions get no note and no closest topics; a permission or activity question (swimming, photography or camera, parking, drones, camping, fishing, smoking or alcohol, pets) gets a note only if that note's own text mentions the activity (`chat/retrieve.py`; it applies to the meaning-based step too). Otherwise a note answers if either it covers at least 0.75 of the question with at least 2.5 idf of evidence, or it covers at least 0.5, matches at least 2 words and at least half of them, has 2 of them in one note sentence and leads the next note by 0.15 (`chat/config.py` `Rule`). Among notes within 0.15 of the best coverage, the one with the most question words in a single sentence comes first. A second note ("Also in our notes") is shown if it covers as much and scores at least 0.4 of the first one's cosine, so a question that fits both the zoo and Dalma shows both. Otherwise the answer is exactly "I don't have a note on that."
4. **Meaning, only when words find nothing** (`EMBEDDINGS_ENABLED`: on in production via `render.yaml`, off in `.env.example` for local runs; `chat/semantic.py`). If no strict intent blocks the question and word matching finds no note, core-api makes one call to Cloudflare Workers AI (`@cf/baai/bge-m3`, REST, standard library, 3 s total timeout) to embed the question, and compares it with `data/note_vectors.json`: one vector per note sentence, plus one for the whole note, each embedded as "label: sentence" (labels from `data/note_labels.csv`). A note's score is `0.7 × cosine of its best unit + 0.3 × word coverage`; the best note answers at `SEM_THRESHOLD` or above (provisional 0.55 until `scripts/eval_semantic.py --tune` sets it from the dev half). A note that matches only the place names of an unknown ask ("Can I swim in Dimna Lake?") needs 0.08 more. The same intent blocks apply (hotel, fare without a fee in the note, live weather, booking, metro, restaurant tips, city facts, browsing and listing questions); a blocked question never reaches Cloudflare. The short answer is the note's best-matching sentence, verbatim, with the sentence before it when it starts with a back-reference. On any problem (switch off, no Cloudflare variables, missing or stale vectors, daily cap reached, timeout, 429 or any HTTP error, bad response) Ask silently keeps the word-matching result; the response's `retrieval` says `{"mode": "words" | "hybrid", "fallback": ...}`. One in-memory daily count (`EMBED_DAILY_CAP`, default 500, reset at UTC midnight and on restart) covers every embedding call. The question, the token and response bodies are never logged or stored; an error is logged as a short code only.
5. **Closest topics.** When no note answers, the response may list up to 3 `near` notes that came close (hybrid score within 0.12 of the threshold; without embeddings, word coverage of at least 0.34), each with its short label (Railway station, Zoo, Dalma). The page shows them under "Closest topics we have notes on" as buttons (`aria-expanded`, keyboard friendly); a tap shows that note's own best-matching sentences, verbatim, with sources and date. It says they may not answer the question, and it is never shown for a blocked intent.
6. **Answer.** The short answer is the note's 1 or 2 sentences that best match the question, verbatim and in the note's order (`chat/excerpt.py`, the response's `excerpt`): the best-scoring sentence, plus the next one only if it matches a question word the first does not. A sentence that starts with a back-reference ("It", "This", "They", "The two"...) brings the sentence before it. Nothing is reworded or added. Under it stay "checked 19 Dec 2026" from `date_checked`, the source links and, when `can_change` is yes, "This can change, please confirm before you go." "Show full note" (a button with `aria-expanded`) reveals the whole note as written. Sources are deduplicated and each has a label no other source of the note has: the site plus a short page name ("tatazoo.in · Plan your visit"), or the site plus "source n" when the link has no readable name (`source_links`).
7. **Optional AI wording** (`LLM_ENABLED`, off by default; the same switch as "Why this stop"). core-api sends only `{id, note}` to ai-service `POST /chat/rewrite`, where `note` is the shown sentences (the excerpt), never the question, so nothing a visitor types can instruct the model or ask it for its prompt. ai-service uses the same provider code, the same 2.5 s provider timeout and the same daily cap counter as `/explain` (`usage.llm_calls`, one count for both). core-api waits at most 3 s, then checks the text with `explain.check_rewrite`: at most 400 characters, no markup or link, and no date, time, number, number word, fact word (fee, free, open, hours, km...) or capitalised name that is not in those sentences. On any failure (disabled, cap, timeout, error, rejected) the plain sentences are shown. The whole note as written stays one tap away under "Show full note".

Retrieval runs in core-api, not in ai-service, so Ask keeps answering when ai-service is asleep or down; only the optional wording needs it.

## Files

| file | what |
|---|---|
| `services/core-api/chat/` | `notes.py` loader and checks, `terms.py`, `retrieve.py`, `embed.py` (Workers AI client, daily cap), `vectors.py`, `semantic.py`, `rewrite.py`, `service.py`, `routes.py` |
| `services/core-api/data/note_labels.csv` | one short label per note, for the embeddings and the "Closest topics" buttons |
| `services/core-api/data/note_vectors.json` | sentence embeddings and a hash of the notes, made by `scripts/embed_notes.py` (no secrets); a test fails when it no longer matches the notes |
| `services/core-api/data/chat_eval_large.csv` | 468 answerable questions (26 per note, English, Hindi, Hinglish) and 159 "none", split into `dev` and `frozen` halves |
| `services/core-api/scripts/embed_notes.py`, `scripts/eval_semantic.py` | embed the notes (`--check` first); evaluate word matching vs hybrid, `--tune` on the dev half |
| `scripts/ask-semantic-setup.ps1` | all the local steps in one command (below) |
| `services/core-api/data/local_notes.csv` | the notes (hand-written) |
| `services/core-api/data/chat_terms.csv` | question vocabulary: Hindi and Hinglish words and stop words, no facts |
| `services/core-api/data/chat_eval_questions.csv` | 40 eval questions with the expected note id, or `none` |
| `services/core-api/evaluation/chat_eval.py`, `chat_hallucination.py` | evaluation and the liar harness (numbers in `docs/sprint-4-eval.md`) |
| `services/ai-service/chat/` | `/chat/rewrite`: one note in, its wording out |
| `frontend/src/pages/Ask.tsx`, `frontend/src/content/ask.ts` | the page and its example questions (each is tested to get an answer) |

## The notes file is checked at startup

`chat.load_notes` refuses the whole file (`NotesError`) on: wrong columns, a duplicate or malformed id, an empty note (or one over 1000 characters), a source that is not one or more `https://` links joined by `|`, a `date_checked` that is not `YYYY-MM-DD`, or a `can_change` other than `yes` or `no`. The file is read as `utf-8-sig`, so a spreadsheet's byte-order mark is fine. `create_app` loads it, and `tests/test_chat.py` loads the real file, so a bad edit fails CI before it can deploy.

## Adding a note

Add a row with a new id, keep `source_url` to https links, set `date_checked` to the day you checked it, then run `python -m pytest -q tests/test_chat.py` and `python -m evaluation.chat_eval`. If questions about it are not found, add the missing words to `chat_terms.csv` (words only, never facts) and a question or two to the eval file.

## Turning on meaning-based retrieval

Done for production on 19 Dec 2026 (`SEM_THRESHOLD` 0.53, tuned on the dev half). To turn it off, set `EMBEDDINGS_ENABLED` to `"false"` in `render.yaml`. The steps below are for a fresh setup or after the notes change.

From the repository root on Windows, with core-api's Python packages installed:

```
powershell -ExecutionPolicy Bypass -File scripts\ask-semantic-setup.ps1
```

It asks for the Cloudflare account ID and API token (typed hidden, kept only in that PowerShell process while the steps run, removed at the end, never written or printed), checks the model (it stops with a plain message if bge-m3 needs the Workers Paid plan), writes `note_vectors.json`, chooses `SEM_THRESHOLD` on the dev half, runs the frozen half and fills the marked blocks in `docs/sprint-4-eval.md` and `docs/backlog.md`. Then:

1. In `render.yaml`, under `jamsphere-core-api`, set `EMBEDDINGS_ENABLED` to `"true"`.
2. Commit `data/note_vectors.json`, `chat/config.py`, `render.yaml` and the two docs, and push. The Cloudflare variables are already set in the Render dashboard for core-api; never put them in the repo.

After any edit to `local_notes.csv` or `note_labels.csv`, run `python scripts/embed_notes.py` again (the vectors test fails until you do; until then the app falls back to word matching).

**Privacy.** With embeddings on, a question that word matching cannot answer is sent to Cloudflare Workers AI to be embedded; JamSphere does not store or log it. With embeddings off, the question never leaves the server. The browser keeps the last question and answer in that tab's history entry (`frontend/src/lib/historyEntry.ts`) so Back shows them again with no new request; nothing goes to the address or to browser storage.


## Reporting a wrong or missing answer

Under every answer, and under "I don't have a note on that" (with or without Closest topics), a link opens the
feedback Google Form in a new tab with the type "Wrong answer from Ask" selected and the question filled in (cut at
200 characters). The question exists only in that link's address: nothing is sent, stored or logged by JamSphere,
and nothing reaches the form until the visitor presses Submit. Place pages ("Report a problem with this place") and
the footer ("Send feedback") use the same form and fill in only the page path. The form id and entry ids live in
`frontend/src/config/reportForm.ts`. No security header changed: a link to another site is not covered by the CSP.
How reports are read, checked and deleted each week: `docs/reports.md`.

## Limits

Honest final numbers for Sprint 4, on the frozen half of the eval set (`docs/sprint-4-eval.md`):

| Mode | Recall (answerable questions that got the right note) | Wrong-note rate | False-answer rate | Measured |
|---|---|---|---|---|
| Hybrid (words, then embeddings) | 74.8% | 1.3% | 2.5% | before PR 50 |
| Words only | 68.4% | not re-measured | 1.3% | after PR 50 |

- About 1 in 4 answerable questions still gets "I don't have a note on that." Hinglish verb forms the terms list does not know are a common cause, for example "ranchi ke liye bus kahan se milegi".
- Word matching can still answer a question that names a note's place but asks about something no note covers, for example "What fish is sold at Chandil?" gets the Chandil Dam note.
- The hybrid numbers were measured before PR 50 changed the Hindi and Hinglish time and distance words, so they are not current.
- The frozen half was partly looked at while tuning, so it is not a clean test any more. Real visitor testing in Sprint 5 is the untouched test.

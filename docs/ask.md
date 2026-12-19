# Ask about Jamshedpur

A small chat on `/ask` that answers only from our own notes, `services/core-api/data/local_notes.csv` (columns `id, topic, note, source_url, date_checked, can_change`). The notes are written and checked by hand; the code never edits them.

## How an answer is made

1. **Question.** `POST /api/ask {"question": "..."}`. It must be 1 to 200 characters after trimming (400 `question_too_long` above that). Rate limit: 6 per minute per IP, the tightest in the API. The question is never logged or stored, the response is sent with `Cache-Control: no-store`, and nothing is kept after the answer.
2. **Words.** The question is normalised like the planner's (`query.normalize`: Devanagari, Hinglish, accents). Phrases are looked up in `data/chat_terms.csv` (vocabulary only: हवाई अड्डा → airport, kab → time, stop words), then in the planner's `query_synonyms.csv`, read only (its filler words are dropped and its interest words become the interest, for example मंदिर → temple).
3. **Retrieval.** TF-IDF in plain Python (`chat/retrieve.py`), weighted like the ai-service recommender (smooth idf, sublinear tf). Words are stemmed and stop words dropped (`chat/terms.py`); question words in English, Hindi and Hinglish map to the notes' English words through `data/chat_terms.csv` (vocabulary only). Each note is indexed with its topic's words and its own text. A note's score is the idf-weighted share of the question's words it contains; a word that no note has keeps the highest idf, so "hotel price" covers little of any note. A word that no note has lowers the score but never blocks an answer on its own, unless the note matches only the question's place names ("Can I swim in Dimna Lake?": no note). Only an explicit list of intents the notes never answer does: weather and live rain, hotel and stays, taxi, booking, metro, restaurant tips ("where can I get good momos"), depths, the live clock, "how many" counts and facts about the city as a whole (population, literacy, mayor, crime, altitude, area). A price, fare, cost or "free" question gets a note only if that note has a fee word. Otherwise a note answers if either it covers at least 0.75 of the question with at least 2.5 idf of evidence, or it covers at least 0.5, matches at least 2 words and at least half of them, has 2 of them in one note sentence and leads the next note by 0.15 (`chat/config.py` `Rule`). Among notes within 0.15 of the best coverage, the one with the most question words in a single sentence comes first. A second note ("Also in our notes") is shown if it covers as much and scores at least 0.4 of the first one's cosine, so a question that fits both the zoo and Dalma shows both. Otherwise the answer is exactly "I don't have a note on that."
4. **Answer.** The short answer is the note's 1 or 2 sentences that best match the question, verbatim and in the note's order (`chat/excerpt.py`, the response's `excerpt`): the best-scoring sentence, plus the next one only if it matches a question word the first does not. A sentence that starts with a back-reference ("It", "This", "They", "The two"...) brings the sentence before it. Nothing is reworded or added. Under it stay "checked 19 Dec 2026" from `date_checked`, the source links and, when `can_change` is yes, "This can change, please confirm before you go." "Show full note" (a button with `aria-expanded`) reveals the whole note as written. Sources are deduplicated and each has a label no other source of the note has: the site plus a short page name ("tatazoo.in · Plan your visit"), or the site plus "source n" when the link has no readable name (`source_links`).
5. **Optional AI wording** (`LLM_ENABLED`, off by default; the same switch as "Why this stop"). core-api sends only `{id, note}` to ai-service `POST /chat/rewrite`, where `note` is the shown sentences (the excerpt), never the question, so nothing a visitor types can instruct the model or ask it for its prompt. ai-service uses the same provider code, the same 2.5 s provider timeout and the same daily cap counter as `/explain` (`usage.llm_calls`, one count for both). core-api waits at most 3 s, then checks the text with `explain.check_rewrite`: at most 400 characters, no markup or link, and no date, time, number, number word, fact word (fee, free, open, hours, km...) or capitalised name that is not in those sentences. On any failure (disabled, cap, timeout, error, rejected) the plain sentences are shown. The whole note as written stays one tap away under "Show full note".

Retrieval runs in core-api, not in ai-service, so Ask keeps answering when ai-service is asleep or down; only the optional wording needs it.

## Files

| file | what |
|---|---|
| `services/core-api/chat/` | `notes.py` loader and checks, `terms.py`, `retrieve.py`, `rewrite.py`, `service.py`, `routes.py` |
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

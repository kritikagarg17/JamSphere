# Ask about Jamshedpur

A small chat on `/ask` that answers only from our own notes, `services/core-api/data/local_notes.csv` (columns `id, topic, note, source_url, date_checked, can_change`). The notes are written and checked by hand; the code never edits them.

## How an answer is made

1. **Question.** `POST /api/ask {"question": "..."}`. It must be 1 to 200 characters after trimming (400 `question_too_long` above that). Rate limit: 6 per minute per IP, the tightest in the API. The question is never logged or stored, the response is sent with `Cache-Control: no-store`, and nothing is kept after the answer.
2. **Words.** The question is normalised like the planner's (`query.normalize`: Devanagari, Hinglish, accents). Phrases are looked up in `data/chat_terms.csv` (vocabulary only: हवाई अड्डा → airport, kab → time, stop words), then in the planner's `query_synonyms.csv`, read only (its filler words are dropped and its interest words become the interest, for example मंदिर → temple).
3. **Retrieval.** TF-IDF in plain Python (`chat/retrieve.py`), weighted like the ai-service recommender (smooth idf, sublinear tf). Words are stemmed and stop words dropped (`chat/terms.py`); question words in English, Hindi and Hinglish map to the notes' English words through `data/chat_terms.csv` (vocabulary only). Each note is indexed with its topic's words and its own text. A note's score is the idf-weighted share of the question's words it contains; a word that no note has keeps the highest idf, so "hotel price" covers little of any note. A note answers if no strict intent blocks it (weather, hotel, taxi, booking, the live clock, "how many" counts and facts about the city as a whole such as population never; a price, fare or "free" question only from a note with a fee word) and either it covers at least 0.75 of the question with at least 2.5 idf of evidence, or it covers at least 0.5, matches at least 2 words and at least half of them, has 2 of them in one note sentence, leads the next note by 0.15 and the question has no word unknown to every note (`chat/config.py` `Rule`). A second note is shown if it covers as much and scores at least 0.7 of the first one's cosine. Otherwise the answer is exactly "I don't have a note on that."
4. **Answer.** By default the top note's text is shown exactly as written, with its source links, "checked 19 Dec 2026" from `date_checked`, and, when `can_change` is yes, "This can change, please confirm before you go."
5. **Optional AI wording** (`LLM_ENABLED`, off by default; the same switch as "Why this stop"). core-api sends only `{id, note}` to ai-service `POST /chat/rewrite`, never the question, so nothing a visitor types can instruct the model or ask it for its prompt. ai-service uses the same provider code, the same 2.5 s provider timeout and the same daily cap counter as `/explain` (`usage.llm_calls`, one count for both). core-api waits at most 3 s, then checks the text with `explain.check_rewrite`: at most 400 characters, no markup or link, and no date, time, number, number word, fact word (fee, free, open, hours, km...) or capitalised name that is not in the note. On any failure (disabled, cap, timeout, error, rejected) the plain note is shown. The note as written stays one tap away under "Our note as written".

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

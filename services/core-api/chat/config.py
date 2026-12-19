"""Ask chat settings. The LLM switch is the same LLM_ENABLED as "Why this stop" (explain.config.llm_enabled)."""
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
NOTES_PATH = DATA / "local_notes.csv"
TERMS_PATH = DATA / "chat_terms.csv"

MAX_QUESTION = 200          # characters, after trimming; longer questions are refused (400)
MAX_NOTE = 1000             # longest note the loader accepts
# The "no note" rule (chat.retrieve.Retriever.top). Set while looking at both eval files: see docs/sprint-4-eval.md.
THRESHOLD = 0.75            # strong match: share of the question's words (idf-weighted) the note covers
MIN_EVIDENCE = 2.5          # strong match: idf the note covers, so one common word is never enough
FLOOR = 0.5                 # partial match: lowest coverage
MIN_TERMS = 2               # partial match: question words (or phrases) the note must contain
MARGIN = 0.15               # partial match: coverage lead over the next note
SECOND_RATIO = 0.4          # a second note ("Also in our notes"): same coverage and this share of the cosine
MAX_NOTES = 2
REWRITE_MAX = 400           # longest AI rewrite shown; longer is rejected and the plain note is shown
REWRITE_TIMEOUT_S = 3.0     # hard total limit on the ai-service /chat/rewrite call
REWRITE_PATH = "/chat/rewrite"

NO_NOTE = "I don't have a note on that."
CAUTION = "This can change, please confirm before you go."
# The only fallback codes the API exposes for the AI wording. Provider error text never reaches a response.
FALLBACK_CODES = ("disabled", "cap", "timeout", "error", "rejected")


class Rule:
    threshold, min_evidence, floor, min_terms, margin = THRESHOLD, MIN_EVIDENCE, FLOOR, MIN_TERMS, MARGIN
    second_ratio, max_notes = SECOND_RATIO, MAX_NOTES

    def __init__(self, **over):
        for k, v in over.items():
            if not hasattr(self, k):
                raise TypeError(k)
            setattr(self, k, v)

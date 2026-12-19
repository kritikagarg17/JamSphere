"""Ask chat settings. The LLM switch is the same LLM_ENABLED as "Why this stop" (explain.config.llm_enabled)."""
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
NOTES_PATH = DATA / "local_notes.csv"
TERMS_PATH = DATA / "chat_terms.csv"
LABELS_PATH = DATA / "note_labels.csv"
VECTORS_PATH = DATA / "note_vectors.json"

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
# Hybrid retrieval (chat.semantic), used only when EMBEDDINGS_ENABLED is true and word matching finds no answer.
# score = SEM_WEIGHT * cosine(question, best note sentence) + (1 - SEM_WEIGHT) * word coverage.
# SEM_THRESHOLD is written by `python -m evaluation.eval_semantic --tune --write`, from the dev half of
# data/chat_eval_large.csv only (docs/sprint-4-eval.md). Until then it is a provisional, untuned guess.
SEM_WEIGHT = 0.7
SEM_THRESHOLD = 0.53  # tune:threshold
SEM_TUNED = True  # tune:tuned
SEM_STRICT = 0.08           # extra score needed when the note matches only the place names of an unknown ask
SEM_SECOND_GAP = 0.03       # a second note within this of the best is shown as "Also in our notes"
NEAR_GAP = 0.12             # "Closest topics": notes within this below the threshold
NEAR_MAX = 3
NEAR_LEX = 0.34             # "Closest topics" without embeddings: lowest word coverage
EMBED_TIMEOUT_S = 3.0       # hard total limit on the one embedding call per question
REWRITE_MAX = 400           # longest AI rewrite shown; longer is rejected and the plain note is shown
REWRITE_TIMEOUT_S = 3.0     # hard total limit on the ai-service /chat/rewrite call
REWRITE_PATH = "/chat/rewrite"

NO_NOTE = "I don't have a note on that."
# Browsing and listing questions ("places in Bistupur", "things to do"): the notes hold no list of places, so the
# reply points to the two pages that do. The frontend renders only these two paths as links (pages/Ask.tsx).
NO_NOTE_BROWSE = "I don't have a note on that. Discover and Plan my day list places."
BROWSE_LINKS = ({"label": "Discover", "to": "/discover"}, {"label": "Plan my day", "to": "/plan"})
CAUTION = "This can change, please confirm before you go."
# The only fallback codes the API exposes for the AI wording. Provider error text never reaches a response.
FALLBACK_CODES = ("disabled", "cap", "timeout", "error", "rejected")
# Why hybrid retrieval was not used for a question ("not_needed": word matching already answered or an intent
# block applies). Never provider text.
SEMANTIC_FALLBACKS = ("disabled", "no_vectors", "cap", "timeout", "error", "not_needed")


class Rule:
    threshold, min_evidence, floor, min_terms, margin = THRESHOLD, MIN_EVIDENCE, FLOOR, MIN_TERMS, MARGIN
    second_ratio, max_notes = SECOND_RATIO, MAX_NOTES
    sem_threshold, sem_strict, sem_second_gap, near_gap = SEM_THRESHOLD, SEM_STRICT, SEM_SECOND_GAP, NEAR_GAP

    def __init__(self, **over):
        for k, v in over.items():
            if not hasattr(self, k):
                raise TypeError(k)
            setattr(self, k, v)

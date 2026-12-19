"""Ask chat settings. The LLM switch is the same LLM_ENABLED as "Why this stop" (explain.config.llm_enabled)."""
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
NOTES_PATH = DATA / "local_notes.csv"
TERMS_PATH = DATA / "chat_terms.csv"

MAX_QUESTION = 200          # characters, after trimming; longer questions are refused (400)
MAX_NOTE = 1000             # longest note the loader accepts
THRESHOLD = 0.75            # lowest coverage that counts as an answer (tuned on data/chat_eval_questions.csv)
MIN_EVIDENCE = 2.5          # lowest idf a note must cover, so one common word is never enough
SECOND_RATIO = 0.7          # a second note needs the same coverage and this share of the first one's cosine
MAX_NOTES = 2
REWRITE_MAX = 400           # longest AI rewrite shown; longer is rejected and the plain note is shown
REWRITE_TIMEOUT_S = 3.0     # hard total limit on the ai-service /chat/rewrite call
REWRITE_PATH = "/chat/rewrite"

NO_NOTE = "I don't have a note on that."
CAUTION = "This can change, please confirm before you go."
# The only fallback codes the API exposes for the AI wording. Provider error text never reaches a response.
FALLBACK_CODES = ("disabled", "cap", "timeout", "error", "rejected")

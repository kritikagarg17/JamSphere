"""Why-this-stop settings. LLM_ENABLED is read per plan, so it can be switched without a code change."""
import os

MAX_CHARS = 160            # longest AI reason shown; longer AI text is rejected
TEMPLATE_MAX = 110         # template reasons: two short sentences, never longer (a long name drops "from ...")
EXPLAIN_TIMEOUT_S = 3.0    # hard total limit on the ai-service /explain call; then the template is shown
EXPLAIN_PATH = "/explain"
MAX_INTERESTS_NAMED = 2
# The only fallback codes the API exposes. Provider error text never reaches a response.
FALLBACK_CODES = ("disabled", "cap", "timeout", "error", "rejected")
MODE_WORDS = {"walk": "on foot", "shared_auto": "by shared auto", "reserved_auto": "by reserved auto", "cab": "by cab"}


def llm_enabled(raw=None):
    raw = os.getenv("LLM_ENABLED", "") if raw is None else raw
    return str(raw).strip().lower() in {"1", "true", "yes", "on"}

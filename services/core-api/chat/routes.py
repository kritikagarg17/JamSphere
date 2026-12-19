"""POST /api/ask {"question": "..."}: an answer from data/local_notes.csv only.

The question is never logged or stored: the request log has only method, path, status and time, and nothing
is kept after the answer. It has its own, strictest rate limit (ratelimit.DEFAULT_RULES).
"""
from flask import Blueprint, current_app, jsonify, request

from .notes import load_notes
from .retrieve import Retriever
from .rewrite import make_rewriter
from .service import QuestionError, answer
from .terms import QuestionTerms

chat_bp = Blueprint("chat", __name__)
_KEY = "jamsphere.chat"


def init_chat(app, notes=None, rewriter=None):
    """Loads and checks the notes at startup (NotesError on a bad file) and builds the retriever."""
    notes = load_notes() if notes is None else notes
    app.extensions[_KEY] = {
        "retriever": Retriever(notes),
        "terms": QuestionTerms(),
        "rewriter": rewriter,
    }


def _state():
    state = current_app.extensions[_KEY]
    if state["rewriter"] is None:  # LLM_ENABLED is read per request, like "Why this stop"
        return state, make_rewriter(current_app.config["AI_SERVICE_URL"])
    return state, state["rewriter"]


@chat_bp.post("/api/ask")
def ask():
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or set(body) != {"question"}:
        return jsonify(error={"code": "invalid_body", "message": 'Send a JSON object with one field, "question"'}), 400
    state, rewriter = _state()
    try:
        out = answer(body["question"], state["terms"], state["retriever"], rewriter)
    except QuestionError as e:
        return jsonify(error={"code": e.code, "message": str(e)}), 400
    resp = jsonify(out)
    resp.headers["Cache-Control"] = "no-store"
    return resp

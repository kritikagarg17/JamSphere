"""POST /api/ask {"question": "..."}: an answer from data/local_notes.csv only.

The question is never logged or stored: the request log has only method, path, status and time, and nothing
is kept after the answer. When EMBEDDINGS_ENABLED is true the question is sent to Cloudflare Workers AI to be
embedded (chat.semantic), and to nothing else. It has its own, strictest rate limit (ratelimit.DEFAULT_RULES).
"""
from flask import Blueprint, current_app, jsonify, request

from .embed import make_embedder
from .notes import load_notes
from .retrieve import Retriever
from .rewrite import make_rewriter
from .semantic import SemanticSearch
from .service import QuestionError, answer
from .terms import QuestionTerms
from .vectors import load_labels, load_vectors

chat_bp = Blueprint("chat", __name__)
_KEY = "jamsphere.chat"


def init_chat(app, notes=None, rewriter=None, embedder=None, vectors=None):
    """Loads and checks the notes and their labels at startup (NotesError / LabelsError on a bad file), builds
    the retriever and loads data/note_vectors.json (None when missing or made from other notes)."""
    notes = load_notes() if notes is None else notes
    labels = load_labels(notes)
    app.extensions[_KEY] = {
        "retriever": Retriever(notes),
        "terms": QuestionTerms(),
        "rewriter": rewriter,
        "labels": labels,
        "vectors": load_vectors(notes, labels) if vectors is None else vectors,
        "embedder": embedder,
    }


def _state():
    state = current_app.extensions[_KEY]
    if state["rewriter"] is None:  # LLM_ENABLED is read per request, like "Why this stop"
        return state, make_rewriter(current_app.config["AI_SERVICE_URL"])
    return state, state["rewriter"]


def _semantic(state):
    """EMBEDDINGS_ENABLED and the Cloudflare variables are read per request, like LLM_ENABLED."""
    embedder = state["embedder"] if state["embedder"] is not None else make_embedder()
    return SemanticSearch(state["vectors"], embedder)


@chat_bp.post("/api/ask")
def ask():
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or set(body) != {"question"}:
        return jsonify(error={"code": "invalid_body", "message": 'Send a JSON object with one field, "question"'}), 400
    state, rewriter = _state()
    try:
        out = answer(body["question"], state["terms"], state["retriever"], rewriter,
                     semantic=_semantic(state), labels=state["labels"])
    except QuestionError as e:
        return jsonify(error={"code": e.code, "message": str(e)}), 400
    resp = jsonify(out)
    resp.headers["Cache-Control"] = "no-store"
    return resp

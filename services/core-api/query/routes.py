"""POST /api/parse-query {"text": "..."}.

The sentence is never logged or stored: the request log line has only method, path, status and time, and this
route keeps nothing after it answers. It has its own, stricter rate limit (ratelimit.DEFAULT_RULES).
"""
from flask import Blueprint, current_app, jsonify, request

from interests.routes import _cached as cached_interests

from .lexicon import load_lexicon
from .parser import parse

query_bp = Blueprint("query", __name__)
_LEXICON_KEY = "jamsphere.query_lexicon"


def _lexicon():
    ext = current_app.extensions
    if _LEXICON_KEY not in ext:
        ext[_LEXICON_KEY] = current_app.config.get("QUERY_LEXICON") or load_lexicon()
    return ext[_LEXICON_KEY]


def error(code, message):
    return jsonify(error={"code": code, "message": message}), 400


@query_bp.post("/api/parse-query")
def parse_query():
    body = request.get_json(silent=True)
    if not isinstance(body, dict) or set(body) != {"text"}:
        return error("invalid_body", 'Send a JSON object with one field, "text"')
    text = body["text"]
    if not isinstance(text, str):
        return error("invalid_parameter", '"text" must be a string')
    allowed = {i["id"] for i in cached_interests()["interests"]}
    clock = current_app.config.get("QUERY_CLOCK")
    return jsonify(parse(text, _lexicon(), allowed_interests=allowed, now=clock() if clock else None))

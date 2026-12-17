"""Ask ai-service to rank places; fall back to the keyword baseline on any failure."""
import logging
import math

import requests

from ranking import filter_places, parse_query
from ranking import rank as baseline_rank

from . import config, warmup

log = logging.getLogger(__name__)


class BadResponse(ValueError):
    pass


def _candidate(place):
    c = {k: place.get(k) for k in config.CANDIDATE_FIELDS}
    c["category"], c["tags"] = c["category"] or [], c["tags"] or []
    c["description"] = c["description"] or ""
    for flag in ("iconic", "local_favorite", "hidden_gem"):
        c[flag] = bool(c[flag])
    return c


def _check(body, sent_ids):
    """Validate ai-service output. Every id must be one we sent (never invent places)."""
    if not isinstance(body, dict) or not isinstance(body.get("results"), list):
        raise BadResponse("missing results list")
    seen = set()
    for r in body["results"]:
        if not isinstance(r, dict):
            raise BadResponse("result is not an object")
        rid, score, terms = r.get("id"), r.get("score"), r.get("matched_terms")
        if rid not in sent_ids:
            raise BadResponse(f"unknown place id {rid!r}")
        if rid in seen:
            raise BadResponse(f"duplicate place id {rid!r}")
        if isinstance(score, bool) or not isinstance(score, (int, float)) or not math.isfinite(score):
            raise BadResponse(f"bad score for {rid!r}")
        if not isinstance(terms, list) or not all(isinstance(t, str) for t in terms):
            raise BadResponse(f"bad matched_terms for {rid!r}")
        seen.add(rid)
    return body["results"]


def _baseline(places, query, reason, detail=""):
    """reason is a fixed code that goes in the response; detail goes to the server log only."""
    log.warning("recommender unavailable (%s%s); using baseline", reason, f": {detail}" if detail else "")
    results = [{"id": r["id"], "score": r["score"], "matched_terms": r["matched"], "access": r["access"]}
               for r in baseline_rank(places, query)]
    return {"source": "baseline", "fallback_reason": reason, "results": results}


def recommend(places, query, base_url, timeout=None):
    """Rank places for a query. Returns {"source": "recommender"|"baseline", "results": [...]}.

    Each result: {id, score, matched_terms, access}. Hard rules are applied here before the call,
    so both sources obey them. Raises ValueError only for a bad query (unknown group or month).
    """
    q = parse_query(query)
    allowed = filter_places(places, q)
    by_id = {p["id"]: p for p in allowed}
    payload = {**q, "candidates": [_candidate(p) for p in allowed]}
    token = config.service_token()
    headers = {config.TOKEN_HEADER: token} if token else {}
    try:
        resp = requests.post(base_url.rstrip("/") + config.RECOMMEND_PATH, json=payload, headers=headers,
                             timeout=config.RECOMMENDER_TIMEOUT_S if timeout is None else timeout)
    except requests.Timeout:
        warmup.wake(base_url)  # probably asleep: wake it for the next plan, never wait for it
        return _baseline(places, q, "timeout")
    except requests.RequestException as e:
        warmup.wake(base_url)
        return _baseline(places, q, "connection_error", type(e).__name__)
    if resp.status_code != 200:
        return _baseline(places, q, f"http_{resp.status_code}")
    try:
        results = _check(resp.json(), set(by_id))
    except (ValueError, BadResponse) as e:  # JSON decode errors are ValueErrors
        return _baseline(places, q, "bad_response", str(e)[:200])
    return {"source": "recommender", "fallback_reason": None, "results": [
        {"id": r["id"], "score": float(r["score"]), "matched_terms": r["matched_terms"],
         "access": by_id[r["id"]].get("access")} for r in results]}

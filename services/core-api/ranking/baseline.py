"""Keyword baseline ranker. Pure and deterministic: no I/O, no randomness, input is not mutated.

It is the fallback when ai-service is down and the baseline the recommender is compared against.
See docs/ranking.md.
"""
import re

WEIGHTS = {"tags": 3, "category": 2, "name": 2, "description": 1}
GROUPS = {"kids", "seniors", "couple", "friends", "solo"}
MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
DROPPED_ACCESS = {"event_based"}  # exterior_only is kept and labelled via "access"

_WORD = re.compile(r"[a-z0-9]+")


def _norm(word):
    return word[:-1] if len(word) > 3 and word.endswith("s") and not word.endswith("ss") else word


def _words(text):
    return {_norm(w) for w in _WORD.findall((text or "").lower())}


def _field_words(place):
    return {
        "tags": set().union(*(_words(t) for t in place.get("tags") or [])),
        "category": set().union(*(_words(c) for c in place.get("category") or [])),
        "name": _words(place.get("name")),
        "description": _words(place.get("description")),
    }


def _month(value):
    if value is None:
        return None
    key = str(value).strip().lower()[:3]
    if key not in MONTHS:
        raise ValueError(f"unknown month '{value}'")
    return key


FILTER_REASONS = ("excluded", "event_based", "kids", "seniors", "season")


def _filter_reason(place, groups, month, exclude):
    """First hard rule that removes the place (in FILTER_REASONS order), or None if it stays."""
    if place.get("id") in exclude:
        return "excluded"
    if place.get("access") in DROPPED_ACCESS:
        return "event_based"
    if "kids" in groups and place.get("kid_friendly") is not True:
        return "kids"
    if "seniors" in groups and place.get("senior_friendly") is not True:
        return "seniors"
    if month and month in [str(m).lower()[:3] for m in place.get("avoid_season") or []]:
        return "season"
    return None


def _allowed(place, groups, month, exclude):
    return _filter_reason(place, groups, month, exclude) is None


def parse_query(query):
    """Normalise a query dict. Raises ValueError on an unknown group or month."""
    query = query or {}
    groups = query.get("group") or []
    groups = {groups} if isinstance(groups, str) else set(groups)
    unknown = groups - GROUPS
    if unknown:
        raise ValueError(f"unknown group {sorted(unknown)}; use {sorted(GROUPS)}")
    return {
        "interests": [str(i) for i in query.get("interests") or []],
        "group": sorted(groups),
        "month": _month(query.get("month")),
        "exclude_ids": sorted(set(query.get("exclude_ids") or [])),
    }


def filter_places(places, query):
    """Hard rules only: the places any ranker may return for this query."""
    q = parse_query(query)
    groups, exclude = set(q["group"]), set(q["exclude_ids"])
    return [p for p in places if _allowed(p, groups, q["month"], exclude)]


def filtered_counts(places, query):
    """How many places each hard rule removes, e.g. {"event_based": 3, "kids": 12}. Zero counts omitted."""
    q = parse_query(query)
    groups, exclude = set(q["group"]), set(q["exclude_ids"])
    counts = {}
    for p in places:
        reason = _filter_reason(p, groups, q["month"], exclude)
        if reason:
            counts[reason] = counts.get(reason, 0) + 1
    return {r: counts[r] for r in FILTER_REASONS if r in counts}


def rank(places, query):
    """Rank places for a query.

    query: {"interests": [str], "group": [str] or str, "month": "dec" | "December" | None,
            "exclude_ids": [str]}
    Returns [{"id", "score", "matched", "access"}], best first, ties by id.
    With interests, places scoring 0 are dropped. Without interests, every allowed place is
    returned with score 0, ordered iconic, then local favourite, then id.
    """
    q = parse_query(query)
    interests = sorted({w for i in q["interests"] for w in _words(i)})

    results = []
    for place in filter_places(places, q):
        fields = _field_words(place)
        score, matched = 0, []
        for word in interests:
            gained = sum(w for f, w in WEIGHTS.items() if word in fields[f])
            if gained:
                score += gained
                matched.append(word)
        if interests and score == 0:
            continue
        results.append({"id": place["id"], "score": score, "matched": matched,
                        "access": place.get("access"),
                        "_default": (not place.get("iconic"), not place.get("local_favorite"))})

    if interests:
        results.sort(key=lambda r: (-r["score"], r["id"]))
    else:
        results.sort(key=lambda r: (r["_default"], r["id"]))
    for r in results:
        del r["_default"]
    return results

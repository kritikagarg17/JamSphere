"""The itinerary pipeline: hard filters -> recommender (baseline fallback) -> optimizer -> why this stop."""
from explain import PlanContext, make_explainer
from planner import plan, plan_sequence
from ranking import filtered_counts
from recommend import recommend
from travel import zone_for_place

from . import config

VERIFICATION_LEVELS = ("unverified", "spot-checked", "visited")


def _verification_mix(stops):
    mix = {level: 0 for level in VERIFICATION_LEVELS}
    for s in stops:
        level = s.get("verification") if s.get("verification") in mix else "unverified"
        mix[level] += 1
    return mix


def _shared(req, places, matrix, area_zone_map):
    """A shared plan: its own places in its own order, re-timed here. Ids not in the data are left out."""
    by_id = {p["id"]: p for p in places}
    known = [by_id[i] for i in req["place_ids"] if i in by_id]
    unknown = len(req["place_ids"]) - len(known)
    candidates = [{**p, "zone": zone_for_place(p, area_zone_map)} for p in known]
    result = plan_sequence(candidates, {"date": req["date"], "start": req["start_time"], "end": req["end_time"],
                                        "start_zone": req["start_zone"], "group": req["group"]}, matrix)
    notes = [config.SHARED_NOTE]
    if unknown:
        notes.append(config.UNKNOWN_IDS_NOTE.format(count=unknown, s="" if unknown == 1 else "s", were="was" if unknown == 1 else "were"))
    return result, notes, {"results": [], "source": "shared", "fallback_reason": None}, None


# Ranking found ai-service unreachable: the explainer does not wait for it a second time.
_AI_DOWN = {"timeout": "timeout", "connection_error": "error"}


def build_itinerary(req, places, matrix, area_zone_map, ai_url, ai_timeout, explainer=None):
    """req: output of validate_request. Returns the response body for POST /api/itinerary.
    explainer: an explain.Explainer; default make_explainer(ai_url) (template unless LLM_ENABLED)."""
    by_id = {p["id"]: p for p in places}
    explainer = explainer or make_explainer(ai_url)
    if req.get("place_ids") is not None:
        result, extra_notes, ranked, counts = _shared(req, places, matrix, area_zone_map)
        return _response(req, result, extra_notes, ranked, counts, by_id, explainer)

    query = {"interests": req["interests"], "group": req["group"], "month": req["month"],
             "exclude_ids": req["exclude_ids"]}
    counts = filtered_counts(places, query)
    ranked = recommend(places, query, ai_url, timeout=ai_timeout)

    candidates = []
    for r in ranked["results"][:config.CANDIDATES]:
        p = by_id[r["id"]]
        candidates.append({**p, "zone": zone_for_place(p, area_zone_map), "score": r["score"]})

    result = plan(candidates, {"date": req["date"], "start": req["start_time"], "end": req["end_time"],
                               "start_zone": req["start_zone"], "group": req["group"],
                               "max_stops": req["max_stops"]}, matrix)
    return _response(req, result, [], ranked, counts, by_id, explainer)


def _explain(req, result, ranked, by_id, explainer):
    """Adds stop["why"] ({text, source} or None for the free lunch slot). Returns the fallback code."""
    ctx = PlanContext(stops=result["stops"], legs=result["legs"], places=by_id, group=req["group"],
                      matched={r["id"]: r.get("matched_terms") or [] for r in ranked["results"]},
                      shared=ranked["source"] == "shared", start_zone=req["start_zone"],
                      ai_down=_AI_DOWN.get(ranked.get("fallback_reason")))
    out = explainer.explain(ctx)
    for s in result["stops"]:
        s["why"] = out.reasons.get(s["id"]) if s["id"] is not None else None
    return out.fallback


def _response(req, result, extra_notes, ranked, counts, by_id, explainer):
    for s in result["stops"]:
        if s["id"] is None:  # the free lunch slot: no place, so no place details and no map pin
            s.update(area=None, verification=None, last_verified=None, verified_source=None,
                     entry_fee_inr=None, lat=None, lng=None)
            continue
        p = by_id[s["id"]]
        s.update(area=p.get("area"), verification=p.get("verification") or "unverified",
                 last_verified=p.get("last_verified"), verified_source=p.get("verified_source"),
                 entry_fee_inr=p.get("entry_fee_inr"), lat=p.get("lat"), lng=p.get("lng"))
    why_fallback = _explain(req, result, ranked, by_id, explainer)
    dropped = result.pop("dropped")
    notes = result.pop("notes") + extra_notes
    mix = _verification_mix([s for s in result["stops"] if s["id"] is not None])
    if mix["unverified"]:
        notes.append(config.UNVERIFIED_NOTE)
    if result["suggested_departure"] != result["start"]:
        notes.append(config.DEPARTURE_NOTE.format(departure=result["suggested_departure"], start=result["start"]))

    return {
        "itinerary": result,
        "dropped": dropped,
        "filtered_counts": counts if counts is not None else {},
        "source": ranked["source"],
        "fallback_reason": ranked["fallback_reason"],
        "note": config.APPROX_NOTE,
        "notes": notes,
        "verification_mix": mix,
        "why_fallback": why_fallback,
        "request": req,
    }

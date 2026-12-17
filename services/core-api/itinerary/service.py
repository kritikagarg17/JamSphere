"""The itinerary pipeline: hard filters -> recommender (baseline fallback) -> optimizer."""
from planner import plan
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


def build_itinerary(req, places, matrix, area_zone_map, ai_url, ai_timeout):
    """req: output of validate_request. Returns the response body for POST /api/itinerary."""
    query = {"interests": req["interests"], "group": req["group"], "month": req["month"],
             "exclude_ids": req["exclude_ids"]}
    counts = filtered_counts(places, query)
    ranked = recommend(places, query, ai_url, timeout=ai_timeout)

    by_id = {p["id"]: p for p in places}
    candidates = []
    for r in ranked["results"][:config.CANDIDATES]:
        p = by_id[r["id"]]
        candidates.append({**p, "zone": zone_for_place(p, area_zone_map), "score": r["score"]})

    result = plan(candidates, {"date": req["date"], "start": req["start_time"], "end": req["end_time"],
                               "start_zone": req["start_zone"], "group": req["group"],
                               "max_stops": req["max_stops"]}, matrix)

    for s in result["stops"]:
        p = by_id[s["id"]]
        s.update(area=p.get("area"), verification=p.get("verification") or "unverified",
                 last_verified=p.get("last_verified"), verified_source=p.get("verified_source"),
                 entry_fee_inr=p.get("entry_fee_inr"), lat=p.get("lat"), lng=p.get("lng"))
    dropped = result.pop("dropped")
    notes = result.pop("notes")
    mix = _verification_mix(result["stops"])
    if mix["unverified"]:
        notes.append(config.UNVERIFIED_NOTE)
    if result["suggested_departure"] != result["start"]:
        notes.append(config.DEPARTURE_NOTE.format(departure=result["suggested_departure"], start=result["start"]))

    return {
        "itinerary": result,
        "dropped": dropped,
        "filtered_counts": counts,
        "source": ranked["source"],
        "fallback_reason": ranked["fallback_reason"],
        "note": config.APPROX_NOTE,
        "notes": notes,
        "verification_mix": mix,
        "request": req,
    }

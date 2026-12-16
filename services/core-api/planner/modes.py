"""Pick a travel mode for one leg, using planner/config.py rules and the zone matrix."""
import math

from . import config

MATRIX_FARE_KEY = {"shared_auto": "shared_auto", "reserved_auto": "reserved_auto", "cab": "cab_one_way"}


def _km(a, b):
    if None in (a.get("lat"), a.get("lng"), b.get("lat"), b.get("lng")):
        return None
    la1, lo1, la2, lo2 = map(math.radians, (a["lat"], a["lng"], b["lat"], b["lng"]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def _numeric(fare):
    return fare is not None and fare.get("low") is not None and fare.get("high") is not None


CONDITIONS = {
    "seniors_in_group": lambda ctx: "seniors" in ctx["group"],
    "kids_in_group": lambda ctx: "kids" in ctx["group"],
    "cab_recommended": lambda ctx: bool(ctx["entry"].get("cab_recommended")),
    "destination_needs_cab": lambda ctx: bool((ctx["to_place"] or {}).get("needs_cab")),
    "always": lambda ctx: True,
}
missing = {c for _, c, _ in config.CROSS_ZONE_MODE_RULES} - set(CONDITIONS)
assert not missing, f"unknown mode rule conditions {missing}"


def _leg(mode, reason, minutes, fare, verification, note=None, same_zone=False):
    return {"mode": mode, "mode_reason": reason, "minutes": dict(minutes),
            "fare_inr": {"low": fare["low"], "high": fare["high"]}, "fare_note": note,
            "verification": verification, "same_zone": same_zone}


def choose_leg(from_zone, to_zone, from_place, to_place, group, matrix):
    """Return a leg dict. from_place / to_place are None for the trip's start and end points."""
    entry = matrix.get(from_zone, to_zone)
    if entry is None:
        raise KeyError(f"no travel entry for {from_zone} / {to_zone}")
    if entry["same_zone"]:
        km = _km(from_place, to_place) if from_place and to_place else None
        if km is not None and km <= config.WALK_MAX_KM and "seniors" not in group:
            low = max(1, math.ceil(km * config.WALK_ROAD_FACTOR / config.WALK_SPEED_KMH * 60))
            high = math.ceil(low * config.WALK_SLOW_FACTOR)
            return _leg("walk", config.SAME_ZONE_WALK_REASON, {"low": low, "high": high},
                        {"low": 0, "high": 0}, "estimated", same_zone=True)
        hop = entry["fares_inr"]["short_auto_hop"]
        return _leg("reserved_auto", config.SAME_ZONE_HOP_REASON, entry["minutes"], hop,
                    "estimated", note="rough range", same_zone=True)
    ctx = {"group": set(group), "entry": entry, "to_place": to_place}
    for mode, condition, reason in config.CROSS_ZONE_MODE_RULES:
        fare = entry["fares_inr"].get(MATRIX_FARE_KEY[mode])
        if CONDITIONS[condition](ctx) and _numeric(fare):
            return _leg(mode, reason, entry["minutes"], fare, entry["verification"], note=fare.get("note"))
    raise ValueError(f"no mode with a numeric fare for {from_zone} / {to_zone}")

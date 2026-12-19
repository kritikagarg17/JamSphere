"""TemplateExplainer: the reason built only from the stop's real data and the visitor's choices.

Works with no LLM and no ai-service. Says nothing it cannot back with data: unknown fees and hours are
named as unknown, exterior-only and event-based places are never called open or closed, and the
verification status is stated as it is.
"""
from . import config
from .types import Explanations, PlanContext


def _join(words):
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def _why(place, stop, ctx):
    if stop.get("kind") == "lunch":
        return "Your lunch stop."
    terms = [t for t in ctx.matched.get(stop["id"], []) if isinstance(t, str) and t][:config.MAX_INTERESTS_NAMED]
    if terms:
        line = f"Matches your interest in {_join(terms)}."
    elif ctx.shared:
        line = "On the plan you were sent."
    elif place.get("iconic"):
        line = "One of the city's landmarks."
    elif place.get("local_favorite"):
        line = "A local favourite."
    elif place.get("hidden_gem"):
        line = "A quieter find."
    else:
        line = "Fits the time you have."
    if "kids" in ctx.group and place.get("kid_friendly"):
        line += " Good with kids."
    elif "seniors" in ctx.group and place.get("senior_friendly"):
        line += " Easy for seniors."
    return line


def _slot(stop):
    visit = f"{stop['visit_start']}–{stop['depart']}"
    access = stop.get("access")
    if access == "exterior_only":
        return f"Seen from outside, so no opening hours apply; you are there {visit}."
    if access == "event_based":
        return "Event-based, with no regular hours: check before you go."
    if stop.get("open_window"):
        return f"Open {stop['open_window'].replace('-', '–')}; you are there {visit}."
    return f"Opening hours not recorded; you are there {visit}."


def _fee(stop):
    if stop.get("access") == "exterior_only" or stop.get("kind") == "lunch":  # no entry to speak of
        return None
    fee = stop.get("entry_fee_inr")
    if fee is None:
        return "Entry fee not recorded."
    return "Free entry." if fee == 0 else f"Entry ₹{fee}."


def _travel(leg):
    if not leg or leg.get("mode") in (None, "none"):
        return None
    m = leg.get("minutes") or {}
    lo, hi = m.get("low"), m.get("high")
    if hi is None:
        return None
    mins = f"{hi} min" if lo in (None, hi) else f"{lo}–{hi} min"
    how = config.MODE_WORDS.get(leg["mode"], "")
    return f"{mins} {how} from {leg.get('from')}.".replace("  ", " ")


def _verified(stop):
    level, when = stop.get("verification") or "unverified", stop.get("last_verified")
    if level == "visited":
        return f"Visited by us on {when}." if when else "Visited by us."
    if level == "spot-checked":
        return f"Spot-checked on {when}." if when else "Spot-checked."
    what = "hours" if stop.get("access") in (None, "regular") else "details"
    return f"Unverified: confirm {what} before you go."


def template_reason(stop, leg, place, ctx):
    parts = [_why(place, stop, ctx), _slot(stop), _fee(stop), _travel(leg), _verified(stop)]
    text = " ".join(p for p in parts if p)
    if len(text) > config.MAX_CHARS:  # a long place name: drop the travel line, it is on the card anyway
        text = " ".join(p for p in parts if p and p is not parts[3])
    return text[:config.MAX_CHARS]


class TemplateExplainer:
    def __init__(self, fallback="disabled"):
        self.fallback = fallback

    def explain(self, ctx: PlanContext) -> Explanations:
        reasons = {}
        for i, stop in enumerate(ctx.stops):
            if stop.get("id") is None:  # the free lunch slot: its card already says why
                continue
            leg = ctx.legs[i] if i < len(ctx.legs) else None
            reasons[stop["id"]] = {"text": template_reason(stop, leg, ctx.places.get(stop["id"], {}), ctx),
                                   "source": "template"}
        return Explanations(reasons, self.fallback)

"""TemplateExplainer: a two-sentence reason from the stop's real data and the visitor's choices.

Sentence one: which of the visitor's interests the stop matches, and whether it is open in that slot, or
the honest "confirm" wording for unverified, exterior-only and event-based places. Sentence two: travel
time from the stop before. The fee, visit length and verification badge are on the card, so not here.
Works with no LLM and no ai-service.
"""
from . import config
from .types import Explanations, PlanContext


def _join(words):
    return words[0] if len(words) == 1 else ", ".join(words[:-1]) + " and " + words[-1]


def _match(place, stop, ctx, max_terms):
    if stop.get("kind") == "lunch":
        return "Your lunch stop"
    terms = [t for t in ctx.matched.get(stop["id"], []) if isinstance(t, str) and t][:max_terms]
    if terms:
        return f"Matches {_join(terms)}"
    if ctx.shared:
        return "From the shared plan"
    if place.get("iconic"):
        return "A city landmark"
    if place.get("local_favorite"):
        return "A local favourite"
    if place.get("hidden_gem"):
        return "A quieter find"
    return "Fits your time"


def _open(stop):
    """Open in the slot only when the data says so and the place is checked; otherwise the honest wording."""
    access = stop.get("access")
    if access == "exterior_only":
        return "seen from outside, no opening hours"
    if access == "event_based":
        return "event-based, confirm dates before you go"
    if not stop.get("open_window"):
        return "hours not recorded, confirm before you go"
    if (stop.get("verification") or "unverified") == "unverified":
        return "confirm hours before you go"
    return "open for your visit"


def _travel(leg, with_from=True):
    if not leg or leg.get("mode") in (None, "none"):
        return None
    m = leg.get("minutes") or {}
    lo, hi = m.get("low"), m.get("high")
    if hi is None:
        return None
    mins = f"{hi} min" if lo in (None, hi) else f"{lo}–{hi} min"
    how = config.MODE_WORDS.get(leg["mode"], "")
    where = f" from {leg.get('from')}" if with_from and leg.get("from") else ""
    return " ".join(x for x in (mins, how) if x) + where + "."


def template_reason(stop, leg, place, ctx):
    # Shortest acceptable version wins only when the fuller ones are too long.
    for terms, with_from in ((config.MAX_INTERESTS_NAMED, True), (config.MAX_INTERESTS_NAMED, False), (1, False)):
        first = f"{_match(place, stop, ctx, terms)}; {_open(stop)}."
        text = " ".join(x for x in (first, _travel(leg, with_from)) if x)
        if len(text) <= config.TEMPLATE_MAX:
            return text
    return first[:config.TEMPLATE_MAX]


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

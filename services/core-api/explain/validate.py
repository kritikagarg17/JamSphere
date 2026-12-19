"""Checks an AI rewrite against the stop's own data before it is shown. Any doubt: reject.

Rejected when it is empty or too long, carries markup or a link, names a place outside the plan, has a
time, date or number that is not in the template reason for that stop, or changes the verification claim.
"""
import re

from . import config

_DATE = re.compile(r"\b\d{4}-\d{1,2}-\d{1,2}\b")
_TIME = re.compile(r"\b(\d{1,2})[:.](\d{2})\b")
_NUMBER = re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?")
# An unchecked stop's rewrite must keep a caution: "confirm", "unverified" or "not verified".
_UNVERIFIED = re.compile(r"\bconfirm|\bunverified\b|\bnot (?:yet )?(?:been )?(?:verified|checked)\b", re.I)
_VISITED = re.compile(r"\bvisited by us\b|\bwe visited\b", re.I)
_SPOT = re.compile(r"\bspot[- ]checked\b", re.I)


def _norm_name(name):
    return re.sub(r"\s+", " ", name.strip().lower())


def name_variants(name):
    """The name, and the part before a bracket: "Jubilee Park (Sakchi)" also matches "Jubilee Park"."""
    full = _norm_name(name or "")
    short = _norm_name(full.split("(")[0])
    return {v for v in (full, short) if len(v) >= 4}


def _facts(text):
    dates = set(_DATE.findall(text))
    rest = _DATE.sub(" ", text)
    times = {(int(h), int(m)) for h, m in _TIME.findall(rest)}
    rest = _TIME.sub(" ", rest)
    numbers = {float(n.replace(",", "")) for n in _NUMBER.findall(rest)}
    return dates, times, numbers


def check(rewrite, template, stop, plan_names, all_names):
    """None if the rewrite may be shown, else a short reason (for tests and logs, never the response)."""
    if not isinstance(rewrite, str) or not rewrite.strip():
        return "empty"
    text = rewrite.strip()
    if len(text) > config.MAX_CHARS:
        return "too_long"
    if re.search(r"[<>]|https?:|www\.", text, re.I):
        return "markup"
    allowed_text = template + " " + " ".join(plan_names)
    d, t, n = _facts(text)
    ad, at, an = _facts(allowed_text)
    if not d <= ad:
        return "date"
    if not t <= at:
        return "time"
    if not n <= an:
        return "number"
    low = text.lower()
    allowed_names = " | ".join(_norm_name(x) for x in [template, *plan_names])
    for name in all_names:
        for v in name_variants(name):
            if re.search(r"(?<!\w)" + re.escape(v) + r"(?!\w)", low) and v not in allowed_names:
                return "unknown_place"
    level = stop.get("verification") or "unverified"
    if re.search(r"\bconfirm", template, re.I) and not _UNVERIFIED.search(text):
        return "verification"
    if level != "visited" and _VISITED.search(text):
        return "verification"
    if level == "unverified" and _SPOT.search(text):
        return "verification"
    if "open for your visit" not in template and re.search(r"\bopen\b", low):
        return "open_claim"  # only a checked place with recorded hours may be called open
    return None

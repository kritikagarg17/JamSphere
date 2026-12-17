"""Query parsing and filtering for GET /api/places. All filters combine with AND."""
from datetime import datetime

from .hours import IRREGULAR_ACCESS, IST, is_open, to_ist
from .text import matches as text_matches

MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
VERIFICATION = ("unverified", "spot-checked", "visited")
DEFAULT_LIMIT, MAX_LIMIT = 50, 100
MAX_PARAM_LEN = 100        # longer values are refused before any parsing
MAX_FEE, MAX_OFFSET = 100_000, 100_000


class InvalidParam(ValueError):
    def __init__(self, name: str, message: str):
        super().__init__(f"{name}: {message}")
        self.name = name


def _text(name, raw):
    value = raw.strip()
    if not value:
        raise InvalidParam(name, "must not be empty")
    return value


def _bool(name, raw):
    value = raw.strip().lower()
    if value not in ("true", "false"):
        raise InvalidParam(name, "must be true or false")
    return value == "true"


def _int(name, raw, minimum, maximum=None):
    try:
        value = int(raw.strip())
    except ValueError:
        raise InvalidParam(name, "must be a whole number") from None
    if value < minimum or (maximum is not None and value > maximum):
        bound = f"between {minimum} and {maximum}" if maximum is not None else f">= {minimum}"
        raise InvalidParam(name, f"must be {bound}")
    return value


def _month(name, raw):
    value = raw.strip().lower()
    if value not in MONTHS:
        raise InvalidParam(name, "must be a month like jan, feb ... dec")
    return value


def _datetime(name, raw):
    value = raw.strip()
    # An unencoded '+' in a query string arrives as a space: 2026-12-16T10:00 05:30
    if "T" in value and " " in value:
        value = value.replace(" ", "+")
    try:
        return to_ist(datetime.fromisoformat(value.replace("Z", "+00:00")))
    except ValueError:
        raise InvalidParam(name, "must be an ISO datetime like 2026-12-16T10:30") from None


def _verification(name, raw):
    value = raw.strip().lower()
    if value not in VERIFICATION:
        raise InvalidParam(name, "must be one of " + ", ".join(VERIFICATION))
    return value


PARSERS = {
    "category": _text,
    "area": _text,
    "q": _text,
    "kid_friendly": _bool,
    "senior_friendly": _bool,
    "max_fee": lambda n, r: _int(n, r, 0, MAX_FEE),
    "season": _month,
    "exclude_avoid_season": _bool,
    "open_at": _datetime,
    "include_irregular": _bool,
    "verification": _verification,
    "limit": lambda n, r: _int(n, r, 1, MAX_LIMIT),
    "offset": lambda n, r: _int(n, r, 0, MAX_OFFSET),
}


def _bounded(name, raw):
    if len(raw) > MAX_PARAM_LEN:
        raise InvalidParam(name, f"must be at most {MAX_PARAM_LEN} characters")
    return raw


def parse_params(args) -> dict:
    """Validate known params (the allowlist is PARSERS); unknown params are never read. Raises InvalidParam."""
    params = {name: parse(name, _bounded(name, args[name])) for name, parse in PARSERS.items() if name in args}
    params.setdefault("limit", DEFAULT_LIMIT)
    params.setdefault("offset", 0)
    return params


def reference_month(params, now=None) -> str:
    """Month for exclude_avoid_season: season, else open_at's month, else the current IST month."""
    if "season" in params:
        return params["season"]
    when = params.get("open_at") or (now or datetime.now(IST))
    return MONTHS[to_ist(when).month - 1]


def apply_filters(places: list[dict], params: dict, now=None) -> list[dict]:
    out = []
    avoid_month = reference_month(params, now) if params.get("exclude_avoid_season") else None
    for p in places:
        if "category" in params and params["category"].lower() not in [c.lower() for c in p.get("category") or []]:
            continue
        if "area" in params and params["area"].lower() not in (p.get("area") or "").lower():
            continue
        if "kid_friendly" in params and p.get("kid_friendly") is not params["kid_friendly"]:
            continue
        if "senior_friendly" in params and p.get("senior_friendly") is not params["senior_friendly"]:
            continue
        if "max_fee" in params:
            fee = p.get("entry_fee_inr")
            if fee is None or fee > params["max_fee"]:  # unknown fee cannot be shown to fit
                continue
        if "season" in params and params["season"] not in (p.get("best_season") or []):
            continue
        if avoid_month and avoid_month in (p.get("avoid_season") or []):
            continue
        if "verification" in params and p.get("verification", "unverified") != params["verification"]:
            continue
        if "q" in params and not text_matches(p, params["q"]):
            continue
        if "open_at" in params:
            if p.get("access") in IRREGULAR_ACCESS:
                if not params.get("include_irregular"):
                    continue
            elif not is_open(p, params["open_at"]):
                continue
        out.append(p)
    return out

"""Validate the POST /api/itinerary body. Raises InvalidRequest with an error code and message."""
import re
from datetime import date as Date
from datetime import datetime, timedelta, timezone

from ranking import GROUPS

from . import config

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$|^24:00$")

# The only fields a request may carry; anything else is refused, so nothing unexpected reaches the planner.
FIELDS = frozenset({"date", "start_time", "end_time", "start_zone", "group", "interests", "exclude_ids",
                    "max_stops", "place_ids"})
MAX_TEXT = 80          # longest interest word or place id accepted
MAX_INTERESTS = 20
MAX_EXCLUDE = 200
MAX_PLACE_IDS = 30     # a shared plan carries at most this many stops

# India time. A fixed +05:30 offset, as in places/hours.py: IST has no DST and zoneinfo needs tzdata on Windows.
IST = timezone(timedelta(hours=5, minutes=30))


def ist_today(now=None):
    """Today's date in Asia/Kolkata. now: an aware datetime (default: the current time)."""
    return (now or datetime.now(timezone.utc)).astimezone(IST).date()


class InvalidRequest(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def _bad(field, message):
    return InvalidRequest("invalid_parameter", f"{field}: {message}")


def _require(body, field):
    if body.get(field) is None:
        raise InvalidRequest("missing_parameter", f"{field}: is required")
    return body[field]


def _strings(field, value, max_items):
    if not isinstance(value, list) or not all(isinstance(v, str) and v.strip() for v in value):
        raise _bad(field, "must be a list of non-empty strings")
    if len(value) > max_items:
        raise _bad(field, f"must list at most {max_items} items")
    if any(len(v) > MAX_TEXT for v in value):
        raise _bad(field, f"each item must be at most {MAX_TEXT} characters")
    return [v.strip() for v in value]


def _minutes(hhmm):
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def validate_request(body, zones, today=None):
    """Returns a clean request dict, or raises InvalidRequest. zones: valid zone names.
    today: the first date a new plan may be for (default: today in India time)."""
    if not isinstance(body, dict):
        raise InvalidRequest("invalid_body", "Request body must be a JSON object")
    unknown_fields = sorted(k for k in body if k not in FIELDS)
    if unknown_fields:
        # Names are shortened so a hostile key is not echoed back at length.
        names = ", ".join(repr(k[:30]) for k in unknown_fields[:5])
        raise InvalidRequest("unknown_field", f"unknown field {names}; allowed: {', '.join(sorted(FIELDS))}")

    raw_date = _require(body, "date")
    try:
        day = Date.fromisoformat(raw_date) if isinstance(raw_date, str) else None
    except ValueError:
        day = None
    if day is None:
        raise _bad("date", "must be a date as YYYY-MM-DD")
    # A new plan cannot be for a day that has passed. A shared plan (place_ids) is exempt on purpose: its link
    # carries the day it was made for, and refusing that day would turn every share link older than a day into
    # "This plan link does not work". Re-timing named places for a past weekday is harmless.
    first = today or ist_today()
    if day < first and body.get("place_ids") is None:
        raise _bad("date", f"{day.isoformat()} has already passed in India; pick today ({first.isoformat()}) or later")

    times = {}
    for field in ("start_time", "end_time"):
        value = _require(body, field)
        if not isinstance(value, str) or not _TIME.match(value):
            raise _bad(field, "must be a time as HH:MM (24-hour)")
        times[field] = value
    if _minutes(times["end_time"]) <= _minutes(times["start_time"]):
        raise _bad("end_time", "must be after start_time")

    zone = _require(body, "start_zone")
    if not isinstance(zone, str) or zone not in zones:
        shown = repr(zone[:MAX_TEXT]) if isinstance(zone, str) else "of the wrong type"
        raise _bad("start_zone", f"unknown zone {shown}. See /api/zones")

    group = _require(body, "group")
    group = [group] if isinstance(group, str) else group
    group = _strings("group", group, len(GROUPS))
    if not group:
        raise _bad("group", f"must name at least one of {sorted(GROUPS)}")
    unknown = sorted(set(group) - GROUPS)
    if unknown:
        raise _bad("group", f"unknown {unknown}; use {sorted(GROUPS)}")

    place_ids = None
    if body.get("place_ids") is not None:
        place_ids = _strings("place_ids", body["place_ids"], MAX_PLACE_IDS)
        if not place_ids:
            raise _bad("place_ids", "must list at least one place id")
        if len(set(place_ids)) != len(place_ids):
            raise _bad("place_ids", "must not repeat a place")

    interests = _strings("interests", _require(body, "interests"), MAX_INTERESTS)
    # A shared plan names its places, so it needs no interests to rank them.
    if not interests and place_ids is None:
        raise _bad("interests", "must list at least one interest (for example \"heritage\" or \"food\"); "
                                "with none, no place can be ranked and the plan would be empty")

    exclude = _strings("exclude_ids", body.get("exclude_ids") or [], MAX_EXCLUDE)

    max_stops = body.get("max_stops", config.DEFAULT_MAX_STOPS)
    if isinstance(max_stops, bool) or not isinstance(max_stops, int) or not 1 <= max_stops <= config.MAX_STOPS_LIMIT:
        raise _bad("max_stops", f"must be a whole number between 1 and {config.MAX_STOPS_LIMIT}")

    clean = {"date": day.isoformat(), "month": day.strftime("%b").lower(), **times, "start_zone": zone,
             "group": sorted(set(group)), "interests": interests, "exclude_ids": sorted(set(exclude)),
             "max_stops": max_stops}
    if place_ids is not None:
        clean["place_ids"] = place_ids
    return clean

"""Validate the POST /api/itinerary body. Raises InvalidRequest with an error code and message."""
import re
from datetime import date as Date

from ranking import GROUPS

from . import config

_TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$|^24:00$")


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


def _strings(field, value):
    if not isinstance(value, list) or not all(isinstance(v, str) and v.strip() for v in value):
        raise _bad(field, "must be a list of non-empty strings")
    return [v.strip() for v in value]


def _minutes(hhmm):
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def validate_request(body, zones):
    """Returns a clean request dict, or raises InvalidRequest. zones: valid zone names."""
    if not isinstance(body, dict):
        raise InvalidRequest("invalid_body", "Request body must be a JSON object")

    raw_date = _require(body, "date")
    try:
        day = Date.fromisoformat(raw_date) if isinstance(raw_date, str) else None
    except ValueError:
        day = None
    if day is None:
        raise _bad("date", "must be a date as YYYY-MM-DD")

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
        raise _bad("start_zone", f"unknown zone {zone!r}. See /api/zones")

    group = _require(body, "group")
    group = [group] if isinstance(group, str) else group
    group = _strings("group", group)
    if not group:
        raise _bad("group", f"must name at least one of {sorted(GROUPS)}")
    unknown = sorted(set(group) - GROUPS)
    if unknown:
        raise _bad("group", f"unknown {unknown}; use {sorted(GROUPS)}")

    interests = _strings("interests", _require(body, "interests"))
    if not interests:
        raise _bad("interests", "must list at least one interest (for example \"heritage\" or \"food\"); "
                                "with none, no place can be ranked and the plan would be empty")

    exclude = _strings("exclude_ids", body.get("exclude_ids") or [])

    max_stops = body.get("max_stops", config.DEFAULT_MAX_STOPS)
    if isinstance(max_stops, bool) or not isinstance(max_stops, int) or not 1 <= max_stops <= config.MAX_STOPS_LIMIT:
        raise _bad("max_stops", f"must be a whole number between 1 and {config.MAX_STOPS_LIMIT}")

    return {"date": day.isoformat(), "month": day.strftime("%b").lower(), **times, "start_zone": zone,
            "group": sorted(set(group)), "interests": interests, "exclude_ids": sorted(set(exclude)),
            "max_stops": max_stops}

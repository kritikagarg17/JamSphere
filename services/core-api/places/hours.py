"""Opening-hours evaluation in Indian Standard Time.

A fixed +05:30 offset is used instead of zoneinfo: IST has no DST, and Windows
has no tzdata without an extra dependency.
"""
from datetime import datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
IRREGULAR_ACCESS = ("exterior_only", "event_based")


def to_ist(dt: datetime) -> datetime:
    """Naive datetimes are taken as IST; aware ones are converted to IST."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=IST)
    return dt.astimezone(IST)


def _minutes(hhmm: str) -> int:
    h, m = hhmm.strip().split(":")
    return int(h) * 60 + int(m)


def _slots(place: dict, day: str) -> list[tuple[int, int]]:
    """Slots for a weekday as (start, end) minutes. Empty if the day is closed."""
    if day in (place.get("closed_days") or []):
        return []
    hours = place.get("opening_hours") or {}
    out = []
    for slot in hours.get(day) or []:
        start, end = slot.split("-")
        out.append((_minutes(start), _minutes(end)))
    return out


def is_open(place: dict, when: datetime) -> bool:
    """True if any slot covers `when` (start <= t < end).

    A slot whose end is not after its start crosses midnight: it covers
    start..24:00 on its own day and 00:00..end on the next day.
    """
    when = to_ist(when)
    t = when.hour * 60 + when.minute + when.second / 60
    i = when.weekday()
    today, yesterday = DAYS[i], DAYS[(i - 1) % 7]

    for start, end in _slots(place, today):
        if end > start:
            if start <= t < end:
                return True
        elif t >= start:  # crosses midnight, evening part
            return True

    for start, end in _slots(place, yesterday):
        if end <= start and t < end:  # crossed midnight from yesterday
            return True
    return False


def day_windows(place: dict, day: str) -> list[tuple[int, int]]:
    """Open windows on a weekday as (start, end) minutes within 0..1440, sorted.

    A slot crossing midnight is cut at 24:00, and yesterday's crossing slot adds 00:00..end.
    Returns [] for exterior_only and event_based places: callers decide how to treat them.
    """
    if place.get("access") in IRREGULAR_ACCESS:
        return []
    yesterday = DAYS[(DAYS.index(day) - 1) % 7]
    out = []
    for start, end in _slots(place, day):
        out.append((start, end) if end > start else (start, 24 * 60))
    for start, end in _slots(place, yesterday):
        if end <= start and end > 0:
            out.append((0, end))
    return sorted(out)

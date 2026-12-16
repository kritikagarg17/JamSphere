"""Parse travel_matrix.csv into a symmetric zone-to-zone lookup."""
import csv
import re
from itertools import combinations

from . import config

VERIFICATION = {"sourced", "estimated"}
NULL_PREFIXES = ("Not available", "Not direct", "Not recommended")
CAB_RECOMMENDED = {"yes": True, "recommended": True, "no": False}
FARE_RE = re.compile(r"^₹(\d+)(?:\s*[–-]\s*₹(\d+))?(?:\s*\((.+)\))?$")
COLUMNS = {
    "from": "From Zone", "to": "To Zone", "km": "Approx Distance (km)",
    "min_low": "Approx Travel Time Low (min)", "min_high": "Approx Travel Time High (min)",
    "dt_source": "Distance & Time Source", "shared": "Shared Auto Fare (INR)",
    "reserved": "Reserved Auto Fare (INR)", "cab_low": "One-Way Cab Fare Low (INR)",
    "cab_high": "One-Way Cab Fare High (INR)", "rt_low": "Round-Trip Package w/ Waiting Low (INR)",
    "rt_high": "Round-Trip Package w/ Waiting High (INR)", "cab_rec": "Cab Recommended",
    "notes": "Practical Notes", "verification": "Verification", "fare_source": "Fare Source",
    "fare_date": "Fare Source Published Date",
}


class TravelMatrixError(ValueError):
    def __init__(self, line, column, reason):
        super().__init__(f"travel_matrix.csv line {line}, column '{column}': {reason}")


def _number(text, line, column, *, required=True, kind=float):
    text = (text or "").strip()
    if not text:
        if required:
            raise TravelMatrixError(line, column, "value is required")
        return None
    try:
        value = float(text)
    except ValueError:
        raise TravelMatrixError(line, column, f"'{text}' is not a number") from None
    if value < 0:
        raise TravelMatrixError(line, column, f"{text} is negative")
    if kind is int:
        if not value.is_integer():
            raise TravelMatrixError(line, column, f"{text} is not a whole number")
        return int(value)
    return value


def _range(low, high, line, column):
    if (low is None) != (high is None):
        raise TravelMatrixError(line, column, "low and high must both be set or both be empty")
    if low is not None and low > high:
        raise TravelMatrixError(line, column, f"low {low} is greater than high {high}")
    return {"low": low, "high": high}


def parse_fare_text(text, line=0, column="fare"):
    """'₹20–₹25 (via Sakchi)' -> {low: 20, high: 25, note: 'via Sakchi'}; 'Not direct' -> nulls."""
    text = (text or "").strip()
    if text.startswith(NULL_PREFIXES):
        return {"low": None, "high": None, "note": text}
    m = FARE_RE.match(text)
    if not m:
        raise TravelMatrixError(line, column, f"cannot read fare '{text}'")
    low = int(m.group(1))
    high = int(m.group(2)) if m.group(2) else low
    fare = _range(low, high, line, column)
    fare["note"] = m.group(3)
    return fare


def _parse_row(row, line):
    c = COLUMNS
    a, b = (row.get(c["from"]) or "").strip(), (row.get(c["to"]) or "").strip()
    if not a or not b:
        raise TravelMatrixError(line, c["from"] if not a else c["to"], "zone name is required")
    if a == b:
        raise TravelMatrixError(line, c["to"], "from and to zone are the same")
    verification = (row.get(c["verification"]) or "").strip()
    if verification not in VERIFICATION:
        raise TravelMatrixError(line, c["verification"], f"'{verification}' is not sourced or estimated")
    cab_rec = (row.get(c["cab_rec"]) or "").strip().lower()
    if cab_rec not in CAB_RECOMMENDED:
        raise TravelMatrixError(line, c["cab_rec"], f"'{row.get(c['cab_rec'])}' is not Yes, No or Recommended")

    def num(key, **kw):
        return _number(row.get(c[key]), line, c[key], **kw)

    return a, b, {
        "distance_km": num("km"),
        "minutes": _range(num("min_low", kind=int), num("min_high", kind=int), line, c["min_low"]),
        "fares_inr": {
            "shared_auto": parse_fare_text(row.get(c["shared"]), line, c["shared"]),
            "reserved_auto": parse_fare_text(row.get(c["reserved"]), line, c["reserved"]),
            "cab_one_way": _range(num("cab_low", kind=int), num("cab_high", kind=int), line, c["cab_low"]),
            "round_trip_package": _range(num("rt_low", required=False, kind=int),
                                         num("rt_high", required=False, kind=int), line, c["rt_low"]),
        },
        "cab_recommended": CAB_RECOMMENDED[cab_rec],
        "practical_notes": (row.get(c["notes"]) or "").strip() or None,
        "verification": verification,
        "distance_time_source": (row.get(c["dt_source"]) or "").strip() or None,
        "fare_source": (row.get(c["fare_source"]) or "").strip() or None,
        "fare_source_published": (row.get(c["fare_date"]) or "").strip() or None,
    }


class TravelMatrix:
    """Symmetric lookup: get(a, b) == get(b, a) apart from from/to labels."""

    def __init__(self, pairs):
        self._pairs = pairs  # frozenset({a, b}) -> entry body
        self.zones = sorted({z for p in pairs for z in p})

    def has_zone(self, zone):
        return zone in self.zones

    def get(self, from_zone, to_zone):
        if from_zone == to_zone:
            return same_zone_entry(from_zone)
        body = self._pairs.get(frozenset((from_zone, to_zone)))
        if body is None:
            return None
        return {"from_zone": from_zone, "to_zone": to_zone, "same_zone": False,
                **body, "note": config.APPROX_NOTE}


def same_zone_entry(zone):
    m = config.SAME_ZONE_MINUTES
    return {
        "from_zone": zone, "to_zone": zone, "same_zone": True, "distance_km": None,
        "minutes": {"low": m, "high": m},
        "fares_inr": {"short_auto_hop": {
            "low": config.SAME_ZONE_FARE_LOW_INR, "high": config.SAME_ZONE_FARE_HIGH_INR,
            "rough_range": True, "verification": config.SAME_ZONE_VERIFICATION,
        }},
        "mode": config.SAME_ZONE_MODE, "cab_recommended": False, "practical_notes": None,
        "verification": config.SAME_ZONE_VERIFICATION, "distance_time_source": "JamSphere default",
        "fare_source": None, "fare_source_published": None, "note": config.APPROX_NOTE,
    }


def load_travel_matrix(path=config.TRAVEL_MATRIX_PATH):
    with open(path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        missing = [col for col in COLUMNS.values() if col not in (reader.fieldnames or [])]
        if missing:
            raise TravelMatrixError(1, missing[0], "column is missing from the header")
        pairs = {}
        for line, row in enumerate(reader, start=2):
            a, b, body = _parse_row(row, line)
            key = frozenset((a, b))
            if key in pairs:
                raise TravelMatrixError(line, COLUMNS["from"], f"pair {a} / {b} appears twice")
            pairs[key] = body
    matrix = TravelMatrix(pairs)
    gaps = [f"{a} / {b}" for a, b in combinations(matrix.zones, 2) if frozenset((a, b)) not in pairs]
    if gaps:
        raise TravelMatrixError("-", COLUMNS["from"], f"missing pairs: {', '.join(gaps[:5])}")
    return matrix

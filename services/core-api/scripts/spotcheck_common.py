"""Shared helpers for the spot-check CSV export and import."""
import re
from pathlib import Path
from urllib.parse import quote_plus

CORE_DIR = Path(__file__).resolve().parent.parent
PLACES_PATH = CORE_DIR / "data" / "places.json"
CSV_PATH = CORE_DIR / "data" / "spotcheck.csv"

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
COLUMNS = ["id", "name", "area", "maps_link", *DAYS, "entry_fee_inr", "avg_visit_minutes",
           "lat", "lng", "checked", "my_source", "my_notes"]
NO_HOURS_ACCESS = ("exterior_only", "event_based")  # never shown as open or closed
NOT_APPLICABLE = "n/a"
CLOSED = "closed"
SLOT_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$")


def maps_link(name):
    return "https://www.google.com/maps/search/?api=1&query=" + quote_plus(f"{name} Jamshedpur")


def hours_to_cell(slots):
    return ", ".join(slots) if slots else CLOSED


def parse_hours_cell(text):
    """'06:00-12:00, 16:00-20:00' or 'closed' -> list of slots. Raises ValueError."""
    text = text.strip()
    if text.lower() == CLOSED:
        return []
    slots = [s.replace(" ", "") for s in text.split(",")]
    for slot in slots:
        if not SLOT_RE.match(slot):
            raise ValueError(f"bad time '{slot}', use HH:MM-HH:MM or 'closed'")
        start, end = slot.split("-")
        if end <= start:
            raise ValueError(f"bad time '{slot}', closing must be after opening")
    return slots

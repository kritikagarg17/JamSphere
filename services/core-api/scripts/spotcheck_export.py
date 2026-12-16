"""Export places to a CSV for hand-checking against Google Maps.

Usage: python scripts/spotcheck_export.py [--limit N] [--out PATH] [--places PATH]
Order: iconic places first, then the rest by category. Default limit 30.
"""
import argparse
import csv
import json
import sys

from spotcheck_common import (COLUMNS, CSV_PATH, DAYS, NO_HOURS_ACCESS, NOT_APPLICABLE,
                              PLACES_PATH, hours_to_cell, maps_link)


def sort_key(place):
    category = (place.get("category") or [""])[0]
    return (not place.get("iconic", False), category, place.get("source_id") or place["id"])


def to_row(place):
    row = {"id": place["id"], "name": place["name"], "area": place.get("area") or "",
           "maps_link": maps_link(place["name"])}
    no_hours = place.get("access") in NO_HOURS_ACCESS
    hours = place.get("opening_hours") or {}
    for day in DAYS:
        if no_hours:
            row[day] = NOT_APPLICABLE
        elif hours.get(day) is None:
            row[day] = ""  # unknown stays blank, never guessed
        else:
            row[day] = hours_to_cell(hours[day])
    for field in ("entry_fee_inr", "avg_visit_minutes", "lat", "lng"):
        value = place.get(field)
        row[field] = "" if value is None else value
    row.update(checked="", my_source="", my_notes="")
    return row


def export(places, out_path, limit=30):
    rows = [to_row(p) for p in sorted(places, key=sort_key)[:limit]]
    with open(out_path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(rows)
    return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--limit", type=int, default=30)
    parser.add_argument("--out", default=CSV_PATH)
    parser.add_argument("--places", default=PLACES_PATH)
    args = parser.parse_args(argv)
    if args.limit < 1:
        parser.error("--limit must be at least 1")
    with open(args.places, encoding="utf-8") as f:
        places = json.load(f)
    rows = export(places, args.out, args.limit)
    print(f"Wrote {len(rows)} places to {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""Import hand-checked rows from the spot-check CSV into places.json.

Usage: python scripts/spotcheck_import.py data/spotcheck.csv [--places PATH]
Only rows with checked = yes are read. A blank cell keeps the existing value.
Nothing is written if any row has an error or the result fails validate_places.
"""
import argparse
import copy
import csv
import json
import os
import shutil
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from spotcheck_common import (CORE_DIR, DAYS, NO_HOURS_ACCESS, NOT_APPLICABLE, PLACES_PATH,
                              parse_hours_cell)

sys.path.insert(0, str(CORE_DIR))
from validate_places import validate_places  # noqa: E402

IST = timezone(timedelta(hours=5, minutes=30))
DEFAULT_SOURCE = "Google Maps listing"


class ImportRefused(Exception):
    def __init__(self, errors):
        super().__init__("\n".join(errors))
        self.errors = errors


def today_ist():
    return datetime.now(IST).date().isoformat()


def _number(text, kind, field):
    try:
        value = kind(text)
    except ValueError:
        raise ValueError(f"{field} '{text}' is not a number") from None
    if field == "entry_fee_inr" and value < 0:
        raise ValueError("entry_fee_inr must be 0 or more")
    if field == "avg_visit_minutes" and value <= 0:
        raise ValueError("avg_visit_minutes must be more than 0")
    return value


def apply_row(place, row):
    """Apply one CSV row to a place in place. Returns (changes, errors)."""
    changes, errors = [], []
    no_hours = place.get("access") in NO_HOURS_ACCESS
    hours = place.get("opening_hours")
    for day in DAYS:
        cell = (row.get(day) or "").strip()
        if not cell or (no_hours and cell.lower() == NOT_APPLICABLE):
            continue
        if no_hours:
            errors.append(f"{day}: hours not allowed for access '{place['access']}', leave it n/a")
            continue
        try:
            slots = parse_hours_cell(cell)
        except ValueError as e:
            errors.append(f"{day}: {e}")
            continue
        old = hours.get(day) if isinstance(hours, dict) else None
        if slots != old:
            if not isinstance(hours, dict):
                hours = place["opening_hours"] = {}
            hours[day] = slots
            changes.append((day, old, slots))
    for field, kind in (("entry_fee_inr", int), ("avg_visit_minutes", int), ("lat", float), ("lng", float)):
        cell = (row.get(field) or "").strip()
        if not cell:
            continue
        try:
            value = _number(cell, kind, field)
        except ValueError as e:
            errors.append(str(e))
            continue
        if value != place.get(field):
            changes.append((field, place.get(field), value))
            place[field] = value
    return changes, errors


def plan_import(places, rows, today):
    """Return (new_places, summary). Raises ImportRefused on any error."""
    updated = copy.deepcopy(places)
    by_id = {p["id"]: p for p in updated}
    errors, summary, seen = [], [], set()
    for line, row in enumerate(rows, start=2):
        if (row.get("checked") or "").strip().lower() != "yes":
            continue
        pid = (row.get("id") or "").strip()
        if pid not in by_id:
            errors.append(f"line {line}: unknown id '{pid}'")
            continue
        if pid in seen:
            errors.append(f"line {line}: {pid} appears twice")
            continue
        seen.add(pid)
        place = by_id[pid]
        changes, row_errors = apply_row(place, row)
        errors.extend(f"line {line} ({pid}): {e}" for e in row_errors)
        place["verification"] = "spot-checked"
        place["verified_source"] = (row.get("my_source") or "").strip() or DEFAULT_SOURCE
        place["last_verified"] = today
        summary.append((pid, changes))
    if errors:
        raise ImportRefused(errors)
    val_errors, _ = validate_places(updated)
    if val_errors:
        raise ImportRefused([f"validate_places: {e}" for e in val_errors])
    return updated, summary


def write_places(places, path):
    """Back up the current file, then replace it atomically."""
    path = Path(path)
    backup = path.with_name(path.name + ".bak")
    shutil.copy2(path, backup)
    fd, tmp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            json.dump(places, f, indent=2, ensure_ascii=False)
            f.write("\n")
        os.replace(tmp, path)
    except BaseException:
        os.unlink(tmp)
        raise
    return backup


def run(csv_path, places_path=PLACES_PATH, today=None):
    with open(places_path, encoding="utf-8") as f:
        places = json.load(f)
    with open(csv_path, encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    updated, summary = plan_import(places, rows, today or today_ist())
    if not summary:
        return None, summary
    return write_places(updated, places_path), summary


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("csv")
    parser.add_argument("--places", default=PLACES_PATH)
    args = parser.parse_args(argv)
    try:
        backup, summary = run(args.csv, args.places)
    except ImportRefused as e:
        print(f"Import refused, places.json not changed. {len(e.errors)} problem(s):")
        for err in e.errors:
            print(f" - {err}")
        return 1
    if not summary:
        print("No rows with checked = yes. Nothing written.")
        return 0
    n_changed = sum(1 for _, c in summary if c)
    print(f"Spot-checked {len(summary)} places, {n_changed} with corrections. Backup: {backup}")
    for pid, changes in summary:
        if not changes:
            print(f" {pid}: confirmed, no changes")
        for field, old, new in changes:
            print(f" {pid}: {field} {old} -> {new}")
    return 0


if __name__ == "__main__":
    sys.exit(main())

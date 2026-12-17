"""Validate data/places.json, data/place_media.csv, data/place_stories.csv and data/story_chapter_media.csv. Exit code 1 on any error (used in CI)."""
import json
import re
import sys
from datetime import date
from pathlib import Path

from places.media import (
    MEDIA_COLUMNS, MEDIA_PATH, SITE_PHOTO_IDS, STORIES_PATH, STORY_COLUMNS, is_example, media_row_errors, read_rows,
    story_row_errors,
)
from story.chapters import CHAPTERS_PATH, StoryChapters
from story.media import CHAPTER_MEDIA_COLUMNS, CHAPTER_MEDIA_PATH, first_photos, mapping_row_errors

REQUIRED = [
    "id", "name", "category", "tags", "description", "lat", "lng", "area",
    "opening_hours", "avg_visit_minutes", "entry_fee_inr", "best_season",
    "kid_friendly", "senior_friendly", "last_verified", "verified_source",
]
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$")
# Generous box around Jamshedpur including Dalma and Dimna. Outside it gives a warning, not an error.
LAT_RANGE, LNG_RANGE = (22.5, 23.2), (85.9, 86.6)

DEFAULT_PATH = Path(__file__).parent / "data" / "places.json"
# Photo files live in the frontend. Absent in a core-api-only checkout, where the file check is skipped.
MEDIA_DIR = Path(__file__).resolve().parent.parent.parent / "frontend" / "public" / "media"


def validate_places(places):
    errors, warnings, seen = [], [], set()
    for p in places:
        pid = p.get("id", "<missing id>")
        for field in REQUIRED:
            if field not in p:
                errors.append(f"{pid}: missing '{field}'")
        if pid in seen:
            errors.append(f"{pid}: duplicate id")
        seen.add(pid)

        if isinstance(p.get("lat"), (int, float)) and isinstance(p.get("lng"), (int, float)):
            in_box = LAT_RANGE[0] <= p["lat"] <= LAT_RANGE[1] and LNG_RANGE[0] <= p["lng"] <= LNG_RANGE[1]
            if not in_box:
                warnings.append(f"{pid}: coordinates outside the expected area, double-check")
        elif "lat" in p or "lng" in p:
            errors.append(f"{pid}: lat/lng must be numbers")

        hours = p.get("opening_hours")
        if isinstance(hours, dict):
            for day in DAYS:
                if day not in hours:
                    errors.append(f"{pid}: no opening_hours for {day}")
                    continue
                for slot in hours[day]:
                    if not TIME_RE.match(slot):
                        errors.append(f"{pid}: bad time format '{slot}' on {day}")

        minutes = p.get("avg_visit_minutes")
        if "avg_visit_minutes" in p and (not isinstance(minutes, (int, float)) or minutes <= 0):
            errors.append(f"{pid}: avg_visit_minutes must be a positive number")

        if "category" in p and not p["category"]:
            errors.append(f"{pid}: category must not be empty")

        if "verification" in p and p["verification"] not in ("unverified", "spot-checked", "visited"):
            errors.append(f"{pid}: verification must be unverified, spot-checked or visited")
        if "access" in p and p["access"] not in ("regular", "exterior_only", "event_based"):
            errors.append(f"{pid}: access must be regular, exterior_only or event_based")

        verified = p.get("last_verified")
        if verified is not None:
            try:
                date.fromisoformat(verified)
            except (TypeError, ValueError):
                errors.append(f"{pid}: last_verified must be YYYY-MM-DD")
    return errors, warnings


def validate_media(path, place_ids):
    """Errors in place_media.csv. Example rows are skipped; SITE_PHOTO_IDS count as known ids."""
    rows, errors = read_rows(path, MEDIA_COLUMNS)
    known = set(place_ids) | SITE_PHOTO_IDS
    for line, row in rows:
        if not is_example(row):
            errors += [f"{Path(path).name} line {line}: {e}" for e in media_row_errors(row, known)]
    return errors


def validate_stories(path, place_ids):
    """Errors in place_stories.csv. Example rows are skipped; one story row per place."""
    rows, errors = read_rows(path, STORY_COLUMNS)
    seen = set()
    for line, row in rows:
        if is_example(row):
            continue
        errors += [f"{Path(path).name} line {line}: {e}" for e in story_row_errors(row, place_ids)]
        if row["place_id"] in seen:
            errors.append(f"{Path(path).name} line {line}: second story row for '{row['place_id']}'")
        seen.add(row["place_id"])
    return errors


def validate_chapter_media(path, chapter_ids, media_path=MEDIA_PATH, media_dir=MEDIA_DIR):
    """Errors in story_chapter_media.csv: known chapter, a place_media row for the place, the file on disk."""
    rows, errors = read_rows(path, CHAPTER_MEDIA_COLUMNS)
    photos, seen, name = first_photos(media_path), set(), Path(path).name
    check_files = Path(media_dir).is_dir()
    for line, row in rows:
        problems = mapping_row_errors(row)
        if row["chapter_id"] and row["chapter_id"] not in chapter_ids:
            problems.append(f"unknown chapter_id '{row['chapter_id']}'")
        photo = photos.get(row["place_id"])
        if row["place_id"] and photo is None:
            problems.append(f"no place_media.csv row for '{row['place_id']}'")
        elif photo and check_files and not photo["file"].startswith(("http://", "https://")) \
                and not (Path(media_dir) / photo["file"]).is_file():
            problems.append(f"photo file '{photo['file']}' not found in frontend/public/media")
        if (row["chapter_id"], row["place_id"]) in seen:
            problems.append(f"second row for '{row['chapter_id']}', '{row['place_id']}'")
        seen.add((row["chapter_id"], row["place_id"]))
        errors += [f"{name} line {line}: {e}" for e in problems]
    return errors


def main(path=DEFAULT_PATH, media_path=MEDIA_PATH, stories_path=STORIES_PATH, chapter_media_path=CHAPTER_MEDIA_PATH):
    with open(path, encoding="utf-8") as f:
        places = json.load(f)
    errors, warnings = validate_places(places)
    ids = {p.get("id") for p in places}
    errors += validate_media(media_path, ids) + validate_stories(stories_path, ids)
    chapter_ids = {c["chapter_id"] for c in StoryChapters(CHAPTERS_PATH).list()}
    errors += validate_chapter_media(chapter_media_path, chapter_ids, media_path)
    print(f"Checked {len(places)} places, {Path(media_path).name}, {Path(stories_path).name}"
          f" and {Path(chapter_media_path).name}.")
    for w in warnings:
        print(f" warning: {w}")
    if errors:
        print(f"{len(errors)} problem(s):")
        for e in errors:
            print(f" - {e}")
        return 1
    print("All good.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else DEFAULT_PATH))

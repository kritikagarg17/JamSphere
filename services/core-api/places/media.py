"""Photos and stories for places, kept in two CSV files so nobody edits places.json by hand.

data/place_media.csv:   place_id, file, caption, credit, license, source_url
data/place_stories.csv: place_id, history, culture, food_notes, source_url, source_note

Rows whose place_id starts with "example-" are templates and are always skipped.
A row that fails its checks is never served (validate_places.py reports it in CI).
"""
import csv
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
MEDIA_PATH = DATA / "place_media.csv"
STORIES_PATH = DATA / "place_stories.csv"

MEDIA_COLUMNS = ["place_id", "file", "caption", "credit", "license", "source_url"]
STORY_COLUMNS = ["place_id", "history", "culture", "food_notes", "source_url", "source_note"]
STORY_TEXT = ("history", "culture", "food_notes")
EXAMPLE_PREFIX = "example-"
# Site-level photos (not tied to a place) allowed in place_media.csv. Never attached to a place in the API.
SITE_PHOTO_IDS = {"jamshedpur-hero", "jamshedpur-city-view", "jamshedpur-sunset"}


def read_rows(path, columns):
    """Rows as dicts of stripped strings, with their CSV line number. Missing file means no rows."""
    path = Path(path)
    if not path.exists():
        return [], []
    with open(path, encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        header_errors = [f"{path.name}: missing column '{c}'" for c in columns if c not in (reader.fieldnames or [])]
        rows = [
            (reader.line_num, {c: (row.get(c) or "").strip() for c in columns})
            for row in reader
            if any((v or "").strip() for v in row.values() if isinstance(v, str))
        ]
    return rows, header_errors


def is_example(row) -> bool:
    return row["place_id"].startswith(EXAMPLE_PREFIX)


def _is_url(value: str) -> bool:
    return value.startswith(("https://", "http://"))


def media_row_errors(row, place_ids=None) -> list[str]:
    """Problems with a photo row. place_ids=None skips the unknown-place check."""
    errors = []
    if not row["place_id"]:
        errors.append("missing place_id")
    elif place_ids is not None and row["place_id"] not in place_ids:
        errors.append(f"unknown place_id '{row['place_id']}'")
    for field in ("file", "credit", "license"):
        if not row[field]:
            errors.append(f"missing {field}")
    if row["source_url"] and not _is_url(row["source_url"]):
        errors.append("source_url must start with http:// or https://")
    return errors


def story_row_errors(row, place_ids=None) -> list[str]:
    """Problems with a story row. place_ids=None skips the unknown-place check."""
    errors = []
    if not row["place_id"]:
        errors.append("missing place_id")
    elif place_ids is not None and row["place_id"] not in place_ids:
        errors.append(f"unknown place_id '{row['place_id']}'")
    if not row["source_url"]:
        errors.append("missing source_url")
    elif not _is_url(row["source_url"]):
        errors.append("source_url must start with http:// or https://")
    if not row["source_note"]:
        errors.append("missing source_note")
    if not any(row[f] for f in STORY_TEXT):
        errors.append("no history, culture or food_notes text")
    return errors


def _or_none(value):
    return value or None


class PlaceMedia:
    """Loads both CSVs and adds photos[] and story{} to place dicts. Files are re-read when they change."""

    def __init__(self, media_path=MEDIA_PATH, stories_path=STORIES_PATH):
        self.media_path, self.stories_path = Path(media_path), Path(stories_path)
        self._stamp = None
        self._photos, self._stories, self._site = {}, {}, []

    def _mtime(self, path):
        return path.stat().st_mtime_ns if path.exists() else None

    def _load(self):
        stamp = (self._mtime(self.media_path), self._mtime(self.stories_path))
        if stamp == self._stamp:
            return
        photos, stories, site = {}, {}, []
        for _, row in read_rows(self.media_path, MEDIA_COLUMNS)[0]:
            if is_example(row) or media_row_errors(row):
                continue
            photo = {
                "file": row["file"], "caption": _or_none(row["caption"]), "credit": row["credit"],
                "license": row["license"], "source_url": _or_none(row["source_url"]),
            }
            if row["place_id"] in SITE_PHOTO_IDS:
                site.append({"id": row["place_id"], **photo})
            else:
                photos.setdefault(row["place_id"], []).append(photo)
        for _, row in read_rows(self.stories_path, STORY_COLUMNS)[0]:
            if is_example(row) or story_row_errors(row) or row["place_id"] in stories:
                continue
            stories[row["place_id"]] = {c: _or_none(row[c]) for c in STORY_COLUMNS if c != "place_id"}
        self._photos, self._stories, self._site, self._stamp = photos, stories, site, stamp

    def enrich(self, places: list[dict]) -> list[dict]:
        """Copies of places with photos (list, maybe empty) and story (dict or None)."""
        self._load()
        return [
            {**p, "photos": list(self._photos.get(p.get("id"), [])), "story": self._stories.get(p.get("id"))}
            for p in places
        ]

    def site_photos(self) -> list[dict]:
        """Site-level photos (SITE_PHOTO_IDS rows), in CSV order, each with its id. Never tied to a place."""
        self._load()
        return [dict(p) for p in self._site]

"""Loads data/story_chapters.csv: chapter_id, title, history, culture, food_notes, source_url, source_note.

Empty text cells become null. A row without chapter_id, title, an http(s) source_url or a source_note
is never served. The file is re-read when it changes.
"""
from pathlib import Path

from places.media import DATA, read_rows

CHAPTERS_PATH = DATA / "story_chapters.csv"
COLUMNS = ["chapter_id", "title", "history", "culture", "food_notes", "source_url", "source_note"]
REQUIRED = ("chapter_id", "title", "source_url", "source_note")


def row_errors(row) -> list[str]:
    errors = [f"missing {c}" for c in REQUIRED if not row[c]]
    if row["source_url"] and not row["source_url"].startswith(("https://", "http://")):
        errors.append("source_url must start with http:// or https://")
    return errors


class StoryChapters:
    def __init__(self, path=CHAPTERS_PATH):
        self.path = Path(path)
        self._stamp, self._chapters = None, []

    def _load(self):
        stamp = self.path.stat().st_mtime_ns if self.path.exists() else None
        if stamp == self._stamp:
            return
        chapters, seen = [], set()
        for _, row in read_rows(self.path, COLUMNS)[0]:
            if row_errors(row) or row["chapter_id"] in seen:
                continue
            seen.add(row["chapter_id"])
            chapters.append({c: row[c] or None for c in COLUMNS})
        self._chapters, self._stamp = chapters, stamp

    def list(self) -> list[dict]:
        self._load()
        return [dict(c) for c in self._chapters]

    def get(self, chapter_id: str):
        return next((c for c in self.list() if c["chapter_id"] == chapter_id), None)

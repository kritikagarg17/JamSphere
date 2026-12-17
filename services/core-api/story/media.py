"""Chapter photos: data/story_chapter_media.csv (chapter_id, place_id, order) joined with data/place_media.csv.

The mapping holds ids only. Caption, credit, licence and source come from place_media.csv, so that file stays
the one source of truth. A mapped place_id with no valid place_media row is still listed, with photo null, so
the page draws the chapter's sketch for that frame. Both files are re-read when they change.
"""
from pathlib import Path

from places.media import DATA, MEDIA_COLUMNS, MEDIA_PATH, is_example, media_row_errors, read_rows

CHAPTER_MEDIA_PATH = DATA / "story_chapter_media.csv"
CHAPTER_MEDIA_COLUMNS = ["chapter_id", "place_id", "order"]


def mapping_row_errors(row) -> list[str]:
    errors = [f"missing {c}" for c in CHAPTER_MEDIA_COLUMNS if not row[c]]
    if row["order"] and not row["order"].isdigit():
        errors.append("order must be a whole number")
    return errors


def first_photos(media_path=MEDIA_PATH) -> dict:
    """place_id -> its first valid place_media row (a place with several photos uses the first)."""
    photos = {}
    for _, row in read_rows(media_path, MEDIA_COLUMNS)[0]:
        if is_example(row) or media_row_errors(row) or row["place_id"] in photos:
            continue
        photos[row["place_id"]] = {
            "file": row["file"], "caption": row["caption"] or None, "credit": row["credit"],
            "license": row["license"], "source_url": row["source_url"] or None,
        }
    return photos


class StoryMedia:
    def __init__(self, path=CHAPTER_MEDIA_PATH, media_path=MEDIA_PATH):
        self.path, self.media_path = Path(path), Path(media_path)
        self._stamp, self._by_chapter = None, {}

    @staticmethod
    def _mtime(path):
        return path.stat().st_mtime_ns if path.exists() else None

    def _load(self):
        stamp = (self._mtime(self.path), self._mtime(self.media_path))
        if stamp == self._stamp:
            return
        photos, by_chapter, seen = first_photos(self.media_path), {}, set()
        for _, row in read_rows(self.path, CHAPTER_MEDIA_COLUMNS)[0]:
            key = (row["chapter_id"], row["place_id"])
            if mapping_row_errors(row) or key in seen:
                continue
            seen.add(key)
            by_chapter.setdefault(row["chapter_id"], []).append(
                {"place_id": row["place_id"], "order": int(row["order"]), "photo": photos.get(row["place_id"])}
            )
        for frames in by_chapter.values():
            frames.sort(key=lambda f: f["order"])
        self._by_chapter, self._stamp = by_chapter, stamp

    def for_chapter(self, chapter_id: str) -> list[dict]:
        """Frames for a chapter in order: {place_id, order, photo}. photo is None when place_media has no row."""
        self._load()
        return [{**f, "photo": dict(f["photo"]) if f["photo"] else None} for f in self._by_chapter.get(chapter_id, [])]

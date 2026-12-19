"""Loads and checks data/local_notes.csv, the only source the Ask chat answers from.

Columns: id, topic, note, source_url, date_checked, can_change. source_url holds one or more https links
joined by " | ". A bad file raises NotesError: tests load the real file, so it fails CI before it can deploy.
"""
import csv
import re
from dataclasses import dataclass
from datetime import date
from urllib.parse import urlsplit

from . import config

COLUMNS = ["id", "topic", "note", "source_url", "date_checked", "can_change"]
_ID = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
_TOPIC = re.compile(r"^[a-z][a-z_]{0,39}$")


class NotesError(ValueError):
    pass


@dataclass(frozen=True)
class Note:
    id: str
    topic: str
    text: str
    sources: tuple
    date_checked: date
    can_change: bool

    @property
    def checked_label(self):
        """For example "19 Dec 2026"."""
        return f"{self.date_checked.day} {self.date_checked.strftime('%b %Y')}"


def _sources(raw):
    links = [s.strip() for s in (raw or "").split("|")]
    if not links or any(not s for s in links):
        return None
    for s in links:
        parts = urlsplit(s)
        if parts.scheme != "https" or not parts.netloc or any(c.isspace() for c in s):
            return None
    return tuple(links)


def validate_rows(rows):
    """Problems as strings; empty when the rows are usable."""
    problems, seen = [], set()
    for n, row in enumerate(rows, start=2):
        rid = (row.get("id") or "").strip()
        where = f"line {n} ({rid or 'no id'})"
        if not _ID.match(rid):
            problems.append(f"{where}: id must be lower-case letters, digits, - or _")
        elif rid in seen:
            problems.append(f"{where}: duplicate id")
        seen.add(rid)
        if not _TOPIC.match((row.get("topic") or "").strip()):
            problems.append(f"{where}: topic must be lower-case words joined by _")
        note = (row.get("note") or "").strip()
        if not note:
            problems.append(f"{where}: note is empty")
        elif len(note) > config.MAX_NOTE:
            problems.append(f"{where}: note is longer than {config.MAX_NOTE} characters")
        if _sources(row.get("source_url")) is None:
            problems.append(f"{where}: source_url must be one or more https links joined by |")
        try:
            date.fromisoformat((row.get("date_checked") or "").strip())
        except ValueError:
            problems.append(f"{where}: date_checked must be YYYY-MM-DD")
        if (row.get("can_change") or "").strip() not in ("yes", "no"):
            problems.append(f"{where}: can_change must be yes or no")
    if not rows:
        problems.append("no notes")
    return problems


def load_notes(path=None):
    """[Note] in file order. Raises NotesError on a missing column or any bad row."""
    path = path or config.NOTES_PATH
    # utf-8-sig: a spreadsheet app may save the file with a byte-order mark.
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != COLUMNS:
            raise NotesError(f"{path.name if hasattr(path, 'name') else path}: columns must be {', '.join(COLUMNS)}")
        rows = list(reader)
    problems = validate_rows(rows)
    if problems:
        raise NotesError("; ".join(problems[:10]))
    return [Note(r["id"].strip(), r["topic"].strip(), r["note"].strip(), _sources(r["source_url"]),
                 date.fromisoformat(r["date_checked"].strip()), r["can_change"].strip() == "yes") for r in rows]

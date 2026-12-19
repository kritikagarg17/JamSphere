"""Loads data/query_synonyms.csv (columns word, language, maps_to, status) into a phrase lookup.

Only status=active rows are used; to_confirm rows wait for a human check and are never loaded.
maps_to is one target or several joined by |, each one of:
  interest:<id from ranking.INTERESTS>   category:<food|heritage|nature|family|adventure>
  group:<kids|seniors|couple|friends|solo>   time:<window in windows.py>   date:<today|tomorrow|day_after_tomorrow>
  day:<0-6, 0 = Monday>   fee:0   fee_word   num:<n>   unit:<hours|days|clock|am|pm|inr>
  neg:<forward|backward>   join   break   mark:<start|end>   filler
"""
import csv
from pathlib import Path

from ranking import INTERESTS

from .normalize import norm_tokens
from .windows import TIME_WINDOWS

DEFAULT_PATH = Path(__file__).resolve().parent.parent / "data" / "query_synonyms.csv"
LANGUAGES = {"en", "hi", "hinglish"}
STATUSES = {"active", "to_confirm"}
CATEGORIES = {"food", "heritage", "nature", "family", "adventure"}
GROUPS = {"kids", "seniors", "couple", "friends", "solo"}
INTEREST_IDS = {i for i, _ in INTERESTS}
MAX_PHRASE = 4


class LexiconError(ValueError):
    pass


def _valid_target(target):
    kind, _, arg = target.partition(":")
    if kind in ("fee_word", "join", "break", "filler"):
        return not arg
    checks = {
        "interest": lambda a: a in INTEREST_IDS,
        "category": lambda a: a in CATEGORIES,
        "group": lambda a: a in GROUPS,
        "time": lambda a: a in TIME_WINDOWS,
        "date": lambda a: a in ("today", "tomorrow", "day_after_tomorrow"),
        "day": lambda a: a in {str(i) for i in range(7)},
        "fee": lambda a: a == "0",
        "num": lambda a: a.isdigit() and 0 < int(a) <= 24,
        "unit": lambda a: a in ("hours", "days", "clock", "am", "pm", "inr"),
        "neg": lambda a: a in ("forward", "backward"),
        "mark": lambda a: a in ("start", "end"),
    }
    return kind in checks and checks[kind](arg)


def read_rows(path=DEFAULT_PATH):
    # utf-8-sig: spreadsheet apps (Excel) save CSV with a byte-order mark; it is not part of the first column name.
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != ["word", "language", "maps_to", "status"]:
            raise LexiconError(f"{path}: columns must be word, language, maps_to, status")
        return list(reader)


def validate_rows(rows):
    """Problems as strings; empty when the file is usable."""
    problems, seen = [], {}
    for n, row in enumerate(rows, start=2):
        word, lang, maps_to, status = (row.get(k) or "" for k in ("word", "language", "maps_to", "status"))
        where = f"line {n} ({word!r})"
        if lang not in LANGUAGES:
            problems.append(f"{where}: language must be one of {sorted(LANGUAGES)}")
        if status not in STATUSES:
            problems.append(f"{where}: status must be active or to_confirm")
        targets = maps_to.split("|")
        bad = [t for t in targets if not _valid_target(t)]
        if bad:
            problems.append(f"{where}: unknown maps_to {bad}")
        tokens = norm_tokens(word)
        if not tokens or any(kind == "brk" for kind, _ in tokens) or len(tokens) > MAX_PHRASE:
            problems.append(f"{where}: must be 1 to {MAX_PHRASE} words without punctuation")
            continue
        if status != "active":
            continue
        key = tuple(t for _, t in tokens)
        if key in seen and seen[key] != tuple(targets):
            problems.append(f"{where}: {' '.join(key)!r} already maps to {'|'.join(seen[key])}")
        seen[key] = tuple(targets)
    return problems


def load_lexicon(path=DEFAULT_PATH):
    """{phrase tokens: (targets, language)} for active rows. Raises LexiconError on a bad file."""
    rows = read_rows(path)
    problems = validate_rows(rows)
    if problems:
        raise LexiconError("; ".join(problems[:10]))
    out = {}
    for row in rows:
        if row["status"] == "active":
            key = tuple(t for _, t in norm_tokens(row["word"]))
            out[key] = (tuple(row["maps_to"].split("|")), row["language"])
    return out

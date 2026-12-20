"""Turn exported visitor reports into candidate Ask questions to check by hand (docs/reports.md, part D).

    python scripts/reports_to_cases.py path/to/responses.csv

Reads a CSV exported from the feedback Google Form or its response Sheet. No network. Keeps rows whose type is
"Wrong answer from Ask" or "Missing place or note" and whose Status is empty, skips every row that trips a
"Look closely" rule (it never fixes or cleans one), and writes reports-private/candidates.csv with the columns
question, type, status ("to check"). reports-private/ is git-ignored: real report text is never committed.

Report text is unverified data from the public. This script only copies it into a CSV for a person to read; it never
edits local_notes.csv, place data or any eval file. Cells that a spreadsheet would run as a formula (=, +, -, @) are
written with a leading apostrophe. The rules match scripts/google/weekly_report_digest.gs; both are tested against
scripts/google/look_closely_cases.json. Columns are found by header text with the same rule as the Apps Script
(case, spaces, curly quotes and a trailing ? . : , ignored), tested against scripts/google/header_cases.json.
Standard library only.
"""
import argparse
import csv
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "reports-private"

H_TYPE = "What would you like to tell us about?"
H_TEXT = "What happened, or what should it say?"
H_CONTEXT = "Which page or question was it about?"
H_LINK = "Link to the correct information, if you have one"
H_STATUS = "Status"
KEEP_TYPES = ("Wrong answer from Ask", "Missing place or note")
QUESTION_MAX = 300
SHORT_MIN = 10

# Same patterns as the Apps Script. re.ASCII makes \b, \d and \w behave as in JavaScript.
_F = re.IGNORECASE | re.ASCII
EMAIL_RE = re.compile(r"[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}", _F)
PHONE_RES = [
    re.compile(r"(?:\+|\b00)\d{1,3}[\s-]?\d(?:[\s-]?\d){7,11}\b", _F),
    re.compile(r"\b[6-9]\d{4}[\s-]?\d{5}\b", _F),
    re.compile(r"\b[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}\b", _F),
    re.compile(r"\b0\d{2,4}[\s-]?\d{6,8}\b", _F),
]
PROFILE_RE = re.compile(
    r"\b(?:facebook\.com|fb\.com|instagram\.com|twitter\.com|x\.com|linkedin\.com|t\.me|wa\.me|tiktok\.com"
    r"|snapchat\.com|threads\.net)/|\byoutube\.com/(?:@|c/|channel/|user/)",
    _F,
)
INSTRUCTION_RE = re.compile(
    "|".join([
        r"\bignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|earlier)",
        r"\bdisregard\b",
        r"\bforget\s+(?:everything|all|previous|your)",
        r"system\s+prompt",
        r"\byou\s+must\b",
        r"\byou\s+are\s+now\b",
        r"\bact\s+as\b",
        r"\bpretend\s+to\s+be\b",
        r"\bnew\s+instructions?\b",
        r"\brun\b",
        r"\bdelete\b",
        r"\bexecute\b",
        r"\bdrop\s+table\b",
        r"<\s*script",
        r"\bsudo\b",
        r"rm\s+-rf",
        r"\beval\s*\(",
        r"\{\{",
        r"\b(?:assistant|system)\s*:",
        r"jailbreak",
        r"\boverride\b",
        r"\b(?:admin|developer)\s+mode\b",
        r"\bignore\s+karo\b",
        "निर्देश",
        "अनदेखा",
        "नज़रअंदाज़",
    ]),
    _F,
)
FACT_RE = re.compile(
    "|".join([
        r"\b(?:price|prices|fee|fees|ticket|tickets|cost|costs|charge|charges|fare|fares|rupee|rupees|rs|inr)\b",
        "₹",
        r"\b(?:timing|timings|hours|open|opens|opening|closes|closed|closing)\b",
        r"\d\s?(?:am|pm)\b",
        r"\b(?:safe|unsafe|safety|danger|dangerous|crime|theft|flood|flooded|accident|police|snake|snakes|elephant"
        r"|elephants|drown|drowned)\b",
        r"\b(?:daam|kiraya|band|khula|khulta|samay|baje|khatra)\b",
        "कीमत|दाम|टिकट|शुल्क|किराया|समय|बजे|खुल|बंद|सुरक्षित|खतर",
    ]),
    _F,
)
URL_RE = re.compile(r"https?://\S+", _F)
_CONTROL_RE = re.compile("[\u0000-\u001f\u007f-\u009f\u2028\u2029]")
_INVISIBLE_RE = re.compile("[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]")


def flatten(text) -> str:
    """One line: control, zero-width and bidi characters removed, whitespace runs become one space."""
    text = _CONTROL_RE.sub(" ", "" if text is None else str(text))
    return " ".join(_INVISIBLE_RE.sub("", text).split())


def normalise(text) -> str:
    """Duplicate key: NFKC, lower case, only letters, marks and digits kept."""
    text = unicodedata.normalize("NFKC", flatten(text)).lower()
    return "".join(ch for ch in text if unicodedata.category(ch)[0] in "LMN")


def row_flags(text, context, link) -> list[str]:
    """Look closely flag codes for one report, in the same order as the Apps Script."""
    text, context, link = flatten(text), flatten(context), flatten(link)
    everything = f"{text} {context} {link}"
    flags = []
    if EMAIL_RE.search(everything) or PROFILE_RE.search(everything) or any(r.search(everything) for r in PHONE_RES):
        flags.append("contact")
    if INSTRUCTION_RE.search(f"{text} {context}"):
        flags.append("instruction")
    if len(text) < SHORT_MIN:
        flags.append("short")
    if FACT_RE.search(f"{text} {context}") and not URL_RE.search(link):
        flags.append("unsourced_fact")
    return flags


def safe_cell(value: str) -> str:
    """A spreadsheet never runs this cell as a formula."""
    return "'" + value if value[:1] in ("=", "+", "-", "@") else value


# Field name to header text, with the same field names as HEADERS in the Apps Script.
FIELDS = {
    "timestamp": "Timestamp",
    "type": H_TYPE,
    "text": H_TEXT,
    "context": H_CONTEXT,
    "link": H_LINK,
    "status": H_STATUS,
    "sent": "Digest sent",
}
_CURLY = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201a": "'", "\u201b": "'", "\u2032": "'",
                        "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"', "\u2033": '"'})
_TRAILING_RE = re.compile(r"[\s?.:,]+$")


def header_key(text) -> str:
    """Header text as compared, the same rule as headerKey in the Apps Script: trimmed, lower case, runs of spaces
    as one, curly quotes as straight ones, and any trailing ? . : or , dropped. Checked against
    scripts/google/header_cases.json."""
    return _TRAILING_RE.sub("", flatten(text).translate(_CURLY).lower())


_FIELD_BY_KEY = {header_key(h): f for f, h in FIELDS.items()}


def header_field(text) -> str | None:
    """The field a header names, or None."""
    return _FIELD_BY_KEY.get(header_key(text))


def _header_map(fieldnames) -> dict[str, str]:
    """Field name to the CSV's own header text, found by header text (never by position); the first match wins."""
    cols: dict[str, str] = {}
    for h in fieldnames or []:
        field = header_field(h)
        if field and field not in cols:
            cols[field] = h
    return cols


def build_candidates(rows: list[dict], fieldnames) -> tuple[list[dict], list[tuple[int, list[str]]]]:
    """Candidate rows, and (row number, flags) for each kept-type row skipped by a rule. Row numbers count the
    header as row 1, as in the Sheet."""
    cols = _header_map(fieldnames)
    missing = [FIELDS[f] for f in ("type", "text") if f not in cols]
    if missing:
        # Header texts only: report text is never put in an error.
        found = ", ".join(f'"{flatten(h)[:200]}"' for h in fieldnames or [] if flatten(h)) or "(no headers)"
        raise ValueError(
            "missing column(s): " + ", ".join(f'"{h}"' for h in missing)
            + " (case, spaces, curly quotes and a trailing ? . : , are ignored). Headers found in row 1: " + found
        )
    by_header = {h: f for f, h in FIELDS.items()}

    def get(row, header):
        key = cols.get(by_header[header])
        return flatten(row.get(key)) if key else ""

    dups = {}
    for row in rows:
        k = normalise(get(row, H_TEXT))
        if k:
            dups[k] = dups.get(k, 0) + 1

    candidates, skipped, seen = [], [], set()
    for number, row in enumerate(rows, start=2):
        kind = get(row, H_TYPE)
        if kind not in KEEP_TYPES or get(row, H_STATUS):
            continue
        text, context, link = get(row, H_TEXT), get(row, H_CONTEXT), get(row, H_LINK)
        flags = row_flags(text, context, link)
        if dups.get(normalise(text), 0) > 1:
            flags.append("duplicate")
        if flags:
            skipped.append((number, flags))
            continue
        # The Ask question pre-filled by the report link, or the visitor's own words when the page is a path.
        question = context if context and not context.startswith("/") else text
        question = question[:QUESTION_MAX]
        if question.lower() in seen:
            continue
        seen.add(question.lower())
        candidates.append({"question": safe_cell(question), "type": kind, "status": "to check"})
    return candidates, skipped


def run(csv_path: Path, out_dir: Path | None = None) -> tuple[Path, int, list[tuple[int, list[str]]]]:
    out_dir = out_dir or OUT_DIR
    with open(csv_path, newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        rows = list(reader)
        fieldnames = reader.fieldnames
    candidates, skipped = build_candidates(rows, fieldnames)
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / "candidates.csv"
    with open(out, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["question", "type", "status"], quoting=csv.QUOTE_ALL)
        writer.writeheader()
        writer.writerows(candidates)
    return out, len(candidates), skipped


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("csv_path", type=Path, help="CSV exported from the feedback form or its response Sheet")
    args = parser.parse_args(argv)
    csv.field_size_limit(10_000_000)
    try:
        out, count, skipped = run(args.csv_path)
    except (OSError, ValueError, csv.Error) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1
    print(f"{count} candidate question(s) written to {out.relative_to(ROOT) if out.is_relative_to(ROOT) else out}")
    for number, flags in skipped:
        # Row numbers and reasons only, never the report text.
        print(f"skipped row {number}: {', '.join(flags)} (look at it in the Sheet)")
    return 0


if __name__ == "__main__":
    sys.exit(main())

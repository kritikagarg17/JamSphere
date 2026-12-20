"""Every figure or record claim in a place description must have a source in the repo.

A figure is a number (year, size, height, distance, count, price, time) or a count or record word
("thousands", "decades", "oldest", "largest", "first", "best", ...). It passes when:
- it is a number that also appears in that place's row in data/place_stories.csv (each row has a source_url), or
- it is listed in ALLOWED below, with the local_notes.csv note that holds it, or with why it is not a claim.
"""
import csv
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from places.media import STORIES_PATH, STORY_COLUMNS, is_example, read_rows  # noqa: E402

DATA = Path(__file__).parent.parent / "data"
PLACES = json.loads((DATA / "places.json").read_text(encoding="utf-8"))
NOTES = {r["id"]: r["note"] for r in csv.DictReader(open(DATA / "local_notes.csv", encoding="utf-8"))}

NUMBER = re.compile(r"\d[\d,]*(?:\.\d+)?")
WORDS = (
    r"one|two|three|four|five|six|seven|eight|nine|ten|dozens?|hundreds?|thousands?|lakhs?|crores?"
    r"|decades?|century|centuries|generations?|ancient|largest|biggest|oldest|first|highest|tallest|longest"
    r"|best|premier|finest|most|world-class|record|top-ranked|highest-rated|best-known|trendiest"
)
WORD = re.compile(rf"\b(?:{WORDS})\b", re.I)
# Road names (NH-33) and "one of" (not a count) are not figures.
NOT_FIGURE = re.compile(r"\bNH-\d+|\bone of\b", re.I)

# (place id, figure as written) -> ("note", note id) when a local note holds it, or ("why", reason) when it is no claim.
ALLOWED = {
    ("jubilee-park", "3"): ("note", "n07"),  # Founder's Day, 3 March
    ("founder-s-statue-jamsetji-tata-statue", "3"): ("note", "n07"),
    ("dalma-wildlife-sanctuary-hilltop-shiva-temple", "3,000"): ("note", "n09"),
    ("pardih-kali-mandir-prachin-kali-mandir", "first"): ("why", "'first stop' on a journey, not a record"),
    ("gopal-dosa-manohar-chaat", "two"): ("why", "the entry covers two stalls"),
    ("gopal-dosa-manohar-chaat", "first"): ("why", "'flavor-first', a style, not a record"),
    ("dimna-lake-boating-water-sports-zone", "best"): ("why", "'Best enjoyed on winter mornings' is advice, not a ranking"),
    # Open: no source in the repo. Owner to decide the wording; then remove this entry.
    ("surya-mandir-sun-temple", "thousands"): ("why", "OPEN: unsourced crowd count, awaiting owner decision"),
}


def stories():
    rows, _ = read_rows(STORIES_PATH, STORY_COLUMNS)
    out = {}
    for _, r in rows:
        if not is_example(r):
            out[r["place_id"]] = out.get(r["place_id"], "") + " " + r["history"] + " " + r["culture"]
    return out


def figures(text):
    text = NOT_FIGURE.sub(" ", text)
    return [m.group(0) for m in NUMBER.finditer(text)] + [m.group(0).lower() for m in WORD.finditer(text)]


def unsourced(places, story_text):
    bad, used = [], set()
    for p in places:
        story = story_text.get(p["id"], "")
        for fig in figures(p["description"]):
            key = (p["id"], fig)
            if key in ALLOWED:
                used.add(key)
            elif not (fig[0].isdigit() and re.search(rf"(?<![\d,]){re.escape(fig)}(?!,?\d)", story)):
                bad.append(key)
    return bad, used


def test_no_description_figure_without_a_source():
    bad, _ = unsourced(PLACES, stories())
    assert not bad, f"Figures with no source (add a place_stories.csv row or an ALLOWED entry): {bad}"


def test_allowlist_notes_hold_the_figure_and_entries_are_in_use():
    _, used = unsourced(PLACES, stories())
    assert set(ALLOWED) == used, f"Stale ALLOWED entries: {set(ALLOWED) - used}"
    for (pid, fig), (kind, ref) in ALLOWED.items():
        if kind == "note":
            assert fig.replace(",", "") in NOTES[ref].replace(",", ""), f"{pid}: note {ref} does not contain {fig!r}"


def test_detector_catches_new_unsourced_figures():
    place = {"id": "test-place", "description": "A 40-acre lake, the oldest in town, built in 1916. Near NH-33."}
    bad, _ = unsourced([place], {"test-place": "Built in 1916."})
    assert bad == [("test-place", "40"), ("test-place", "oldest")]

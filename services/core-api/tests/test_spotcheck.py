import csv
import json
import sys
from pathlib import Path
from urllib.parse import unquote_plus

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
import spotcheck_export  # noqa: E402
import spotcheck_import  # noqa: E402
from spotcheck_common import COLUMNS, parse_hours_cell  # noqa: E402

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


# Fictional fixtures used only for tests. Not real place data.
def make_place(pid, category, iconic=False, access="regular", hours=None):
    return {
        "id": pid, "source_id": pid.upper(), "name": f"Place {pid}", "category": [category],
        "tags": ["x"], "description": "Fixture.", "lat": 22.8, "lng": 86.2, "area": "Test Area",
        "opening_hours": hours if hours is not None else {d: ["06:00-12:00", "16:00-20:00"] for d in DAYS},
        "access": access, "avg_visit_minutes": 60, "entry_fee_inr": 10, "best_season": ["jan"],
        "kid_friendly": True, "senior_friendly": True, "iconic": iconic,
        "last_verified": "2026-01-01", "verified_source": "old source", "verification": "unverified",
    }


@pytest.fixture
def places_file(tmp_path):
    places = [
        make_place("food-a", "food"),
        make_place("nature-a", "nature", iconic=True),
        make_place("heritage-a", "heritage"),
        make_place("heritage-icon", "heritage", iconic=True,
                   hours={**{d: ["09:00-17:00"] for d in DAYS}, "sun": []}),
        make_place("event-a", "family", access="event_based", hours={d: [] for d in DAYS}),
    ]
    path = tmp_path / "places.json"
    path.write_text(json.dumps(places, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return path


def export_rows(places_file, tmp_path, limit=30):
    out = tmp_path / "spotcheck.csv"
    spotcheck_export.main(["--places", str(places_file), "--out", str(out), "--limit", str(limit)])
    with open(out, encoding="utf-8-sig", newline="") as f:
        return out, list(csv.DictReader(f))


def write_csv(path, rows):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=COLUMNS)
        writer.writeheader()
        writer.writerows(rows)


def load(path):
    return {p["id"]: p for p in json.loads(Path(path).read_text(encoding="utf-8"))}


# --- export ---

def test_export_has_bom_columns_and_order(places_file, tmp_path):
    out, rows = export_rows(places_file, tmp_path)
    assert out.read_bytes().startswith(b"\xef\xbb\xbf")
    assert list(rows[0].keys()) == COLUMNS
    assert [r["id"] for r in rows] == ["heritage-icon", "nature-a", "event-a", "food-a", "heritage-a"]


def test_export_limit(places_file, tmp_path):
    _, rows = export_rows(places_file, tmp_path, limit=2)
    assert [r["id"] for r in rows] == ["heritage-icon", "nature-a"]


def test_export_cells(places_file, tmp_path):
    _, rows = export_rows(places_file, tmp_path)
    by_id = {r["id"]: r for r in rows}
    icon = by_id["heritage-icon"]
    assert icon["mon"] == "09:00-17:00" and icon["sun"] == "closed"
    assert by_id["food-a"]["tue"] == "06:00-12:00, 16:00-20:00"
    assert all(by_id["event-a"][d] == "n/a" for d in DAYS)
    assert unquote_plus(icon["maps_link"].split("query=")[1]) == "Place heritage-icon Jamshedpur"
    assert icon["maps_link"].startswith("https://www.google.com/maps/search/")
    assert icon["checked"] == icon["my_source"] == icon["my_notes"] == ""


# --- import ---

def test_round_trip_changed_cell_and_blank_cell(places_file, tmp_path):
    out, rows = export_rows(places_file, tmp_path)
    for r in rows:
        if r["id"] == "food-a":
            r.update(checked="yes", mon="07:00-11:00", entry_fee_inr="", lat="22.81")
        if r["id"] == "nature-a":
            r.update(checked="Yes", my_source="visited")
    write_csv(out, rows)
    before = load(places_file)

    assert spotcheck_import.main([str(out), "--places", str(places_file)]) == 0
    after = load(places_file)
    food = after["food-a"]
    assert food["opening_hours"]["mon"] == ["07:00-11:00"]
    assert food["opening_hours"]["tue"] == before["food-a"]["opening_hours"]["tue"]
    assert food["entry_fee_inr"] == 10  # blank cell kept existing value
    assert food["lat"] == 22.81
    assert food["verification"] == "spot-checked"
    assert food["verified_source"] == "Google Maps listing"
    assert food["last_verified"] == spotcheck_import.today_ist()
    assert after["nature-a"]["verified_source"] == "visited"
    assert after["heritage-a"] == before["heritage-a"]  # not checked, untouched
    assert (tmp_path / "places.json.bak").read_text(encoding="utf-8") == json.dumps(
        list(before.values()), indent=2, ensure_ascii=False) + "\n"


def test_unchanged_round_trip_only_updates_verification(places_file, tmp_path):
    out, rows = export_rows(places_file, tmp_path)
    for r in rows:
        r["checked"] = "yes"
    write_csv(out, rows)
    before = load(places_file)
    _, summary = spotcheck_import.run(out, places_file, today="2026-12-16")
    assert all(changes == [] for _, changes in summary)
    after = load(places_file)
    for pid, p in after.items():
        assert {k: v for k, v in p.items() if k not in ("verification", "verified_source", "last_verified")} == \
               {k: v for k, v in before[pid].items() if k not in ("verification", "verified_source", "last_verified")}
    assert after["event-a"]["opening_hours"] == before["event-a"]["opening_hours"]


def refused(places_file, tmp_path, **cells):
    out, rows = export_rows(places_file, tmp_path)
    target = cells.pop("id", "food-a")
    for r in rows:
        if r["id"] == target:
            r.update(checked="yes", **cells)
    write_csv(out, rows)
    original = places_file.read_bytes()
    assert spotcheck_import.main([str(out), "--places", str(places_file)]) == 1
    assert places_file.read_bytes() == original
    assert not (tmp_path / "places.json.bak").exists()


@pytest.mark.parametrize("bad", ["25:00-26:00", "6-12", "12:00-09:00", "06:00-12:00; 16:00-20:00", "open"])
def test_bad_time_refuses(places_file, tmp_path, bad):
    refused(places_file, tmp_path, wed=bad)


def test_bad_number_refuses(places_file, tmp_path):
    refused(places_file, tmp_path, entry_fee_inr="free")


def test_hours_on_event_based_place_refuses(places_file, tmp_path):
    refused(places_file, tmp_path, id="event-a", mon="10:00-18:00")


def test_unknown_id_refuses(places_file, tmp_path):
    out, rows = export_rows(places_file, tmp_path)
    rows[0].update(id="no-such-place", checked="yes")
    write_csv(out, rows)
    with pytest.raises(spotcheck_import.ImportRefused):
        spotcheck_import.run(out, places_file)


def test_validation_failure_refuses(places_file, tmp_path):
    # A problem the CSV parser cannot see (empty category) must still block the write.
    data = json.loads(places_file.read_text(encoding="utf-8"))
    data[0]["category"] = []
    places_file.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    out, rows = export_rows(places_file, tmp_path)
    rows[0]["checked"] = "yes"
    write_csv(out, rows)
    with pytest.raises(spotcheck_import.ImportRefused, match="validate_places"):
        spotcheck_import.run(out, places_file)
    assert not (tmp_path / "places.json.bak").exists()


def test_parse_hours_cell():
    assert parse_hours_cell(" closed ") == []
    assert parse_hours_cell("06:00-12:00,16:00 - 20:00") == ["06:00-12:00", "16:00-20:00"]

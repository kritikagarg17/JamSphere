import copy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from validate_places import validate_places  # noqa: E402

# Fictional fixture used only for tests. Not real place data.
VALID = {
    "id": "test-place",
    "name": "Test Place",
    "category": ["nature"],
    "tags": ["walk"],
    "description": "A fixture.",
    "lat": 22.8,
    "lng": 86.2,
    "area": "Nowhere",
    "opening_hours": {d: ["06:00-20:00"] for d in ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]},
    "avg_visit_minutes": 60,
    "entry_fee_inr": 0,
    "best_season": ["dec"],
    "kid_friendly": True,
    "senior_friendly": True,
    "last_verified": "2026-01-01",
    "verified_source": "test",
}


def make(**overrides):
    p = copy.deepcopy(VALID)
    p.update(overrides)
    return p


def test_valid_place_passes():
    errors, warnings = validate_places([make()])
    assert errors == [] and warnings == []


def test_empty_list_passes():
    assert validate_places([]) == ([], [])


def test_missing_field_is_error():
    p = make()
    del p["area"]
    errors, _ = validate_places([p])
    assert any("missing 'area'" in e for e in errors)


def test_bad_time_format_is_error():
    p = make()
    p["opening_hours"]["mon"] = ["6am-8pm"]
    errors, _ = validate_places([p])
    assert any("bad time format" in e for e in errors)


def test_duplicate_id_is_error():
    errors, _ = validate_places([make(), make()])
    assert any("duplicate id" in e for e in errors)


def test_bad_date_is_error():
    errors, _ = validate_places([make(last_verified="16/12/2026")])
    assert any("last_verified" in e for e in errors)


def test_zero_visit_minutes_is_error():
    errors, _ = validate_places([make(avg_visit_minutes=0)])
    assert any("avg_visit_minutes" in e for e in errors)


def test_bad_verification_level_is_error():
    errors, _ = validate_places([make(verification="trust-me")])
    assert any("verification" in e for e in errors)


def test_far_coordinates_are_warning_not_error():
    errors, warnings = validate_places([make(lat=28.6, lng=77.2)])
    assert errors == []
    assert any("outside the expected area" in w for w in warnings)

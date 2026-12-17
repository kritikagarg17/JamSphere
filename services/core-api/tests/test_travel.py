"""S2-3: zone travel matrix, area-to-zone map and /api/travel, /api/zones."""
import csv
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from travel import (  # noqa: E402
    AreaZoneMapError, TravelMatrixError, config, load_area_zone_map, load_travel_matrix,
    parse_fare_text, unmapped_places,
)
from travel.loader import COLUMNS  # noqa: E402

MATRIX = load_travel_matrix()
HEADER = list(COLUMNS.values())


def good_row(a="Alpha", b="Beta", **over):
    row = {
        "From Zone": a, "To Zone": b, "Approx Distance (km)": "4.1",
        "Approx Travel Time Low (min)": "10", "Approx Travel Time High (min)": "18",
        "Distance & Time Source": "test", "Shared Auto Fare (INR)": "₹20–₹25",
        "Reserved Auto Fare (INR)": "Not available", "One-Way Cab Fare Low (INR)": "150",
        "One-Way Cab Fare High (INR)": "250", "Round-Trip Package w/ Waiting Low (INR)": "",
        "Round-Trip Package w/ Waiting High (INR)": "", "Cab Recommended": "No",
        "Practical Notes": "", "Verification": "sourced", "Fare Source": "x",
        "Fare Source Published Date": "",
    }
    row.update(over)
    return row


def write_matrix(tmp_path, rows, header=HEADER):
    path = tmp_path / "m.csv"
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=header, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    return path


@pytest.fixture
def client():
    return create_app().test_client()


# --- loader on the real file ---------------------------------------------------------

def test_real_matrix_has_12_zones_and_66_pairs():
    assert len(MATRIX.zones) == 12
    assert len(MATRIX._pairs) == 66


def test_symmetric_for_every_pair():
    for a in MATRIX.zones:
        for b in MATRIX.zones:
            if a == b:
                continue
            ab, ba = MATRIX.get(a, b), MATRIX.get(b, a)
            assert (ab["from_zone"], ab["to_zone"]) == (a, b)
            strip = lambda e: {k: v for k, v in e.items() if k not in ("from_zone", "to_zone")}  # noqa: E731
            assert strip(ab) == strip(ba)


def test_every_entry_has_verification_and_approx_note():
    for a in MATRIX.zones:
        for b in MATRIX.zones:
            e = MATRIX.get(a, b)
            assert e["verification"] in {"sourced", "estimated"}
            assert "approximate" in e["note"].lower()


def test_numbers_are_numbers():
    e = MATRIX.get("Tatanagar Station", "Bistupur & Northern Town")
    assert e["minutes"] == {"low": 10, "high": 18}
    assert e["distance_km"] == 4.1
    assert e["fares_inr"]["shared_auto"] == {"low": 20, "high": 25, "note": None}
    assert e["fares_inr"]["cab_one_way"] == {"low": 150, "high": 250}
    assert e["fares_inr"]["round_trip_package"] == {"low": None, "high": None}


# --- fare parsing and nulls ----------------------------------------------------------

@pytest.mark.parametrize("text", ["Not available", "Not direct", "Not direct (train or cab)",
                                  "Not recommended (book cab)", "Not available (take train or cab)"])
def test_unavailable_fares_become_null(text):
    fare = parse_fare_text(text)
    assert fare["low"] is None and fare["high"] is None
    assert fare["note"] == text


def test_real_matrix_contains_null_fares():
    nulls = [e for a in MATRIX.zones for b in MATRIX.zones if a < b
             for e in [MATRIX.get(a, b)] if e["fares_inr"]["shared_auto"]["low"] is None]
    assert nulls, "expected some Not available / Not direct shared auto fares"


@pytest.mark.parametrize("text,expected", [
    ("₹15", {"low": 15, "high": 15, "note": None}),
    ("₹15–₹25", {"low": 15, "high": 25, "note": None}),
    ("₹25 (via Sakchi)", {"low": 25, "high": 25, "note": "via Sakchi"}),
    ("₹20–₹30 (1 transfer via Sakchi/Bistupur)", {"low": 20, "high": 30, "note": "1 transfer via Sakchi/Bistupur"}),
])
def test_fare_text_parsing(text, expected):
    assert parse_fare_text(text) == expected


# --- malformed rows ------------------------------------------------------------------

@pytest.mark.parametrize("over,needle", [
    ({"Approx Travel Time Low (min)": "ten"}, "not a number"),
    ({"Approx Travel Time Low (min)": "30"}, "greater than high"),
    ({"One-Way Cab Fare High (INR)": ""}, "required"),
    ({"Round-Trip Package w/ Waiting Low (INR)": "900"}, "both be set"),
    ({"Shared Auto Fare (INR)": "about 20 rupees"}, "cannot read fare"),
    ({"Shared Auto Fare (INR)": "₹30–₹20"}, "greater than high"),
    ({"Verification": "visited"}, "sourced or estimated"),
    ({"Cab Recommended": "maybe"}, "Yes, No or Recommended"),
    ({"To Zone": "Alpha"}, "same"),
    ({"Approx Distance (km)": "-3"}, "negative"),
])
def test_malformed_row_rejected_with_clear_error(tmp_path, over, needle):
    path = write_matrix(tmp_path, [good_row(**over)])
    with pytest.raises(TravelMatrixError, match="line 2") as e:
        load_travel_matrix(path)
    assert needle in str(e.value)


def test_duplicate_pair_rejected(tmp_path):
    path = write_matrix(tmp_path, [good_row(), good_row("Beta", "Alpha")])
    with pytest.raises(TravelMatrixError, match="line 3.*twice"):
        load_travel_matrix(path)


def test_missing_column_rejected(tmp_path):
    path = write_matrix(tmp_path, [good_row()], header=HEADER[:-1])
    with pytest.raises(TravelMatrixError, match="Fare Source Published Date"):
        load_travel_matrix(path)


def test_missing_pair_rejected(tmp_path):
    path = write_matrix(tmp_path, [good_row(), good_row("Alpha", "Gamma")])
    with pytest.raises(TravelMatrixError, match="Beta / Gamma"):
        load_travel_matrix(path)


# --- same zone -----------------------------------------------------------------------

def test_same_zone_uses_config_constant():
    e = MATRIX.get("Sonari", "Sonari")
    assert e["same_zone"] is True
    assert e["minutes"] == {"low": config.SAME_ZONE_MINUTES, "high": config.SAME_ZONE_MINUTES}
    hop = e["fares_inr"]["short_auto_hop"]
    assert (hop["low"], hop["high"]) == (config.SAME_ZONE_FARE_LOW_INR, config.SAME_ZONE_FARE_HIGH_INR)
    assert hop["rough_range"] is True and hop["verification"] == "estimated"
    assert e["verification"] == "estimated" and e["mode"] == "short auto hop"


def test_same_zone_defaults_are_the_approved_values():
    assert (config.SAME_ZONE_MINUTES, config.SAME_ZONE_FARE_LOW_INR, config.SAME_ZONE_FARE_HIGH_INR) == (10, 0, 100)


# --- area to zone map ----------------------------------------------------------------

def _places():
    data = json.loads((config.DATA_DIR / "places.json").read_text(encoding="utf-8"))
    return data if isinstance(data, list) else data["places"]


def test_every_place_has_a_zone():
    area_map = load_area_zone_map(MATRIX.zones)
    assert unmapped_places(_places(), area_map) == []


def test_map_covers_every_distinct_area_once():
    with open(config.AREA_ZONE_MAP_PATH, encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    areas = [r["area"] for r in rows]
    assert len(areas) == len(set(areas))
    assert set(areas) == {p["area"] for p in _places()}


def test_guesses_are_listed_first():
    with open(config.AREA_ZONE_MAP_PATH, encoding="utf-8-sig") as f:
        conf = [r["confidence"] for r in csv.DictReader(f)]
    assert conf == sorted(conf, key=lambda c: c != "guess")


def test_unknown_zone_in_map_rejected(tmp_path):
    path = tmp_path / "map.csv"
    path.write_text("area,zone,confidence,reason\nBistupur,Bistupur,sure,x\n", encoding="utf-8")
    with pytest.raises(AreaZoneMapError, match="not a zone"):
        load_area_zone_map(MATRIX.zones, path)


def test_excel_bom_is_accepted(tmp_path):
    path = tmp_path / "map.csv"
    path.write_text("area,zone,confidence,reason\nKadma,Kadma,sure,x\n", encoding="utf-8-sig")
    assert load_area_zone_map(MATRIX.zones, path) == {"Kadma": "Kadma"}


def test_place_with_unmapped_area_is_reported():
    assert unmapped_places([{"id": "x", "area": "Atlantis"}], {"Kadma": "Kadma"}) == ["x"]


# --- API -----------------------------------------------------------------------------

def test_api_zones_lists_12(client):
    body = client.get("/api/zones").get_json()
    assert body["count"] == 12
    assert {z["name"] for z in body["zones"]} == set(MATRIX.zones)
    assert all(z["areas"] for z in body["zones"])


def test_api_travel_ok_and_symmetric(client):
    ab = client.get("/api/travel?from_zone=Sonari&to_zone=Kadma")
    ba = client.get("/api/travel?from_zone=Kadma&to_zone=Sonari")
    assert ab.status_code == ba.status_code == 200
    assert ab.get_json()["minutes"] == ba.get_json()["minutes"]


def test_api_travel_same_zone(client):
    body = client.get("/api/travel?from_zone=Kadma&to_zone=Kadma").get_json()
    assert body["same_zone"] is True and body["verification"] == "estimated"


@pytest.mark.parametrize("qs", ["", "?from_zone=Kadma", "?to_zone=Kadma", "?from_zone=&to_zone=Kadma"])
def test_api_travel_missing_param_400(client, qs):
    r = client.get(f"/api/travel{qs}")
    assert r.status_code == 400
    assert r.get_json()["error"]["code"] == "missing_parameter"


def test_api_travel_unknown_zone_404(client):
    r = client.get("/api/travel?from_zone=Kadma&to_zone=Atlantis")
    assert r.status_code == 404
    err = r.get_json()["error"]
    assert err["code"] == "zone_not_found" and "Atlantis" in err["message"]


# --- zone centres (S3-4) -------------------------------------------------------------

def test_zone_centre_is_average_of_its_places_and_skips_missing_coordinates():
    from travel import zone_centres
    places = [{"area": "Kadma", "lat": 22.80, "lng": 86.10}, {"area": "Kadma", "lat": 22.82, "lng": 86.14},
              {"area": "Kadma", "lat": None, "lng": None}, {"area": "Atlantis", "lat": 1.0, "lng": 1.0}]
    assert zone_centres(places, {"Kadma": "Kadma"}) == {"Kadma": {"lat": 22.81, "lng": 86.12}}


def test_api_zone_centre_is_null_when_zone_has_no_places():
    from places.repository import InMemoryPlaceRepository
    area_map = load_area_zone_map(MATRIX.zones)
    places = [{"id": "a", "area": "Kadma", "lat": 22.8, "lng": 86.1}]
    app = create_app(place_repository=InMemoryPlaceRepository(places), travel_matrix=MATRIX, area_zone_map=area_map)
    zones = {z["name"]: z for z in app.test_client().get("/api/zones").get_json()["zones"]}
    kadma = area_map["Kadma"]
    assert zones[kadma]["centre"] == {"lat": 22.8, "lng": 86.1}
    assert all(z["centre"] is None for name, z in zones.items() if name != kadma)


def test_api_zones_real_data_every_zone_has_a_centre(client):
    zones = client.get("/api/zones").get_json()["zones"]
    assert all(z["centre"] and 22 < z["centre"]["lat"] < 23.5 and 85.5 < z["centre"]["lng"] < 87 for z in zones)

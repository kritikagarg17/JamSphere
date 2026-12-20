"""S2-5: POST /api/itinerary. Hard filters, then ranking (baseline fallback), then the optimizer."""
import json
import socket
from datetime import timedelta
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from ranking import filtered_counts  # noqa: E402
from travel import load_travel_matrix  # noqa: E402
from itinerary.validate import ist_today  # noqa: E402

M = load_travel_matrix()
BN, SJ = "Bistupur & Northern Town", "Sakchi & Jubilee Park"
AREAS = {"Bistupur": BN, "Sakchi": SJ}
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]


def next_weekday(weekday):
    """The next date (today included, India time) on this weekday (0 = Monday): plans cannot be for a past day."""
    today = ist_today()
    return (today + timedelta(days=(weekday - today.weekday()) % 7)).isoformat()


WED = next_weekday(2)
SAT = next_weekday(5)


def dead_url():
    """A localhost URL nothing listens on: ai-service is stopped."""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return f"http://127.0.0.1:{port}"


def place(pid, tags=("heritage",), area="Bistupur", hours=("09:00-17:00",), minutes=60, **over):
    p = {"id": pid, "name": pid.title(), "area": area, "category": ["sight"], "tags": list(tags),
         "description": "", "access": "regular", "opening_hours": {d: list(hours) for d in DAYS},
         "closed_days": [], "avg_visit_minutes": minutes, "needs_cab": False, "lat": 22.79, "lng": 86.18,
         "kid_friendly": True, "senior_friendly": True, "avoid_season": [], "iconic": False,
         "local_favorite": False, "hidden_gem": False, "verification": "unverified",
         "last_verified": None, "verified_source": None, "entry_fee_inr": None}
    p.update(over)
    return p


def client(places, ai_url=None):
    app = create_app(place_repository=InMemoryPlaceRepository(places), travel_matrix=M, area_zone_map=AREAS)
    app.config["AI_SERVICE_URL"] = ai_url or dead_url()
    app.config["AI_TIMEOUT_S"] = 0.5
    return app.test_client()


def body(**over):
    b = {"date": WED, "start_time": "09:00", "end_time": "17:00", "start_zone": BN,
         "group": ["friends"], "interests": ["heritage"]}
    b.update(over)
    return {k: v for k, v in b.items() if v is not None}


def post(c, payload):
    return c.post("/api/itinerary", json=payload)


def ids(data):
    """Visit stops only; lunch stops have their own tests."""
    return [s["id"] for s in data["itinerary"]["stops"] if s["kind"] == "visit"]


PLACES = [
    place("fort", verification="spot-checked", last_verified="2026-11-02", verified_source="visit"),
    place("museum", lat=22.80),
    place("temple", area="Sakchi", minutes=30),
]


# --- validation: 400 in the standard error shape ----------------------------------

@pytest.mark.parametrize("field", ["date", "start_time", "end_time", "start_zone", "group", "interests"])
def test_missing_required_field(field):
    r = post(client(PLACES), body(**{field: None}))
    assert r.status_code == 400
    err = r.get_json()["error"]
    assert err["code"] == "missing_parameter" and err["message"].startswith(field)


@pytest.mark.parametrize("over,field", [
    ({"date": "16-12-2026"}, "date"), ({"date": 20261216}, "date"), ({"date": "2026-02-30"}, "date"),
    ({"start_time": "9am"}, "start_time"), ({"start_time": "25:00"}, "start_time"),
    ({"end_time": "09:00"}, "end_time"), ({"end_time": "08:00"}, "end_time"),
    ({"start_zone": "Atlantis"}, "start_zone"), ({"group": ["aliens"]}, "group"), ({"group": []}, "group"),
    ({"group": [1]}, "group"), ({"interests": "heritage"}, "interests"), ({"interests": [""]}, "interests"),
    ({"exclude_ids": "fort"}, "exclude_ids"), ({"max_stops": 0}, "max_stops"), ({"max_stops": 9}, "max_stops"),
    ({"max_stops": "3"}, "max_stops"), ({"max_stops": True}, "max_stops"),
])
def test_invalid_field(over, field):
    r = post(client(PLACES), body(**over))
    assert r.status_code == 400
    err = r.get_json()["error"]
    assert err["code"] == "invalid_parameter" and err["message"].startswith(field + ":")


def test_empty_interests_is_400_with_clear_message():
    r = post(client(PLACES), body(interests=[]))
    assert r.status_code == 400
    err = r.get_json()["error"]
    assert err["code"] == "invalid_parameter"
    assert "at least one interest" in err["message"] and "empty" in err["message"]


@pytest.mark.parametrize("raw", ["not json", "[1, 2]", ""])
def test_body_must_be_json_object(raw):
    r = client(PLACES).post("/api/itinerary", data=raw, content_type="application/json")
    assert r.status_code == 400
    assert r.get_json()["error"]["code"] == "invalid_body"


def test_group_as_string_is_accepted():
    assert post(client(PLACES), body(group="solo")).status_code == 200


# --- pipeline and response shape ---------------------------------------------------

def test_response_shape_with_ai_service_down():
    r = post(client(PLACES), body())
    assert r.status_code == 200
    d = r.get_json()
    assert d["source"] == "baseline" and d["fallback_reason"] == "connection_error"
    assert set(ids(d)) == {"fort", "museum", "temple"}
    assert "approximate" in d["note"].lower()
    assert d["verification_mix"] == {"unverified": 2, "spot-checked": 1, "visited": 0}
    fort = next(s for s in d["itinerary"]["stops"] if s["id"] == "fort")
    assert fort["verification"] == "spot-checked" and fort["last_verified"] == "2026-11-02"
    assert d["dropped"] == [] and d["filtered_counts"] == {}
    assert d["itinerary"]["suggested_departure"] == "09:00"
    assert any("unverified" in n for n in d["notes"])


def test_filtered_counts_by_reason():
    places = PLACES + [
        place("fair", access="event_based"),
        place("pub", kid_friendly=False),
        place("pub2", kid_friendly=False),
        place("falls", avoid_season=["Dec"]),
    ]
    d = post(client(places), body(group=["kids"], exclude_ids=["museum"])).get_json()
    assert d["filtered_counts"] == {"excluded": 1, "event_based": 1, "kids": 2, "season": 1}
    assert set(ids(d)) == {"fort", "temple"}
    listed = {x["id"] for x in d["dropped"]}
    assert not listed & {"fair", "pub", "pub2", "falls", "museum"}  # counted, not listed


def test_filtered_counts_first_reason_only():
    places = [place("a", access="event_based", kid_friendly=False), place("b", kid_friendly=False, senior_friendly=False)]
    assert filtered_counts(places, {"group": ["kids", "seniors"]}) == {"event_based": 1, "kids": 1}


def test_closed_place_dropped():
    places = PLACES + [place("zoo", closed_days=["wed"])]
    d = post(client(places), body()).get_json()
    assert "zoo" not in ids(d)
    assert {x["id"]: x["reason"] for x in d["dropped"]}["zoo"] == "closed"


def test_impossible_time_gives_empty_plan():
    d = post(client(PLACES), body(start_time="09:00", end_time="09:15")).get_json()
    assert ids(d) == []
    assert {x["reason"] for x in d["dropped"]} == {"too_far"}
    assert d["verification_mix"] == {"unverified": 0, "spot-checked": 0, "visited": 0}


def test_no_matching_interest_gives_empty_result():
    d = post(client(PLACES), body(interests=["scuba diving"])).get_json()
    assert d["itinerary"]["stops"] == [] and d["dropped"] == []


def test_max_stops_respected():
    d = post(client(PLACES), body(max_stops=1)).get_json()
    assert len(ids(d)) == 1


def test_late_opening_first_stop_gives_suggested_departure():
    d = post(client([place("night", hours=("15:00-20:00",))]), body(end_time="18:00")).get_json()
    assert ids(d) == ["night"]
    assert d["itinerary"]["suggested_departure"] == "14:50"
    assert any("leave at 14:50" in n for n in d["notes"])


def test_unmapped_area_dropped_as_missing_data():
    d = post(client(PLACES + [place("lost", area="Nowhere")]), body()).get_json()
    assert {x["id"]: x["reason"] for x in d["dropped"]}["lost"] == "missing_data"


def test_only_top_candidates_reach_optimizer():
    many = [place(f"p{i:02d}") for i in range(30)]
    d = post(client(many), body()).get_json()
    assert len(ids(d)) + len(d["dropped"]) == 20


def test_recommender_source_when_ai_service_answers():
    class H(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            sent = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            out = json.dumps({"results": [{"id": c["id"], "score": 1.0 / (n + 1), "matched_terms": ["heritage"]}
                                          for n, c in enumerate(sent["candidates"])]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

        def log_message(self, *a):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        d = post(client(PLACES, f"http://127.0.0.1:{server.server_address[1]}"), body()).get_json()
    finally:
        server.shutdown()
    assert d["source"] == "recommender" and d["fallback_reason"] is None
    assert ids(d)


# --- end to end on the real data, ai-service stopped -------------------------------

def test_end_to_end_real_data_ai_service_stopped():
    app = create_app()
    app.config["AI_SERVICE_URL"] = dead_url()
    app.config["AI_TIMEOUT_S"] = 0.5
    r = app.test_client().post("/api/itinerary", json={
        "date": SAT, "start_time": "09:00", "end_time": "18:00",
        "start_zone": "Tatanagar Station", "group": ["couple"], "interests": ["heritage", "nature", "food"],
        "max_stops": 5})
    assert r.status_code == 200
    d = r.get_json()
    assert d["source"] == "baseline"
    it = d["itinerary"]
    visits = [s for s in it["stops"] if s["kind"] == "visit"]
    assert 1 <= len(visits) <= 5  # lunch does not count toward max_stops
    assert sum(s["kind"] == "lunch" for s in it["stops"]) == 1  # a 9-hour day always gets lunch
    assert len(it["legs"]) == len(it["stops"]) + 1
    assert it["finish"] <= "18:00" and it["stops"][0]["arrive"] >= "09:00"
    places = {p["id"]: p for p in app.config["PLACE_REPOSITORY"].list()}
    for s in it["stops"]:
        if s["id"] is None:  # the free lunch slot names no place
            assert s["kind"] == "lunch" and s["name"] == "Lunch break"
            continue
        assert s["id"] in places  # never invent places
        assert places[s["id"]]["access"] != "event_based"
        assert s["verification"] == places[s["id"]]["verification"]
    assert sum(d["verification_mix"].values()) == sum(s["id"] is not None for s in it["stops"])
    for a, b in zip(it["stops"], it["stops"][1:]):
        assert a["depart"] <= b["arrive"]


def test_stops_carry_place_coordinates_for_the_map():
    d = post(client(PLACES), body()).get_json()
    by_id = {p["id"]: p for p in PLACES}
    for s in d["itinerary"]["stops"]:
        if s["id"] is None:  # free lunch slot: no coordinates, so no map pin
            assert (s["lat"], s["lng"]) == (None, None)
            continue
        assert (s["lat"], s["lng"]) == (by_id[s["id"]]["lat"], by_id[s["id"]]["lng"])


def test_stop_coordinates_do_not_change_order_or_timing(monkeypatch):
    """lat/lng are copied onto stops after planning: every optimizer field reaches the API unchanged."""
    import copy

    import itinerary.service as service
    seen = {}
    real = service.plan

    def spy(*args, **kwargs):
        seen["stops"] = copy.deepcopy(real(*args, **kwargs)["stops"])
        return copy.deepcopy(real(*args, **kwargs))

    monkeypatch.setattr(service, "plan", spy)
    stops = post(client(PLACES), body()).get_json()["itinerary"]["stops"]
    assert seen["stops"] and [{k: s[k] for k in o} for s, o in zip(stops, seen["stops"])] == seen["stops"]


# --- lunch ---------------------------------------------------------------------------

LUNCH_PLACES = [place("fort", minutes=120), place("museum", minutes=120, lat=22.80),
                place("dosa", tags=("food", "heritage"), category=["food"], hours=("11:00-22:00",), minutes=40,
                      verification="spot-checked", last_verified="2026-11-02", verified_source="visit")]


def lunch_stops(d):
    return [s for s in d["itinerary"]["stops"] if s["kind"] == "lunch"]


def test_every_stop_says_what_kind_it_is():
    d = post(client(LUNCH_PLACES), body()).get_json()
    assert {s["kind"] for s in d["itinerary"]["stops"]} <= {"visit", "lunch"}


def test_short_day_has_no_lunch_stop():
    d = post(client(LUNCH_PLACES), body(end_time="14:00")).get_json()
    assert lunch_stops(d) == []


def test_lunch_at_a_real_place_carries_its_details_like_any_stop():
    d = post(client(LUNCH_PLACES), body(interests=["heritage", "food"])).get_json()
    [stop] = lunch_stops(d)
    assert stop["id"] == "dosa" and "12:30" <= stop["visit_start"] <= "14:00"
    assert (stop["lat"], stop["lng"]) == (22.79, 86.18)
    assert (stop["verification"], stop["last_verified"]) == ("spot-checked", "2026-11-02")
    assert stop["open_window"] == "11:00-22:00"
    assert d["verification_mix"]["spot-checked"] == 1


def test_free_lunch_slot_names_no_place_and_has_no_pin():
    d = post(client(LUNCH_PLACES[:2]), body()).get_json()
    [stop] = lunch_stops(d)
    assert stop["id"] is None and stop["name"] == "Lunch break"
    assert stop["lat"] is None and stop["lng"] is None and stop["verification"] is None
    assert sum(d["verification_mix"].values()) == len(ids(d))
    assert any("free lunch break" in n for n in d["notes"])


def test_lunch_stop_with_ai_service_down():
    d = post(client(LUNCH_PLACES, ai_url=dead_url()), body()).get_json()
    assert d["source"] == "baseline" and len(lunch_stops(d)) == 1


def test_old_share_link_still_opens_and_gets_lunch():
    # A link made before lunch existed: ids only, no kind. Same request shape as before.
    r = post(client(LUNCH_PLACES), body(place_ids=["fort", "museum"], interests=[]))
    assert r.status_code == 200
    d = r.get_json()
    assert ids(d) == ["fort", "museum"] and d["dropped"] == []
    [stop] = lunch_stops(d)
    assert stop["id"] is None and "12:30" <= stop["visit_start"] <= "14:00"


def test_share_link_with_a_lunch_place_keeps_it_as_lunch():
    d = post(client(LUNCH_PLACES), body(start_time="10:30", end_time="18:00", place_ids=["fort", "dosa", "museum"],
                                        interests=[])).get_json()
    assert [s["id"] for s in d["itinerary"]["stops"]] == ["fort", "dosa", "museum"]
    assert lunch_stops(d)[0]["id"] == "dosa"

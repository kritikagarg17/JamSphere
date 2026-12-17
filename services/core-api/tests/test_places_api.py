"""S1-2 / S1-3: filtering, open_at evaluation, errors and paging for /api/places."""
import sys
from datetime import datetime
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.repository import InMemoryPlaceRepository, JsonPlaceRepository  # noqa: E402

DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
# 2026-12-14 is a Monday.
MON, TUE, SUN = "2026-12-14", "2026-12-15", "2026-12-20"


def week(*slots):
    return {d: list(slots) for d in DAYS}


def place(pid, **over):
    base = {
        "id": pid, "source_id": f"T-{pid}", "name": pid.replace("-", " ").title(),
        "category": ["nature"], "tags": [], "description": "A test place.",
        "lat": 22.8, "lng": 86.2, "altitude_m": 150, "area": "Bistupur",
        "opening_hours": week("09:00-17:00"), "access": "regular", "closed_days": [],
        "avg_visit_minutes": 60, "entry_fee_inr": 0, "best_season": ["dec"],
        "avoid_season": [], "kid_friendly": True, "senior_friendly": True,
        "walking_effort": "low", "needs_cab": False, "local_favorite": False,
        "hidden_gem": False, "iconic": False, "visitor_tip": "tip", "notes": "",
        "last_verified": "2026-12-01", "verified_source": "test", "verification": "unverified",
    }
    base.update(over)
    return base


PLACES = [
    place("lake-park", category=["nature", "family"], tags=["lake", "boating"], area="Sakchi",
          entry_fee_inr=20, best_season=["nov", "dec", "jan"], avoid_season=["may"],
          verification="spot-checked"),
    place("steel-museum", category=["heritage"], area="Bistupur Main Rd", entry_fee_inr=100,
          kid_friendly=False, best_season=["jun"], avoid_season=["dec"],
          description="Industrial history of the city."),
    place("split-dhaba", category=["food"], area="Sonari", entry_fee_inr=None,
          opening_hours=week("11:00-15:00", "19:00-23:00"), senior_friendly=False),
    place("night-cafe", category=["food"], area="Kadma",
          opening_hours={**week("18:00-02:00"), "sun": []}),
    place("sunday-closed", category=["nature"], area="Telco",
          opening_hours={**week("06:00-18:00"), "sun": []}, closed_days=["sun"]),
    place("agiary-exterior", category=["heritage"], access="exterior_only", opening_hours=week()),
    place("auditorium", category=["family"], access="event_based", opening_hours=week()),
]


@pytest.fixture
def client():
    app = create_app(InMemoryPlaceRepository(PLACES))
    app.config["TESTING"] = True
    return app.test_client()


def ids(client, query=""):
    r = client.get(f"/api/places{query}")
    assert r.status_code == 200, r.get_json()
    return {p["id"] for p in r.get_json()["places"]}


# ---- each filter alone -------------------------------------------------------

def test_no_filters_returns_everything(client):
    assert ids(client) == {p["id"] for p in PLACES}


def test_category(client):
    assert ids(client, "?category=food") == {"split-dhaba", "night-cafe"}
    assert ids(client, "?category=FAMILY") == {"lake-park", "auditorium"}


def test_area_is_case_insensitive_substring(client):
    assert ids(client, "?area=bistupur") == {"steel-museum", "agiary-exterior", "auditorium"}


def test_kid_and_senior_friendly(client):
    assert ids(client, "?kid_friendly=false") == {"steel-museum"}
    assert ids(client, "?senior_friendly=false") == {"split-dhaba"}


def test_max_fee_excludes_unknown_fee(client):
    got = ids(client, "?max_fee=20")
    assert "lake-park" in got and "steel-museum" not in got
    assert "split-dhaba" not in got  # entry_fee_inr is null


def test_season(client):
    assert ids(client, "?season=jun") == {"steel-museum"}
    assert ids(client, "?season=Jan") == {"lake-park"}


def test_exclude_avoid_season_uses_given_month(client):
    assert "lake-park" not in ids(client, "?exclude_avoid_season=true&season=may")
    assert "steel-museum" not in ids(client, f"?exclude_avoid_season=true&open_at={MON}T10:00")


def test_exclude_avoid_season_uses_current_month(client, monkeypatch):
    import places.filters as f
    monkeypatch.setattr(f, "reference_month", lambda params, now=None: "dec")
    got = ids(client, "?exclude_avoid_season=true")
    assert "steel-museum" not in got and "lake-park" in got


def test_reference_month_defaults_to_now():
    from places.filters import reference_month
    assert reference_month({}, now=datetime(2026, 5, 3)) == "may"


def test_q_matches_name_area_tags_category(client):
    assert ids(client, "?q=LAKE") == {"lake-park"}                      # name, case-insensitive
    assert ids(client, "?q=boating") == {"lake-park"}                   # tag
    assert ids(client, "?q=sonari") == {"split-dhaba"}                  # area
    assert ids(client, "?q=food") == {"split-dhaba", "night-cafe"}      # category
    assert ids(client, "?q=heritage") == {"steel-museum", "agiary-exterior"}


def test_q_ignores_description(client):
    assert ids(client, "?q=industrial") == set()


def test_q_is_plural_tolerant_and_prefix_matches(client):
    assert ids(client, "?q=lakes") == {"lake-park"}
    assert ids(client, "?q=Foods") == {"split-dhaba", "night-cafe"}
    assert ids(client, "?q=boat") == {"lake-park"}                      # typing in progress


def test_q_needs_every_word(client):
    assert ids(client, "?q=lake sakchi") == {"lake-park"}
    assert ids(client, "?q=lake sonari") == set()


def test_q_matches_aliases_when_present():
    app = create_app(InMemoryPlaceRepository([place("bistupur-gurdwara", aliases=["Gurudwara Sahib"])]))
    r = app.test_client().get("/api/places?q=gurudwara")
    assert [p["id"] for p in r.get_json()["places"]] == ["bistupur-gurdwara"]


def test_q_combines_with_filters(client):
    assert ids(client, "?q=food&open_at=2026-12-14T12:00") == {"split-dhaba"}
    assert ids(client, "?q=food&area=kadma") == {"night-cafe"}


def test_verification(client):
    assert ids(client, "?verification=spot-checked") == {"lake-park"}


# ---- open_at -----------------------------------------------------------------

def test_open_exactly_at_opening_time(client):
    assert "lake-park" in ids(client, f"?open_at={MON}T09:00")


def test_closed_exactly_at_closing_time(client):
    assert "lake-park" not in ids(client, f"?open_at={MON}T17:00")
    assert "lake-park" in ids(client, f"?open_at={MON}T16:59")


def test_closed_day(client):
    assert "sunday-closed" in ids(client, f"?open_at={MON}T10:00")
    assert "sunday-closed" not in ids(client, f"?open_at={SUN}T10:00")


def test_split_shift(client):
    assert "split-dhaba" in ids(client, f"?open_at={MON}T12:00")
    assert "split-dhaba" not in ids(client, f"?open_at={MON}T16:00")
    assert "split-dhaba" in ids(client, f"?open_at={MON}T19:00")


def test_midnight_crossing(client):
    assert "night-cafe" in ids(client, f"?open_at={MON}T23:30")
    assert "night-cafe" in ids(client, f"?open_at={TUE}T01:30")      # Monday's slot carries over
    assert "night-cafe" not in ids(client, f"?open_at={TUE}T02:00")  # end is exclusive
    assert "night-cafe" in ids(client, f"?open_at={SUN}T01:00")      # Saturday's slot carries into Sunday
    assert "night-cafe" not in ids(client, f"?open_at={MON}T01:00")  # Sunday had no slots to carry over


def test_open_at_converts_other_offsets_to_ist(client):
    # 03:30 UTC = 09:00 IST
    assert "lake-park" in ids(client, f"?open_at={MON}T03:30:00Z")
    assert "lake-park" not in ids(client, f"?open_at={MON}T03:29:00Z")
    # An unencoded '+' arrives as a space; still parsed
    assert "lake-park" in ids(client, f"?open_at={MON}T09:00:00 05:30")


def test_irregular_access_excluded_with_open_at(client):
    got = ids(client, f"?open_at={MON}T10:00")
    assert not {"agiary-exterior", "auditorium"} & got
    got = ids(client, f"?open_at={MON}T10:00&include_irregular=true")
    assert {"agiary-exterior", "auditorium"} <= got


def test_irregular_access_kept_without_open_at(client):
    assert {"agiary-exterior", "auditorium"} <= ids(client)


# ---- combined, paging, unknown params ----------------------------------------

def test_filters_combine_with_and(client):
    assert ids(client, f"?category=food&area=sonari&open_at={MON}T12:00") == {"split-dhaba"}
    assert ids(client, f"?category=food&area=sonari&open_at={MON}T16:00") == set()
    assert ids(client, "?category=nature&max_fee=50&season=dec&kid_friendly=true&q=lake") == {"lake-park"}


def test_unknown_params_are_ignored(client):
    assert ids(client, "?colour=blue&category=heritage") == {"steel-museum", "agiary-exterior"}


def test_paging(client):
    first = client.get("/api/places?limit=3").get_json()
    second = client.get("/api/places?limit=3&offset=3").get_json()
    last = client.get("/api/places?limit=3&offset=6").get_json()
    assert (first["count"], first["total"], first["limit"], first["offset"]) == (3, 7, 3, 0)
    assert [p["id"] for p in first["places"] + second["places"] + last["places"]] == [p["id"] for p in PLACES]
    assert last["count"] == 1
    assert client.get("/api/places?offset=50").get_json()["places"] == []


# ---- errors ------------------------------------------------------------------

@pytest.mark.parametrize("query", [
    "kid_friendly=yes", "senior_friendly=1", "max_fee=-1", "max_fee=abc", "season=december",
    "exclude_avoid_season=maybe", "open_at=tomorrow", "open_at=2026-13-01T10:00",
    "verification=checked", "limit=0", "limit=101", "offset=-2", "category=", "q=%20",
    "include_irregular=nope",
])
def test_bad_values_return_400(client, query):
    r = client.get(f"/api/places?{query}")
    assert r.status_code == 400
    err = r.get_json()["error"]
    assert err["code"] == "invalid_parameter"
    assert query.split("=")[0] in err["message"]


def test_get_place_by_id(client):
    r = client.get("/api/places/night-cafe")
    assert r.status_code == 200
    body = r.get_json()
    assert body.pop("photos") == [] and body.pop("story") is None  # added from the CSVs (S3-2)
    expected = next(p for p in PLACES if p["id"] == "night-cafe")
    assert body == {k: v for k, v in expected.items() if k not in ("notes", "source_id")}


def test_internal_fields_are_never_sent(client):
    listed = client.get("/api/places").get_json()["places"]
    one = client.get("/api/places/night-cafe").get_json()
    for p in [*listed, one]:
        assert "notes" not in p and "source_id" not in p


def test_unknown_place_returns_404(client):
    r = client.get("/api/places/nope")
    assert r.status_code == 404
    assert r.get_json() == {"error": {"code": "place_not_found", "message": "No place with id 'nope'"}}


def test_unknown_route_uses_error_shape(client):
    r = client.get("/api/nothing")
    assert r.status_code == 404
    assert r.get_json()["error"]["code"] == "not_found"


def test_wrong_method_uses_error_shape(client):
    r = client.post("/api/places")
    assert r.status_code == 405
    assert set(r.get_json()["error"]) == {"code", "message"}


# ---- real data ---------------------------------------------------------------

def test_real_places_returned_with_all_fields():
    repo = JsonPlaceRepository()
    raw = repo.list()
    app = create_app(repo)
    body = app.test_client().get("/api/places?limit=100").get_json()
    assert body["total"] == len(raw)
    for p in body["places"]:
        for field in ("altitude_m", "access", "iconic", "verification"):
            assert field in p
        assert "notes" not in p and "source_id" not in p
    first = raw[0]
    got = app.test_client().get(f"/api/places/{first['id']}").get_json()
    assert isinstance(got.pop("photos"), list) and "story" in got
    got.pop("story")
    assert got == {k: v for k, v in first.items() if k not in ("notes", "source_id")}

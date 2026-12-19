"""GET /api/interests: the planner's interest words, with counts from the place data."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from ranking import INTERESTS, interest_counts  # noqa: E402
from ranking.baseline import _words  # noqa: E402
from ratelimit import RateLimiter, Rule  # noqa: E402

DATA = Path(__file__).parent.parent / "data" / "places.json"
REAL = json.loads(DATA.read_text(encoding="utf-8"))


def place(pid, **over):
    """Fictional fixture place, not real data."""
    return {"id": pid, "name": pid, "tags": [], "category": [], "description": None, "access": "regular", **over}


def client(places, limiter=None):
    return create_app(place_repository=InMemoryPlaceRepository(list(places)), rate_limiter=limiter).test_client()


def test_shape_and_sort_order():
    r = client([place("a", tags=["lakes"]), place("b", category=["Lake", "park"]), place("c", description="A quiet park.")]).get("/api/interests")
    assert r.status_code == 200
    body = r.get_json()
    assert body == {"count": 2, "interests": [{"id": "lake", "label": "Lakes", "places": 2},
                                               {"id": "park", "label": "Parks", "places": 2}]}


def test_ties_sort_by_label_and_more_places_first():
    places = [place("a", tags=["sunset", "picnic"]), place("b", tags=["sunset"])]
    ids = [i["id"] for i in client(places).get("/api/interests").get_json()["interests"]]
    assert ids == ["sunset", "picnic"]
    tie = [place("a", tags=["sunset", "picnic"])]
    assert [i["label"] for i in client(tie).get("/api/interests").get_json()["interests"]] == ["Picnic", "Sunset"]


def test_name_alone_does_not_count_and_event_based_is_skipped():
    places = [place("lake-by-name", name="Fixture Lake"), place("fair", tags=["lake"], access="event_based"),
              place("outside", tags=["lake"], access="exterior_only")]
    assert client(places).get("/api/interests").get_json()["interests"] == [{"id": "lake", "label": "Lakes", "places": 1}]


def test_words_with_no_place_are_left_out():
    body = client([]).get("/api/interests").get_json()
    assert body == {"count": 0, "interests": []}


def test_counts_match_the_real_data():
    usable = [p for p in REAL if p.get("access") != "event_based"]
    expected = {}
    for word_id, _ in INTERESTS:
        needle = _words(word_id)  # same plural rule as the rankers: "hills" matches "hill"
        hits = [p for p in usable
                if needle & set().union(*(_words(t) for t in (p.get("tags") or []) + (p.get("category") or [])),
                                          _words(p.get("description")))]
        expected[word_id] = len(hits)
    body = client(REAL).get("/api/interests").get_json()
    assert {i["id"]: i["places"] for i in body["interests"]} == {k: v for k, v in expected.items() if v}
    assert body["count"] == len(body["interests"])


def test_every_word_in_the_list_matches_at_least_one_real_place():
    counted = {i["id"]: i["places"] for i in interest_counts(REAL)}
    assert set(counted) == {w for w, _ in INTERESTS}, "every interest word must match a real place: no invented words"
    assert all(n >= 1 for n in counted.values())


def test_unknown_parameter_is_a_400_in_the_api_error_shape():
    r = client([]).get("/api/interests?sort=label")
    assert r.status_code == 400
    assert r.get_json() == {"error": {"code": "invalid_parameter", "message": "This endpoint takes no parameters"}}


def test_result_is_computed_once():
    class Counting(InMemoryPlaceRepository):
        calls = 0

        def list(self):
            Counting.calls += 1
            return super().list()

    c = create_app(place_repository=Counting([place("a", tags=["lake"])])).test_client()
    for _ in range(3):
        assert c.get("/api/interests").status_code == 200
    assert Counting.calls == 1


def test_rate_limited_like_other_reads():
    limiter = RateLimiter(rules=((None, "/", Rule("default", 1, 60)),), clock=lambda: 1000.0)
    c = client([], limiter=limiter)
    assert c.get("/api/interests").status_code == 200
    r = c.get("/api/interests")
    assert r.status_code == 429
    assert r.get_json()["error"]["code"] == "rate_limited"

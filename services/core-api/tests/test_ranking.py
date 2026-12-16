"""S2-1: keyword baseline ranker."""
import copy
import json
import random
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from ranking import WEIGHTS, rank  # noqa: E402


def place(pid, **over):
    base = {"id": pid, "name": "Plain Spot", "tags": [], "category": [], "description": "",
            "access": "regular", "kid_friendly": True, "senior_friendly": True,
            "avoid_season": [], "iconic": False, "local_favorite": False}
    base.update(over)
    return base


def ids(results):
    return [r["id"] for r in results]


# --- keyword scoring ---------------------------------------------------------------

@pytest.mark.parametrize("field,value,weight", [
    ("tags", ["lake"], WEIGHTS["tags"]),
    ("category", ["lake"], WEIGHTS["category"]),
    ("name", "Lake View", WEIGHTS["name"]),
    ("description", "A quiet lake.", WEIGHTS["description"]),
])
def test_each_field_weight(field, value, weight):
    [r] = rank([place("a", **{field: value})], {"interests": ["lake"]})
    assert r["score"] == weight and r["matched"] == ["lake"]


def test_tag_weighted_highest():
    assert WEIGHTS["tags"] > max(v for k, v in WEIGHTS.items() if k != "tags")
    res = rank([place("desc", description="lake lake lake"), place("tag", tags=["lake"])],
               {"interests": ["lake"]})
    assert ids(res) == ["tag", "desc"]


def test_fields_add_up_and_repeats_count_once():
    p = place("a", tags=["food"], category=["food"], name="Food Court",
              description="food, food and more food")
    assert rank([p], {"interests": ["food"]})[0]["score"] == 3 + 2 + 2 + 1


def test_multiple_interests_sum():
    p = place("a", tags=["food"], category=["heritage"])
    r = rank([p], {"interests": ["food", "heritage"]})[0]
    assert r["score"] == 5 and r["matched"] == ["food", "heritage"]


def test_case_hyphen_and_plural_normalised():
    p = place("a", tags=["street-food", "Temple"])
    assert rank([p], {"interests": ["FOOD"]})[0]["score"] == 3
    assert rank([p], {"interests": ["temples"]})[0]["score"] == 3


# --- hard rules --------------------------------------------------------------------

def test_kids_requires_kid_friendly():
    ps = [place("ok"), place("no", kid_friendly=False), place("unknown", kid_friendly=None)]
    assert ids(rank(ps, {"group": ["kids"]})) == ["ok"]


def test_seniors_requires_senior_friendly():
    ps = [place("ok"), place("no", senior_friendly=False), place("unknown", senior_friendly=None)]
    assert ids(rank(ps, {"group": "seniors"})) == ["ok"]


def test_other_groups_do_not_filter():
    ps = [place("a", kid_friendly=False, senior_friendly=False)]
    for g in ["couple", "friends", "solo"]:
        assert ids(rank(ps, {"group": [g]})) == ["a"]


def test_avoid_season_month_dropped():
    ps = [place("dry"), place("wet", avoid_season=["jun", "jul"])]
    assert ids(rank(ps, {"month": "June"})) == ["dry"]
    assert ids(rank(ps, {"month": "dec"})) == ["dry", "wet"]


def test_exclude_ids():
    assert ids(rank([place("a"), place("b")], {"exclude_ids": ["a"]})) == ["b"]


def test_event_based_dropped_exterior_only_kept_with_access():
    ps = [place("ext", access="exterior_only", tags=["heritage"]),
          place("event", access="event_based", tags=["heritage"]),
          place("reg", tags=["heritage"])]
    res = rank(ps, {"interests": ["heritage"]})
    assert ids(res) == ["ext", "reg"]
    assert {r["id"]: r["access"] for r in res} == {"ext": "exterior_only", "reg": "regular"}
    assert "event" not in ids(rank(ps, {}))


# --- ordering ----------------------------------------------------------------------

def test_ties_broken_by_id():
    ps = [place(pid, tags=["lake"]) for pid in ["c", "a", "b"]]
    assert ids(rank(ps, {"interests": ["lake"]})) == ["a", "b", "c"]


def test_empty_interests_default_order():
    ps = [place("z-plain"), place("a-plain"), place("m-fav", local_favorite=True),
          place("y-icon", iconic=True), place("b-icon", iconic=True, local_favorite=True)]
    res = rank(ps, {"interests": []})
    assert ids(res) == ["b-icon", "y-icon", "m-fav", "a-plain", "z-plain"]
    assert all(r["score"] == 0 and r["matched"] == [] for r in res)


def test_no_matches_returns_empty():
    assert rank([place("a", tags=["lake"])], {"interests": ["skydiving"]}) == []
    assert rank([], {"interests": ["food"]}) == []


# --- purity and input checks -------------------------------------------------------

def test_deterministic_and_does_not_mutate():
    data = json.loads((Path(__file__).parent.parent / "data" / "places.json").read_text("utf-8"))
    places = data if isinstance(data, list) else data["places"]
    before = copy.deepcopy(places)
    q = {"interests": ["food", "heritage"], "group": ["seniors"], "month": "dec"}
    first = rank(places, q)
    shuffled = places[:]
    random.Random(7).shuffle(shuffled)
    assert rank(shuffled, q) == first
    assert places == before


@pytest.mark.parametrize("query", [{"group": ["pets"]}, {"month": "smarch"}])
def test_bad_input_raises(query):
    with pytest.raises(ValueError):
        rank([place("a")], query)

"""S2-2: POST /recommend."""
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))
from conftest import AUTH  # noqa: E402
from main import app  # noqa: E402
from recommender import BOOST_CAP, BOOSTS, GROUP_TERMS, GROUP_TOTAL_WEIGHT, RecommendRequest, rank  # noqa: E402
from recommender.rank import query_weights  # noqa: E402

client = TestClient(app, headers=AUTH)


def cand(cid, **over):
    base = {"id": cid, "name": cid.title(), "category": [], "tags": [], "description": "",
            "kid_friendly": True, "senior_friendly": True, "iconic": False,
            "local_favorite": False, "hidden_gem": False}
    base.update(over)
    return base


def post(**body):
    body.setdefault("candidates", [])
    return client.post("/recommend", json=body)


def ids(r):
    return [x["id"] for x in r.json()["results"]]


CORPUS = [
    cand("dosa", tags=["south-indian", "dosa"], category=["food"], description="Crisp dosa for breakfast."),
    cand("mall", tags=["shopping"], category=["family"], description="A mall with a food court."),
    cand("fort", tags=["heritage", "architecture"], category=["heritage"], description="Old stone walls."),
    cand("lake", tags=["lake", "sunset"], category=["nature"], description="Quiet water."),
]


# --- ranking order -----------------------------------------------------------------

def test_tag_and_category_match_beats_description_mention():
    r = post(interests=["food"], candidates=CORPUS)
    assert r.status_code == 200
    assert ids(r) == ["dosa", "mall"]


def test_results_have_scores_and_matched_terms_best_first():
    res = post(interests=["food", "heritage"], candidates=CORPUS).json()["results"]
    scores = [x["score"] for x in res]
    assert scores == sorted(scores, reverse=True)
    assert {x["id"]: x["matched_terms"] for x in res}["fort"] == ["heritage"]
    assert "lake" not in [x["id"] for x in res]


def test_group_terms_add_weight_but_not_new_matches_for_interests():
    r = post(interests=["food", "heritage", "lake"], group=["couple"], candidates=CORPUS)
    lake = next(x for x in r.json()["results"] if x["id"] == "lake")
    assert "sunset" in lake["matched_terms"]
    only_group = post(interests=["food"], group=["couple"], candidates=CORPUS)
    assert "lake" not in ids(only_group)


def test_group_terms_raise_a_matching_place():
    cs = [cand("a", tags=["food", "shopping"]), cand("b", tags=["food", "quiet"])]
    assert ids(post(interests=["food"], candidates=cs)) == ["a", "b"]
    assert ids(post(interests=["food"], group=["seniors"], candidates=cs)) == ["b", "a"]


def test_kids_and_seniors_rules_enforced():
    cs = [cand("a", tags=["food"]), cand("b", tags=["food"], kid_friendly=False),
          cand("c", tags=["food"], senior_friendly=None)]
    assert ids(post(interests=["food"], group=["kids"], candidates=cs)) == ["a", "c"]
    assert ids(post(interests=["food"], group=["seniors"], candidates=cs)) == ["a", "b"]


def test_exclude_ids():
    assert "dosa" not in ids(post(interests=["food"], exclude_ids=["dosa"], candidates=CORPUS))


def test_ties_broken_by_id_and_deterministic():
    cs = [cand(c, tags=["lake"]) for c in ["c", "a", "b"]]
    first = ids(post(interests=["lake"], candidates=cs))
    assert first == ["a", "b", "c"]
    assert ids(post(interests=["lake"], candidates=list(reversed(cs)))) == first


def test_no_match_returns_empty():
    assert ids(post(interests=["skydiving"], candidates=CORPUS)) == []


def test_empty_interests_orders_by_boost_then_id():
    cs = [cand("z"), cand("y", hidden_gem=True), cand("x", iconic=True)]
    assert ids(post(candidates=cs)) == ["x", "y", "z"]


# --- boost bounds ------------------------------------------------------------------

def test_boost_values_and_cap():
    assert BOOSTS == {"iconic": 0.03, "local_favorite": 0.02, "hidden_gem": 0.02}
    assert BOOST_CAP == 0.05
    all_flags = cand("a", iconic=True, local_favorite=True, hidden_gem=True)
    [r] = post(candidates=[all_flags]).json()["results"]
    assert r["score"] == pytest.approx(0.05)


def test_boost_cannot_beat_a_clearly_better_match():
    strong = cand("strong", tags=["food"], category=["food"], description="food")
    weak = cand("weak", description="some food here, mostly shops and parking and offices",
                iconic=True, local_favorite=True, hidden_gem=True)
    others = [cand(f"o{i}", tags=["lake"]) for i in range(3)]
    res = post(interests=["food"], candidates=[weak, strong, *others]).json()["results"]
    assert [x["id"] for x in res] == ["strong", "weak"]
    plain = rank(RecommendRequest(interests=["food"], candidates=[
        cand("weak", description=weak["description"]), strong, *others]))
    weak_plain = next(x for x in plain if x["id"] == "weak")["score"]
    weak_boosted = next(x for x in res if x["id"] == "weak")["score"]
    assert weak_boosted - weak_plain == pytest.approx(BOOST_CAP, abs=1e-6)


@pytest.mark.parametrize("group", sorted(GROUP_TERMS))
def test_each_group_shares_a_capped_total_weight(group):
    w = query_weights(["food"], {group})
    group_total = sum(v for t, v in w.items() if t != "food")
    assert group_total == pytest.approx(GROUP_TOTAL_WEIGHT)
    assert GROUP_TOTAL_WEIGHT < w["food"]


def test_group_word_that_is_also_an_interest_keeps_interest_weight():
    assert query_weights(["cafe"], {"couple"})["cafe"] == 1.0


def test_group_terms_constant_covers_every_group():
    assert set(GROUP_TERMS) == {"kids", "seniors", "couple", "friends", "solo"}


# --- empty and bad input -----------------------------------------------------------

def test_empty_candidates():
    r = post(interests=["food"], candidates=[])
    assert r.status_code == 200 and r.json() == {"results": []}


@pytest.mark.parametrize("body", [
    {},  # candidates missing
    {"candidates": "nope"},
    {"candidates": [{"name": "no id"}]},
    {"candidates": [cand("a"), cand("a")]},
    {"group": ["pets"], "candidates": []},
    {"month": "smarch", "candidates": []},
    {"interests": "food", "candidates": []},
    {"candidates": [cand("a", kid_friendly="sometimes")]},
])
def test_bad_input_422(body):
    assert client.post("/recommend", json=body).status_code == 422

"""S1-4 / S1-5: SQL storage, seed script, backend selection, and JSON vs SQL API parity.

CI runs the SQL side on SQLite. Set MYSQL_TEST_URL to also run every test against real MySQL
(the tests drop and recreate the places table there).
"""
import json
import os
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, func, inspect, select
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from ratelimit import RateLimiter  # noqa: E402
from places.models import Base, Place  # noqa: E402
from places.repository import (  # noqa: E402
    JsonPlaceRepository, SqlPlaceRepository, make_engine, make_repository,
)
from seed_places import SeedRefused, main as seed_main, seed  # noqa: E402
from tests.test_places_api import place  # noqa: E402
from validate_places import DEFAULT_PATH  # noqa: E402

REAL_PLACES = json.loads(Path(DEFAULT_PATH).read_text(encoding="utf-8"))
MYSQL_URL = os.getenv("MYSQL_TEST_URL")


@pytest.fixture(params=["sqlite", "mysql"])
def engine(request, tmp_path):
    if request.param == "mysql":
        if not MYSQL_URL:
            pytest.skip("MYSQL_TEST_URL not set")
        eng = make_engine(MYSQL_URL)
    else:
        eng = create_engine(f"sqlite:///{tmp_path / 'places.db'}")
    Base.metadata.drop_all(eng)
    yield eng
    Base.metadata.drop_all(eng)
    eng.dispose()


def row_count(engine):
    with Session(engine) as s:
        return s.scalar(select(func.count()).select_from(Place))


# --- parity: the same requests give byte-identical responses in both backends ---

LIST_QUERIES = [
    "", "?limit=100", "?limit=100&offset=100", "?category=food", "?area=bistupur",
    "?kid_friendly=true&senior_friendly=false", "?max_fee=0", "?max_fee=50",
    "?season=dec&exclude_avoid_season=true", "?open_at=2026-12-14T10:00",
    "?open_at=2026-12-20T21:30&include_irregular=true", "?q=lake", "?verification=unverified",
    "?verification=visited", "?limit=0", "?max_fee=abc", "?open_at=yesterday",
]


def test_api_responses_identical_in_json_and_sql(engine):
    seed(engine, REAL_PLACES)
    # About 150 requests per client, more than the 120/min default limit: with a limiter, the result
    # depended on how fast the run was (refilled tokens). This test compares storage, so no limit here.
    json_client = create_app(JsonPlaceRepository(), rate_limiter=RateLimiter(rules=())).test_client()
    sql_client = create_app(SqlPlaceRepository(engine), rate_limiter=RateLimiter(rules=())).test_client()
    assert len(LIST_QUERIES) + len(REAL_PLACES) + 1 > 120  # the reason the limiter is off

    urls = [f"/api/places{q}" for q in LIST_QUERIES]
    urls += [f"/api/places/{p['id']}" for p in REAL_PLACES] + ["/api/places/no-such-place"]
    for url in urls:
        a, b = json_client.get(url), sql_client.get(url)
        assert (a.status_code, a.get_data()) == (b.status_code, b.get_data()), url


def test_round_trip_keeps_nulls_absent_keys_order_and_extra_fields(engine):
    full = place("full", entry_fee_inr=None, notes=None, last_verified=None, lat=22.80451234567891,
                 description="Jubilee Park – जुबली पार्क")
    sparse = {k: v for k, v in place("sparse").items() if k not in ("altitude_m", "iconic", "notes")}
    sparse["new_field"] = {"nested": [1, 2]}
    seed(engine, [full, sparse])
    repo = SqlPlaceRepository(engine)
    assert repo.list() == [full, sparse]
    got = repo.get("sparse")
    assert got == sparse and list(got) == list(sparse)
    assert "altitude_m" not in got
    assert repo.get("missing") is None


# --- seed ---

def test_reseed_updates_rows_and_never_duplicates(engine):
    first = seed(engine, REAL_PLACES)
    assert first == {"inserted": len(REAL_PLACES), "updated": 0, "stale": []}

    changed = [dict(p) for p in REAL_PLACES]
    changed[0]["visitor_tip"] = "Go before 7am."
    second = seed(engine, changed)
    assert second == {"inserted": 0, "updated": len(REAL_PLACES), "stale": []}
    assert row_count(engine) == len(REAL_PLACES)
    assert SqlPlaceRepository(engine).get(changed[0]["id"])["visitor_tip"] == "Go before 7am."


def test_seed_keeps_and_reports_rows_missing_from_file(engine):
    seed(engine, [place("a"), place("b")])
    result = seed(engine, [place("a"), place("c")])
    assert result == {"inserted": 1, "updated": 1, "stale": ["b"]}
    assert row_count(engine) == 3


def test_seed_refuses_invalid_data_and_writes_nothing(engine):
    bad = place("bad", opening_hours={"mon": ["9am-5pm"]})
    with pytest.raises(SeedRefused) as e:
        seed(engine, [place("good"), bad])
    assert any("bad time format" in err for err in e.value.errors)
    assert not inspect(engine).has_table("places")


def test_seed_cli_exit_codes(tmp_path, capsys):
    url = f"sqlite:///{tmp_path / 'cli.db'}"
    good, bad = tmp_path / "good.json", tmp_path / "bad.json"
    good.write_text(json.dumps([place("a")]), encoding="utf-8")
    bad.write_text(json.dumps([place("a", avg_visit_minutes=0)]), encoding="utf-8")

    assert seed_main([str(bad)], env={"DATABASE_URL": url}) == 1
    assert "Refusing to seed" in capsys.readouterr().out
    assert seed_main([str(good)], env={"DATABASE_URL": url}) == 0
    assert "1 inserted, 0 updated" in capsys.readouterr().out
    assert seed_main([str(good)], env={}) == 2


# --- backend selection ---

def test_backend_defaults_to_json():
    assert isinstance(make_repository({}), JsonPlaceRepository)
    assert isinstance(make_repository({"DATA_BACKEND": " JSON "}), JsonPlaceRepository)


def test_mysql_backend_uses_database_url(tmp_path):
    repo = make_repository({"DATA_BACKEND": "mysql", "DATABASE_URL": f"sqlite:///{tmp_path}/x.db"})
    assert isinstance(repo, SqlPlaceRepository)


@pytest.mark.parametrize("env, message", [
    ({"DATA_BACKEND": "mysql"}, "needs DATABASE_URL"),
    ({"DATA_BACKEND": "postgres"}, "must be one of json, mysql"),
])
def test_bad_backend_config_fails_fast(env, message):
    with pytest.raises(ValueError, match=message):
        make_repository(env)

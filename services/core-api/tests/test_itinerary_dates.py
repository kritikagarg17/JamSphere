"""A new plan cannot be for a day that has passed in India (Asia/Kolkata). Today stays allowed."""
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from itinerary.validate import InvalidRequest, ist_today, validate_request  # noqa: E402
from tests.test_itinerary_api import BN, M, PLACES, body, client, post  # noqa: E402

ZONES = set(M.zones)
TODAY = date(2026, 12, 20)


def req(day, **over):
    return {"date": day.isoformat(), "start_time": "09:00", "end_time": "17:00", "start_zone": BN,
            "group": ["friends"], "interests": ["heritage"], **over}


def test_yesterday_is_refused_with_a_clear_message():
    with pytest.raises(InvalidRequest) as e:
        validate_request(req(TODAY - timedelta(days=1)), ZONES, today=TODAY)
    assert e.value.code == "invalid_parameter"
    assert str(e.value) == "date: 2026-12-19 has already passed in India; pick today (2026-12-20) or later"


def test_today_is_allowed():
    assert validate_request(req(TODAY), ZONES, today=TODAY)["date"] == "2026-12-20"


def test_tomorrow_is_allowed():
    assert validate_request(req(TODAY + timedelta(days=1)), ZONES, today=TODAY)["date"] == "2026-12-21"


def test_a_shared_plan_keeps_its_past_day():
    """A share link re-times named places on the day they were planned for, so an old link still opens."""
    out = validate_request(req(TODAY - timedelta(days=30), place_ids=["fort"]), ZONES, today=TODAY)
    assert out["date"] == "2026-11-20"


@pytest.mark.parametrize("utc,expected", [
    (datetime(2026, 12, 19, 18, 29, tzinfo=timezone.utc), date(2026, 12, 19)),  # 23:59 in India
    (datetime(2026, 12, 19, 18, 30, tzinfo=timezone.utc), date(2026, 12, 20)),  # 00:00 in India, still the 19th in UTC
])
def test_today_is_india_time(utc, expected):
    assert ist_today(utc) == expected


def test_api_refuses_a_past_date_with_400():
    yesterday = (ist_today() - timedelta(days=1)).isoformat()
    r = post(client(PLACES), body(date=yesterday))
    assert r.status_code == 400
    err = r.get_json()["error"]
    assert err["code"] == "invalid_parameter"
    assert err["message"].startswith(f"date: {yesterday} has already passed in India; pick today (")


def test_api_accepts_today():
    r = post(client(PLACES), body(date=ist_today().isoformat()))
    assert r.status_code == 200

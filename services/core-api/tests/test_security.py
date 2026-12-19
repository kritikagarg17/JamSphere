"""Rate limiting, request size and shape limits, security headers, and shared plans (place_ids)."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
import app as app_module  # noqa: E402
from app import MAX_BODY_BYTES, create_app  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from planner import plan_sequence  # noqa: E402
from ratelimit import RateLimiter, Rule, client_ip, trusted_hops  # noqa: E402
from tests.test_itinerary_api import AREAS, BN, M, WED, body, dead_url, place  # noqa: E402


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def make(places=(), limiter=None, hops=0):
    app = create_app(place_repository=InMemoryPlaceRepository(list(places)), travel_matrix=M, area_zone_map=AREAS,
                     rate_limiter=limiter, trusted_proxy_hops=hops)
    app.config["AI_SERVICE_URL"] = dead_url()
    app.config["AI_TIMEOUT_S"] = 0.3
    return app.test_client()


def tight(capacity=2, clock=None, max_ips=10_000):
    rules = (("POST", "/api/itinerary", Rule("itinerary", 1, 60)), (None, "/", Rule("default", capacity, 60)))
    return RateLimiter(rules=rules, max_ips=max_ips, clock=clock or Clock())


# --- rate limiting --------------------------------------------------------------

def test_over_the_limit_gets_429_in_the_api_error_shape():
    c = make(limiter=tight(capacity=2))
    assert [c.get("/api/zones").status_code for _ in range(2)] == [200, 200]
    r = c.get("/api/zones")
    assert r.status_code == 429
    assert r.get_json() == {"error": {"code": "rate_limited", "message": "Too many requests. Try again in 30 seconds."}}
    assert r.headers["Retry-After"] == "30"


def test_tokens_come_back_with_time():
    clock = Clock()
    c = make(limiter=tight(capacity=1, clock=clock))
    assert c.get("/api/zones").status_code == 200
    assert c.get("/api/zones").status_code == 429
    clock.t += 60
    assert c.get("/api/zones").status_code == 200


def test_itinerary_has_its_own_tighter_limit():
    c = make([place("fort")], limiter=tight(capacity=50))
    assert c.post("/api/itinerary", json=body()).status_code == 200
    assert c.post("/api/itinerary", json=body()).status_code == 429
    assert c.get("/api/zones").status_code == 200  # reads still have their own budget


def test_health_is_never_limited():
    c = make(limiter=tight(capacity=1))
    assert all(c.get("/health").status_code == 200 for _ in range(5))
    assert c.get("/api/zones").status_code == 200


def test_health_deps_is_limited_but_health_is_not():
    c = make(limiter=tight(capacity=1))
    assert c.get("/health/deps").status_code == 200
    assert c.get("/health/deps").status_code == 429
    assert c.get("/health").status_code == 200


def test_health_deps_asks_ai_service_at_most_once_per_30_seconds(monkeypatch):
    calls = []

    class Up:
        ok = True

    monkeypatch.setattr(app_module.requests, "get", lambda *a, **k: calls.append(1) or Up())
    now = [1000.0]
    monkeypatch.setattr(app_module.time, "monotonic", lambda: now[0])
    c = make(limiter=RateLimiter(rules=()))
    assert [c.get("/health/deps").get_json()["ai_service"] for _ in range(5)] == ["up"] * 5
    assert len(calls) == 1
    now[0] += app_module.DEPS_CACHE_S
    c.get("/health/deps")
    assert len(calls) == 2


def test_requests_are_logged_without_query_body_or_ip(caplog):
    caplog.set_level("INFO", logger="core-api.requests")
    c = make([place("fort")], limiter=tight(capacity=1))
    c.get("/api/zones?secret=hidden-value", headers={"X-Forwarded-For": "203.0.113.9"})
    c.get("/api/zones?secret=hidden-value")
    c.post("/api/itinerary", json={**body(), "secret_field": "hidden-body"})
    lines = [r for r in caplog.records if r.name == "core-api.requests"]
    assert [(r.levelname, r.getMessage().split()[:3]) for r in lines] == [
        ("INFO", ["GET", "/api/zones", "200"]), ("WARNING", ["GET", "/api/zones", "429"]),
        ("WARNING", ["POST", "/api/itinerary", "400"])]
    assert all(r.getMessage().endswith("ms") for r in lines)
    assert "hidden" not in caplog.text and "203.0.113.9" not in caplog.text


def test_log_path_has_no_control_characters():
    assert app_module._safe_path("/api/places/a\nFAKE 200") == "/api/places/a?FAKE 200"
    assert len(app_module._safe_path("/" + "a" * 500)) == 200


def test_limits_are_per_ip():
    c = make(limiter=tight(capacity=1))
    assert c.get("/api/zones", environ_base={"REMOTE_ADDR": "10.0.0.1"}).status_code == 200
    assert c.get("/api/zones", environ_base={"REMOTE_ADDR": "10.0.0.1"}).status_code == 429
    assert c.get("/api/zones", environ_base={"REMOTE_ADDR": "10.0.0.2"}).status_code == 200


def test_spoofed_forwarded_for_is_ignored_with_no_trusted_proxy():
    c = make(limiter=tight(capacity=1), hops=0)
    assert c.get("/api/zones", headers={"X-Forwarded-For": "1.1.1.1"}).status_code == 200
    # A new fake address each time does not buy a new budget: the socket address is what counts.
    assert c.get("/api/zones", headers={"X-Forwarded-For": "2.2.2.2"}).status_code == 429


def test_with_one_trusted_hop_only_the_proxy_appended_entry_counts():
    c = make(limiter=tight(capacity=1), hops=1)
    env = {"REMOTE_ADDR": "10.9.9.9"}  # the proxy
    first = c.get("/api/zones", environ_base=env, headers={"X-Forwarded-For": "6.6.6.6, 203.0.113.7"})
    assert first.status_code == 200
    # Same real client, a different forged left-hand entry: still limited.
    again = c.get("/api/zones", environ_base=env, headers={"X-Forwarded-For": "7.7.7.7, 203.0.113.7"})
    assert again.status_code == 429
    other = c.get("/api/zones", environ_base=env, headers={"X-Forwarded-For": "203.0.113.8"})
    assert other.status_code == 200


@pytest.mark.parametrize("header,hops,expected", [
    (None, 1, "10.0.0.1"),
    ("", 1, "10.0.0.1"),
    ("not-an-ip", 1, "10.0.0.1"),
    ("1.2.3.4", 2, "10.0.0.1"),            # fewer entries than trusted hops
    ("9.9.9.9, 1.2.3.4, 5.6.7.8", 2, "1.2.3.4"),
    (" 2001:db8::1 ", 1, "2001:db8::1"),
    ("1.1.1.1," * 400, 1, "10.0.0.1"),     # too long to parse
    ("1.2.3.4", 0, "10.0.0.1"),
])
def test_client_ip(header, hops, expected):
    assert client_ip("10.0.0.1", header, hops) == expected


@pytest.mark.parametrize("raw,ok", [("0", 0), ("1", 1), (" 2 ", 2)])
def test_trusted_hops_reads_env_values(raw, ok):
    assert trusted_hops(raw) == ok


@pytest.mark.parametrize("raw", ["-1", "6", "one", ""])
def test_trusted_hops_rejects_bad_values(raw):
    with pytest.raises(ValueError):
        trusted_hops(raw)


def test_tracked_ips_are_capped():
    limiter = tight(capacity=5, max_ips=3)
    rule = limiter.rule_for("GET", "/api/zones")
    for n in range(10):
        limiter.hit(rule, f"10.0.0.{n}")
    assert limiter.tracked() == 3


def test_default_limits_leave_room_for_normal_use():
    c = make()
    assert all(c.get("/api/zones").status_code == 200 for _ in range(60))


# --- request size and shape -------------------------------------------------------

def test_body_over_the_limit_is_413_in_the_error_shape():
    c = make([place("fort")])
    r = c.post("/api/itinerary", data="x" * (MAX_BODY_BYTES + 1), content_type="application/json")
    assert r.status_code == 413
    assert r.get_json()["error"]["code"] == "body_too_large"


def test_unknown_body_field_is_refused():
    r = make([place("fort")]).post("/api/itinerary", json=body(is_admin=True))
    assert r.status_code == 400
    assert r.get_json()["error"]["code"] == "unknown_field"


def test_prototype_keys_are_just_unknown_fields():
    r = make([place("fort")]).post("/api/itinerary", json=body(__proto__={"x": 1}))
    assert r.status_code == 400 and r.get_json()["error"]["code"] == "unknown_field"


@pytest.mark.parametrize("over", [
    {"interests": ["heritage"] * 21},
    {"interests": ["h" * 81]},
    {"exclude_ids": ["x"] * 201},
    {"group": ["friends"] * 6},
    {"start_zone": "z" * 5000},
    {"max_stops": "3"},
    {"date": 20261216},
])
def test_oversized_or_mistyped_fields_are_400(over):
    r = make([place("fort")]).post("/api/itinerary", json=body(**over))
    assert r.status_code == 400
    assert len(r.get_json()["error"]["message"]) < 300


def test_long_query_param_is_400():
    r = make().get("/api/places", query_string={"q": "a" * 101})
    assert r.status_code == 400 and r.get_json()["error"]["code"] == "invalid_parameter"


@pytest.mark.parametrize("query", [{"max_fee": "9" * 50}, {"offset": "100001"}])
def test_numbers_are_bounded(query):
    assert make().get("/api/places", query_string=query).status_code == 400


def test_long_ids_are_404_without_echo():
    for path in ("/api/places/" + "a" * 500, "/api/story/" + "b" * 500):
        r = make().get(path)
        assert r.status_code == 404
        assert "aaaa" not in r.get_data(as_text=True) and "bbbb" not in r.get_data(as_text=True)


def test_long_zone_is_400():
    r = make().get("/api/travel", query_string={"from_zone": "z" * 81, "to_zone": BN})
    assert r.status_code == 400


def test_errors_carry_no_stack_trace():
    app = create_app(place_repository=InMemoryPlaceRepository([]), travel_matrix=M, area_zone_map=AREAS)

    @app.get("/boom")
    def boom():
        raise RuntimeError("secret internal detail")

    r = app.test_client().get("/boom")
    assert r.status_code == 500
    text = r.get_data(as_text=True)
    assert "secret internal detail" not in text and "Traceback" not in text
    assert r.get_json()["error"]["code"] == "internal_error"


def test_responses_say_nosniff():
    assert make().get("/api/zones").headers["X-Content-Type-Options"] == "nosniff"


def test_debug_is_off_by_default():
    assert app_module.app.debug is False
    assert create_app().debug is False


# --- shared plans: place_ids -------------------------------------------------------

SHARED = [place("fort"), place("museum", lat=22.80), place("temple", area="Sakchi", minutes=30),
          place("night-market", hours=("18:00-22:00",))]


def shared(c, ids, **over):
    return c.post("/api/itinerary", json=body(place_ids=ids, **over))


def test_shared_plan_keeps_order_and_is_retimed_by_the_server():
    r = shared(make(SHARED), ["temple", "fort"])
    assert r.status_code == 200
    data = r.get_json()
    assert [s["id"] for s in data["itinerary"]["stops"] if s["kind"] == "visit"] == ["temple", "fort"]
    assert data["source"] == "shared"
    assert all(leg["fare_inr"]["high"] is not None for leg in data["itinerary"]["legs"])


def test_shared_plan_ignores_unknown_ids_without_echoing_them():
    r = shared(make(SHARED), ["fort", "<script>alert(1)</script>", "nope"])
    data = r.get_json()
    assert r.status_code == 200
    assert [s["id"] for s in data["itinerary"]["stops"] if s["kind"] == "visit"] == ["fort"]
    assert "2 places in the link could not be found" in " ".join(data["notes"])
    assert "<script>" not in " ".join(data["notes"])


def test_shared_plan_drops_a_place_closed_at_that_time():
    data = shared(make(SHARED), ["fort", "night-market"]).get_json()
    assert [s["id"] for s in data["itinerary"]["stops"] if s["kind"] == "visit"] == ["fort"]
    assert data["dropped"][0]["id"] == "night-market"


def test_shared_plan_needs_no_interests():
    assert shared(make(SHARED), ["fort"], interests=[]).status_code == 200


@pytest.mark.parametrize("ids", [[], [f"p{n}" for n in range(31)], ["fort", "fort"], "fort", [1]])
def test_shared_plan_rejects_bad_lists(ids):
    assert shared(make(SHARED), ids).status_code == 400


def test_plan_sequence_respects_the_end_time():
    long = [{**place(f"p{n}", minutes=120), "zone": BN} for n in range(6)]
    out = plan_sequence(long, {"date": WED, "start": "09:00", "end": "13:00", "start_zone": BN, "group": ["solo"]}, M)
    assert len(out["stops"]) < 6
    assert out["finish"] <= "13:00"
    assert {d["reason"] for d in out["dropped"]} == {"out_of_time"}


def test_plan_sequence_empty():
    out = plan_sequence([], {"date": WED, "start": "09:00", "end": "13:00", "start_zone": BN}, M)
    assert out["stops"] == [] and out["legs"] == []

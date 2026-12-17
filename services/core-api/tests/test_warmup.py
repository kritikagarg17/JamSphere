"""Deploy prep: a sleeping ai-service is woken in the background; plans and /health never wait for it."""
import socket
import sys
import threading
import time
from pathlib import Path

import pytest
import requests

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from recommend import config, recommend, warmup  # noqa: E402
sys.path.insert(0, str(Path(__file__).parent))
from test_itinerary_api import body, client, place  # noqa: E402
from test_recommend_client import PLACES, QUERY, assert_baseline, fake, reply  # noqa: E402,F401


@pytest.fixture(autouse=True)
def fresh():
    warmup.reset()
    yield
    warmup.reset()


@pytest.fixture
def slow_get(monkeypatch):
    """Replace requests.get in the warm-up with a call that blocks until released, recording the URL."""
    calls, release = [], threading.Event()

    def fake_get(url, timeout):
        calls.append((url, timeout))
        release.wait(5)
    monkeypatch.setattr(warmup.requests, "get", fake_get)
    yield calls, release
    release.set()


def test_wake_pings_health_in_background_and_returns_at_once(slow_get):
    calls, release = slow_get
    start = time.monotonic()
    thread = warmup.wake("http://ai.example/")
    assert time.monotonic() - start < 0.2
    time.sleep(0.05)
    assert calls == [("http://ai.example/health", config.WARMUP_TIMEOUT_S)]
    release.set()
    thread.join(1)


def test_wake_runs_one_at_a_time_and_is_throttled(slow_get):
    calls, release = slow_get
    clock = [100.0]
    first = warmup.wake("http://ai.example", now=lambda: clock[0])
    assert first is not None
    assert warmup.wake("http://ai.example", now=lambda: clock[0]) is None  # still in flight
    release.set()
    first.join(1)
    clock[0] += config.WARMUP_INTERVAL_S - 1
    assert warmup.wake("http://ai.example", now=lambda: clock[0]) is None  # too soon
    clock[0] += 2
    again = warmup.wake("http://ai.example", now=lambda: clock[0])
    assert again is not None
    again.join(1)
    assert len(calls) == 2


def test_wake_never_raises_when_ai_service_is_down(monkeypatch):
    def boom(*a, **k):
        raise requests.ConnectionError("down")
    monkeypatch.setattr(warmup.requests, "get", boom)
    warmup.wake("http://ai.example").join(1)
    assert warmup.wake("http://ai.example") is None  # throttled, but the in-flight flag was cleared
    assert not warmup._in_flight


def test_slow_ai_service_falls_back_and_triggers_warmup(fake, monkeypatch):
    """The plan path: ai-service slower than the timeout -> basic ranking now, warm-up for next time."""
    woken = []
    monkeypatch.setattr(warmup, "wake", lambda url: woken.append(url))
    url, _ = fake(lambda h, b: (time.sleep(1.5), reply(h, 200, {"results": []})))
    start = time.monotonic()
    out = recommend(PLACES, QUERY, url, timeout=0.2)
    assert time.monotonic() - start < 1.0
    assert_baseline(out, "timeout")
    assert woken == [url]


def test_unreachable_ai_service_triggers_warmup(monkeypatch):
    woken = []
    monkeypatch.setattr(warmup, "wake", lambda url: woken.append(url))
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    assert_baseline(recommend(PLACES, QUERY, f"http://127.0.0.1:{port}"), "connection_error")
    assert woken == [f"http://127.0.0.1:{port}"]


def test_bad_answer_from_awake_ai_service_does_not_trigger_warmup(fake, monkeypatch):
    woken = []
    monkeypatch.setattr(warmup, "wake", lambda url: woken.append(url))
    url, _ = fake(lambda h, b: reply(h, 500, {"detail": "boom"}))
    assert_baseline(recommend(PLACES, QUERY, url), "http_500")
    assert woken == []


def test_itinerary_with_sleeping_ai_service_uses_basic_ranking_with_note(monkeypatch):
    """End to end through POST /api/itinerary: timeout -> baseline + the existing fallback fields."""
    woken = []
    monkeypatch.setattr(warmup, "wake", lambda url: woken.append(url))

    def timeout(*a, **k):
        raise requests.Timeout("asleep")
    monkeypatch.setattr("recommend.client.requests.post", timeout)
    r = client([place("old-fort")], ai_url="http://ai.example").post("/api/itinerary", json=body())
    assert r.status_code == 200, r.get_json()
    out = r.get_json()
    assert out["source"] == "baseline"
    assert out["fallback_reason"] == "timeout"
    assert out["note"]
    assert woken == ["http://ai.example"]


def test_health_wakes_ai_service_without_waiting(slow_get):
    calls, release = slow_get
    app = create_app()
    app.config["AI_SERVICE_URL"] = "http://ai.example"
    start = time.monotonic()
    r = app.test_client().get("/health")
    assert time.monotonic() - start < 0.5  # the fake warm-up blocks; /health must not
    assert r.status_code == 200 and r.get_json()["status"] == "ok"
    time.sleep(0.05)
    assert calls == [("http://ai.example/health", config.WARMUP_TIMEOUT_S)]
    assert app.test_client().get("/health").status_code == 200  # second call: throttled, still fast
    assert len(calls) == 1

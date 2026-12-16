import sys
from pathlib import Path

import requests

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402


def client():
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def test_health():
    r = client().get("/health")
    assert r.status_code == 200
    assert r.get_json()["status"] == "ok"


def test_places_endpoint_returns_list():
    r = client().get("/api/places")
    assert r.status_code == 200
    body = r.get_json()
    assert body["count"] == len(body["places"])


def test_core_api_stays_healthy_when_ai_service_is_down(monkeypatch):
    """Graceful degradation (CLAUDE.md rule 2): an unreachable ai-service must not break core-api."""
    def boom(*args, **kwargs):
        raise requests.ConnectionError("ai-service unreachable")

    monkeypatch.setattr(requests, "get", boom)
    r = client().get("/health/deps")
    assert r.status_code == 200
    assert r.get_json()["ai_service"] == "down"


def test_ai_service_timeout_is_reported_as_down(monkeypatch):
    def slow(*args, **kwargs):
        raise requests.Timeout("too slow")

    monkeypatch.setattr(requests, "get", slow)
    r = client().get("/health/deps")
    assert r.status_code == 200
    assert r.get_json()["ai_service"] == "down"

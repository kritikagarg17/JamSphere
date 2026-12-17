"""Rate limiting, body size cap and error bodies for ai-service."""
import sys
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))
from main import app  # noqa: E402
from ratelimit import LimitMiddleware, RateLimiter, Rule, client_ip  # noqa: E402

CANDIDATE = {"id": "fort", "name": "Fort", "tags": ["heritage"]}


def limited(capacity=2, hops=0, max_body=1024):
    inner = FastAPI()

    @inner.get("/health")
    def health():
        return {"ok": True}

    @inner.post("/recommend")
    async def rec(payload: dict):
        return {"n": len(payload)}

    rules = ((None, "/", Rule("default", capacity, 60)),)
    return TestClient(LimitMiddleware(inner, limiter=RateLimiter(rules=rules), hops=hops, max_body=max_body))


def test_429_uses_the_api_error_shape():
    c = limited(capacity=1)
    assert c.post("/recommend", json={}).status_code == 200
    r = c.post("/recommend", json={})
    assert r.status_code == 429
    assert r.json() == {"error": {"code": "rate_limited", "message": "Too many requests. Try again in 60 seconds."}}
    assert r.headers["retry-after"] == "60"


def test_health_is_exempt():
    c = limited(capacity=1)
    assert all(c.get("/health").status_code == 200 for _ in range(5))


def test_spoofed_forwarded_for_does_not_reset_the_budget():
    c = limited(capacity=1, hops=0)
    assert c.post("/recommend", json={}, headers={"X-Forwarded-For": "1.1.1.1"}).status_code == 200
    assert c.post("/recommend", json={}, headers={"X-Forwarded-For": "2.2.2.2"}).status_code == 429


def test_one_trusted_hop_reads_the_last_entry():
    c = limited(capacity=1, hops=1)
    assert c.post("/recommend", json={}, headers={"X-Forwarded-For": "6.6.6.6, 203.0.113.7"}).status_code == 200
    assert c.post("/recommend", json={}, headers={"X-Forwarded-For": "7.7.7.7, 203.0.113.7"}).status_code == 429
    assert c.post("/recommend", json={}, headers={"X-Forwarded-For": "203.0.113.9"}).status_code == 200


def test_client_ip_falls_back_on_garbage():
    assert client_ip("10.0.0.1", "nonsense", 1) == "10.0.0.1"


def test_declared_body_over_the_cap_is_413():
    r = limited(max_body=100).post("/recommend", content=b"{" + b" " * 200 + b"}", headers={"content-type": "application/json"})
    assert r.status_code == 413 and r.json()["error"]["code"] == "body_too_large"


def test_streamed_body_over_the_cap_is_413():
    def chunks():
        yield b'{"a": "'
        yield b"x" * 300
        yield b'"}'
    r = limited(max_body=100).post("/recommend", content=chunks(), headers={"content-type": "application/json"})
    assert r.status_code == 413


client = TestClient(app)


def test_validation_error_does_not_echo_input():
    r = client.post("/recommend", json={"candidates": [{"id": "x", "name": "<script>secret</script>", "tags": 5}]})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "invalid_body"
    assert "secret" not in r.text and "pydantic" not in r.text


@pytest.mark.parametrize("payload", [
    {"candidates": [CANDIDATE], "is_admin": True},
    {"candidates": [CANDIDATE], "interests": ["x" * 81]},
    {"candidates": [{**CANDIDATE, "description": "d" * 5001}]},
    {"candidates": [{**CANDIDATE, "id": "i" * 101}]},
    {"candidates": [CANDIDATE], "exclude_ids": ["a"] * 1001},
])
def test_oversized_or_unknown_fields_are_422(payload):
    assert client.post("/recommend", json=payload).status_code == 422


def test_unknown_route_uses_error_shape():
    r = client.get("/nope")
    assert r.status_code == 404 and r.json()["error"]["code"] == "not_found"


def test_docs_and_debug():
    assert app.debug is False

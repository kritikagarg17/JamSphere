"""S2-2: core-api recommender client falls back to the baseline whenever ai-service misbehaves."""
import json
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from ranking import rank as baseline_rank  # noqa: E402
from recommend import config, recommend  # noqa: E402

PLACES = [
    {"id": "dosa", "name": "Dosa Hut", "category": ["food"], "tags": ["dosa"], "description": "",
     "access": "regular", "kid_friendly": True, "senior_friendly": True, "avoid_season": [],
     "iconic": False, "local_favorite": True, "hidden_gem": False},
    {"id": "fort", "name": "Old Fort", "category": ["heritage"], "tags": ["heritage"], "description": "",
     "access": "exterior_only", "kid_friendly": True, "senior_friendly": False, "avoid_season": [],
     "iconic": True, "local_favorite": False, "hidden_gem": False},
    {"id": "fair", "name": "Fair", "category": ["food"], "tags": ["food"], "description": "",
     "access": "event_based", "kid_friendly": True, "senior_friendly": True, "avoid_season": [],
     "iconic": False, "local_favorite": False, "hidden_gem": False},
]
QUERY = {"interests": ["food", "heritage"], "group": [], "month": "dec"}


def serve(handler_fn):
    """Start a local HTTP server whose POST handler is handler_fn(handler, body). Returns (url, server)."""
    class H(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            H.received.append(body)
            H.tokens.append(self.headers.get("X-Service-Token"))
            handler_fn(self, body)

        def log_message(self, *a):
            pass

    H.received, H.tokens = [], []
    server = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}", server, H.received


def reply(handler, status, body, content_type="application/json"):
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", content_type)
    handler.send_header("Content-Length", str(len(data)))
    handler.end_headers()
    handler.wfile.write(data)


@pytest.fixture
def fake():
    servers = []

    def start(fn):
        url, server, received = serve(fn)
        servers.append(server)
        start.tokens = server.RequestHandlerClass.tokens
        return url, received
    yield start
    for s in servers:
        s.shutdown()


def assert_baseline(out, reason_prefix):
    assert out["source"] == "baseline"
    assert out["fallback_reason"] == reason_prefix  # a fixed code: details stay in the server log
    expected = baseline_rank(PLACES, QUERY)
    assert [r["id"] for r in out["results"]] == [r["id"] for r in expected]
    assert [r["matched_terms"] for r in out["results"]] == [r["matched"] for r in expected]


# --- happy path ------------------------------------------------------------------

def test_good_response_marks_source_recommender(fake):
    url, received = fake(lambda h, b: reply(h, 200, {"results": [
        {"id": "fort", "score": 0.41, "matched_terms": ["heritage"]},
        {"id": "dosa", "score": 0.2, "matched_terms": ["food"]}]}))
    out = recommend(PLACES, QUERY, url)
    assert out["source"] == "recommender" and out["fallback_reason"] is None
    assert [(r["id"], r["access"]) for r in out["results"]] == [("fort", "exterior_only"), ("dosa", "regular")]
    sent = received[0]
    assert [c["id"] for c in sent["candidates"]] == ["dosa", "fort"]  # event_based never sent
    assert set(sent["candidates"][0]) == set(config.CANDIDATE_FIELDS)


def test_hard_rules_applied_before_the_call(fake):
    url, received = fake(lambda h, b: reply(h, 200, {"results": []}))
    recommend(PLACES, {**QUERY, "group": ["seniors"]}, url)
    assert [c["id"] for c in received[0]["candidates"]] == ["dosa"]


# --- fallback --------------------------------------------------------------------

def test_ai_service_down_falls_back():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    out = recommend(PLACES, QUERY, f"http://127.0.0.1:{port}")
    assert_baseline(out, "connection_error")


def test_ai_service_slow_falls_back_within_timeout(fake):
    url, _ = fake(lambda h, b: (time.sleep(1.5), reply(h, 200, {"results": []})))
    start = time.monotonic()
    out = recommend(PLACES, QUERY, url, timeout=0.2)
    assert time.monotonic() - start < 1.0
    assert_baseline(out, "timeout")


@pytest.mark.parametrize("status,body,reason", [
    (500, {"detail": "boom"}, "http_500"),
    (422, {"detail": []}, "http_422"),
    (429, {"error": {"code": "rate_limited", "message": "Too many requests."}}, "http_429"),
    (200, b"<html>not json</html>", "bad_response"),
    (200, {"ranked": []}, "bad_response"),
    (200, {"results": [{"id": "invented-place", "score": 0.9, "matched_terms": []}]}, "bad_response"),
    (200, {"results": [{"id": "fair", "score": 0.9, "matched_terms": []}]}, "bad_response"),
    (200, {"results": [{"id": "dosa", "score": "high", "matched_terms": []}]}, "bad_response"),
    (200, {"results": [{"id": "dosa", "score": 0.5}]}, "bad_response"),
    (200, {"results": [{"id": "dosa", "score": 0.5, "matched_terms": []},
                       {"id": "dosa", "score": 0.4, "matched_terms": []}]}, "bad_response"),
])
def test_ai_service_garbage_falls_back(fake, status, body, reason):
    url, _ = fake(lambda h, b: reply(h, status, body))
    assert_baseline(recommend(PLACES, QUERY, url), reason)


def test_timeout_constant_defaults_to_4_seconds():
    """Short enough that a plan never waits for a sleeping free-tier ai-service."""
    assert config.DEFAULT_TIMEOUT_S == 4.0


def test_bad_query_raises_before_any_call():
    with pytest.raises(ValueError):
        recommend(PLACES, {"group": ["pets"]}, "http://127.0.0.1:9")


# --- service token and response detail ----------------------------------------------

def test_service_token_is_sent_in_its_header(fake, monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "test-only-token")
    url, _ = fake(lambda h, b: reply(h, 200, {"results": []}))
    recommend(PLACES, QUERY, url)
    assert fake.tokens == ["test-only-token"]


def test_no_token_configured_sends_no_header(fake, monkeypatch):
    monkeypatch.delenv("AI_SERVICE_TOKEN", raising=False)
    url, _ = fake(lambda h, b: reply(h, 200, {"results": []}))
    recommend(PLACES, QUERY, url)
    assert fake.tokens == [None]


def test_refused_token_falls_back_to_baseline(fake, monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "wrong-token")
    url, _ = fake(lambda h, b: reply(h, 401, {"error": {"code": "unauthorized", "message": "x"}}))
    assert_baseline(recommend(PLACES, QUERY, url), "http_401")


def test_fallback_reason_never_echoes_ai_service_output_or_exception_names(fake, caplog):
    url, _ = fake(lambda h, b: reply(h, 200, {"results": [{"id": "<b>made-up</b>", "score": 1, "matched_terms": []}]}))
    caplog.set_level("WARNING")
    out = recommend(PLACES, QUERY, url)
    assert out["fallback_reason"] == "bad_response" and "made-up" not in json.dumps(out)
    assert "made-up" in caplog.text  # kept for the operator, in the server log only

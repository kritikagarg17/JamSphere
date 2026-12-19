"""POST /api/parse-query: shape, validation, its own rate limit, and that the sentence is never logged."""
import logging
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from query.parser import IST  # noqa: E402
from ratelimit import DEFAULT_RULES, RateLimiter  # noqa: E402


def place(pid, **over):
    """Fictional fixture place, not real data."""
    return {"id": pid, "name": pid, "tags": [], "category": [], "description": None, "access": "regular", **over}


PLACES = [place("a", tags=["lake", "park"]), place("b", tags=["temple"]), place("c", tags=["hills"])]


def make(limiter=None):
    app = create_app(place_repository=InMemoryPlaceRepository(PLACES), rate_limiter=limiter)
    app.config["QUERY_CLOCK"] = lambda: datetime(2026, 12, 19, 10, 0, tzinfo=IST)
    return app


def post(client, body):
    return client.post("/api/parse-query", json=body)


def test_parses_and_returns_chips():
    r = post(make().test_client(), {"text": "lakes with kids on Sunday, no temples"})
    assert r.status_code == 200
    body = r.get_json()
    assert body["understood"]["interests"] == ["lake"]
    assert body["understood"]["group"] == ["kids"]
    assert body["understood"]["date"] == "2026-12-20"
    assert [d["value"] for d in body["declined"]] == ["temple"]
    assert set(body) == {"understood", "chips", "declined", "ignored", "truncated", "nothing_understood", "prompt"}


def test_interest_words_come_from_get_api_interests():
    # No fixture place mentions museums, so GET /api/interests leaves it out and the parser reports it as ignored.
    client = make().test_client()
    served = {i["id"] for i in client.get("/api/interests").get_json()["interests"]}
    assert "museum" not in served
    body = post(client, {"text": "museums and hills"}).get_json()
    assert body["understood"]["interests"] == ["hills"]
    assert "museums" in [i["word"] for i in body["ignored"]]


def test_vague_sentence_returns_nothing():
    text = ("यार मुझे चाहिए कि तुम ये काम करके दो बट यार वो भी बात है ना कि मुझे ट्राई नहीं करना है "
            "तो तुम देख लो आई डोंट वांट टू डू दिस")
    body = post(make().test_client(), {"text": text}).get_json()
    assert body["nothing_understood"] is True and body["chips"] == [] and body["prompt"]


def test_empty_text_is_fine():
    body = post(make().test_client(), {"text": ""}).get_json()
    assert body["nothing_understood"] is True


def test_bad_bodies():
    c = make().test_client()
    assert post(c, {"text": 5}).status_code == 400
    assert post(c, {"q": "lakes"}).status_code == 400
    assert post(c, {"text": "lakes", "extra": 1}).status_code == 400
    assert post(c, ["lakes"]).status_code == 400
    assert c.post("/api/parse-query", data="lakes", content_type="text/plain").status_code == 400
    assert c.get("/api/parse-query").status_code == 405
    assert post(c, {"text": "x" * 20_000}).status_code == 413  # body cap, before parsing


def test_long_text_is_truncated():
    body = post(make().test_client(), {"text": "lakes " * 200}).get_json()
    assert body["truncated"] is True and body["understood"]["interests"] == ["lake"]


def test_own_stricter_rate_limit():
    rule = next(r for m, p, r in DEFAULT_RULES if p == "/api/parse-query")
    itinerary = next(r for m, p, r in DEFAULT_RULES if p == "/api/itinerary")
    assert rule.capacity < itinerary.capacity
    c = make(RateLimiter(clock=lambda: 0.0)).test_client()
    codes = [post(c, {"text": "lakes"}).status_code for _ in range(rule.capacity + 1)]
    assert codes[:-1] == [200] * rule.capacity and codes[-1] == 429
    # Other endpoints keep their own buckets.
    assert c.get("/api/interests").status_code == 200


def test_sentence_is_never_logged(caplog):
    secret = "mandir aur jheel SECRET-SENTENCE-मंदिर"
    with caplog.at_level(logging.DEBUG):
        post(make().test_client(), {"text": secret})
        post(make().test_client(), {"text": 7})
    logged = "\n".join(r.getMessage() for r in caplog.records)
    assert "SECRET" not in logged and "मंदिर" not in logged and "jheel" not in logged
    assert "/api/parse-query" in logged  # the request line itself is logged, without the body


def test_nothing_is_stored_between_requests():
    app = make()
    c = app.test_client()
    post(c, {"text": "lakes STORED-CHECK"})
    dump = repr(app.extensions) + repr(dict(app.config))
    assert "STORED-CHECK" not in dump

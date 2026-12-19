"""ai-service /explain: provider interface, daily cap and fallbacks. FAKE providers only: no real API call."""
import io
import json
import socket
import sys
import urllib.error
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))
from conftest import AUTH  # noqa: E402
from explain import (CloudflareProvider, ExplainRequest, Provider, ProviderError, ProviderNotConfigured,  # noqa: E402
                     ProviderTimeout, explain, make_provider)
from main import app  # noqa: E402
from usage import DailyCap, cap_from_env  # noqa: E402

REQ = ExplainRequest(stops=[{"id": "fort", "name": "Fort", "note": "Open 09:00-17:00. Free entry."},
                            {"id": "lake", "name": "Lake", "note": "Unverified: confirm hours before you go."}])


class FakeProvider(Provider):
    name = "fake"

    def __init__(self, answer=None, error=None):
        self.answer, self.error, self.calls = answer, error, []

    def complete(self, system, user):
        self.calls.append((system, user))
        if self.error:
            raise self.error
        return self.answer


def run(provider, cap=None, enabled=True):
    return explain(REQ, provider_factory=lambda: provider, cap=cap or DailyCap(limit=15), enabled=enabled)


def test_disabled_by_default_makes_no_call(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    fake = FakeProvider(answer="{}")
    assert explain(REQ, provider_factory=lambda: fake, cap=DailyCap(limit=15)) == {"status": "disabled", "rewrites": {}}
    assert fake.calls == []


def test_one_call_per_plan_with_only_stop_data():
    fake = FakeProvider(answer='Sure! {"fort": "Open 09:00-17:00, and free to enter.", "lake": "Unverified: confirm hours."}')
    out = run(fake)
    assert out["status"] == "ok"
    assert out["rewrites"] == {"fort": "Open 09:00-17:00, and free to enter.", "lake": "Unverified: confirm hours."}
    assert len(fake.calls) == 1
    sent = json.loads(fake.calls[0][1])
    assert sent == [{"id": s.id, "name": s.name, "note": s.note} for s in REQ.stops]


def test_unknown_ids_in_answer_are_dropped():
    out = run(FakeProvider(answer='{"fort": "Nice fort.", "invented-place": "Go here instead"}'))
    assert out["rewrites"] == {"fort": "Nice fort."}


@pytest.mark.parametrize("answer", ["not json at all", "[1, 2]", '{"other": "x"}', '{"fort": 3}'])
def test_unparsable_answer_is_rejected(answer):
    assert run(FakeProvider(answer=answer)) == {"status": "rejected", "rewrites": {}}


@pytest.mark.parametrize("error, status", [(ProviderTimeout("timeout"), "timeout"), (ProviderError("http_500"), "error")])
def test_provider_failures_map_to_codes(error, status):
    assert run(FakeProvider(error=error)) == {"status": status, "rewrites": {}}


def test_not_configured_reads_as_disabled():
    def factory():
        raise ProviderNotConfigured("missing_credentials")
    assert explain(REQ, provider_factory=factory, cap=DailyCap(limit=5), enabled=True)["status"] == "disabled"


def test_cap_stops_calls_and_resets_at_utc_midnight():
    day = [date(2026, 12, 19)]
    cap = DailyCap(limit=2, today=lambda: day[0])
    fake = FakeProvider(answer='{"fort": "ok"}')
    assert [run(fake, cap)["status"] for _ in range(3)] == ["ok", "ok", "cap"]
    assert len(fake.calls) == 2
    day[0] = date(2026, 12, 20)
    assert run(fake, cap)["status"] == "ok"
    assert cap.used() == 1


def test_failed_calls_still_count_toward_the_cap():
    cap = DailyCap(limit=1)
    run(FakeProvider(error=ProviderTimeout("timeout")), cap)
    assert run(FakeProvider(answer='{"fort": "ok"}'), cap)["status"] == "cap"


@pytest.mark.parametrize("raw, expected", [("", 15), ("40", 40), ("-3", 0), ("lots", 15)])
def test_cap_from_env(raw, expected):
    assert cap_from_env(raw) == expected


def test_make_provider_needs_keys_and_known_name(monkeypatch):
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    with pytest.raises(ProviderNotConfigured):
        make_provider("cloudflare")
    with pytest.raises(ProviderNotConfigured):
        make_provider("nobody")


class FakeOpener:
    """Stands in for urllib's urlopen: nothing leaves the machine."""

    def __init__(self, body=None, error=None):
        self.body, self.error, self.request = body, error, None

    def __call__(self, req, timeout):
        self.request, self.timeout = req, timeout
        if self.error:
            raise self.error
        return io.BytesIO(self.body)


def cf(opener):
    return CloudflareProvider("acct", "secret-token", opener=opener)


def test_cloudflare_request_shape_and_text():
    opener = FakeOpener(json.dumps({"success": True, "result": {"response": '{"fort": "hi"}'}}).encode())
    assert cf(opener).complete("sys", "user") == '{"fort": "hi"}'
    assert opener.request.full_url.endswith("/accounts/acct/ai/run/@cf/meta/llama-3.1-8b-instruct")
    assert opener.request.get_header("Authorization") == "Bearer secret-token"
    assert opener.timeout <= 3


def test_cloudflare_reads_choices_shape():
    body = {"success": True, "result": {"choices": [{"message": {"content": "text"}}]}}
    assert cf(FakeOpener(json.dumps(body).encode())).complete("s", "u") == "text"


@pytest.mark.parametrize("error, cls, code", [
    (urllib.error.HTTPError("u", 429, "Too Many", {}, io.BytesIO(b"secret body")), ProviderError, "http_429"),
    (socket.timeout(), ProviderTimeout, "timeout"),
    (urllib.error.URLError(TimeoutError()), ProviderTimeout, "timeout"),
    (urllib.error.URLError("refused"), ProviderError, "connection_error"),
])
def test_cloudflare_errors_carry_only_a_code(error, cls, code):
    with pytest.raises(cls) as e:
        cf(FakeOpener(error=error)).complete("s", "u")
    assert str(e.value) == code
    assert "secret" not in str(e.value)


@pytest.mark.parametrize("body", [b"<html>", b'{"success": false, "result": null}', b'{"success": true, "result": {}}'])
def test_cloudflare_bad_bodies(body):
    with pytest.raises(ProviderError):
        cf(FakeOpener(body)).complete("s", "u")


def test_endpoint_needs_token_and_is_off_by_default(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    client = TestClient(app)
    body = {"stops": [{"id": "fort", "name": "Fort", "note": "Free entry."}]}
    assert client.post("/explain", json=body).status_code == 401
    r = client.post("/explain", json=body, headers=AUTH)
    assert r.status_code == 200 and r.json() == {"status": "disabled", "rewrites": {}}


def test_endpoint_refuses_visitor_text_fields():
    r = TestClient(app).post("/explain", headers=AUTH,
                             json={"stops": [{"id": "fort", "name": "Fort", "note": "x", "query": "anything"}]})
    assert r.status_code == 422

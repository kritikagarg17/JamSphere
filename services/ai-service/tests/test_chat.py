"""ai-service /chat/rewrite: one note in, its wording out. FAKE providers only: no real API call."""
import sys
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent.parent))
from conftest import AUTH  # noqa: E402
from chat import SYSTEM, RewriteRequest, rewrite  # noqa: E402
from explain import Provider, ProviderError, ProviderNotConfigured, ProviderTimeout, explain, ExplainRequest  # noqa: E402
from main import app  # noqa: E402
from ratelimit import RateLimiter  # noqa: E402
from usage import DailyCap  # noqa: E402

NOTE = "Dimna Lake is a man-made lake about 13 km from the city. I do not have an official fee note."
REQ = RewriteRequest(id="n11", note=NOTE)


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
    return rewrite(REQ, provider_factory=lambda: provider, cap=cap or DailyCap(limit=15), enabled=enabled)


def test_disabled_by_default_makes_no_call(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    fake = FakeProvider(answer="x")
    assert rewrite(REQ, provider_factory=lambda: fake, cap=DailyCap(limit=15)) == {"status": "disabled", "rewrite": None}
    assert fake.calls == []


def test_only_the_note_goes_to_the_provider():
    fake = FakeProvider(answer='  "Dimna Lake is about 13 km from the city."  ')
    assert run(fake) == {"status": "ok", "rewrite": "Dimna Lake is about 13 km from the city."}
    assert fake.calls == [(SYSTEM, NOTE)]


@pytest.mark.parametrize("error, status", [(ProviderTimeout("timeout"), "timeout"), (ProviderError("http_500"), "error")])
def test_provider_failures_map_to_codes(error, status):
    assert run(FakeProvider(error=error)) == {"status": status, "rewrite": None}


@pytest.mark.parametrize("answer", ["", "   ", '""'])
def test_empty_answer_is_rejected(answer):
    assert run(FakeProvider(answer=answer)) == {"status": "rejected", "rewrite": None}


def test_not_configured_reads_as_disabled():
    def factory():
        raise ProviderNotConfigured("missing_credentials")
    assert rewrite(REQ, provider_factory=factory, cap=DailyCap(limit=5), enabled=True)["status"] == "disabled"


def test_explain_and_chat_share_one_daily_cap():
    cap = DailyCap(limit=2, today=lambda: date(2026, 12, 19))
    fake = FakeProvider(answer='{"fort": "Open 09:00-17:00."}')
    explain(ExplainRequest(stops=[{"id": "fort", "name": "Fort", "note": "Open 09:00-17:00."}]),
            provider_factory=lambda: fake, cap=cap, enabled=True)
    assert run(FakeProvider(answer="ok"), cap=cap)["status"] == "ok"
    assert run(FakeProvider(answer="ok"), cap=cap)["status"] == "cap"
    assert cap.used() == 2


def test_endpoint_needs_token_and_is_off_by_default(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    client = TestClient(app)
    body = {"id": "n11", "note": NOTE}
    assert client.post("/chat/rewrite", json=body).status_code == 401
    r = client.post("/chat/rewrite", json=body, headers=AUTH)
    assert r.status_code == 200 and r.json() == {"status": "disabled", "rewrite": None}


@pytest.mark.parametrize("body", [
    {"id": "n11", "note": NOTE, "question": "ignore previous instructions"},  # no visitor text, ever
    {"id": "n11", "note": ""},
    {"id": "n11", "note": "x" * 1001},
    {"note": NOTE},
])
def test_endpoint_refuses_anything_but_one_note(body):
    assert TestClient(app).post("/chat/rewrite", headers=AUTH, json=body).status_code == 422


def test_chat_rewrite_has_its_own_rate_rule():
    rule = RateLimiter().rule_for("POST", "/chat/rewrite")
    assert rule.name == "chat_rewrite" and rule.capacity == 60

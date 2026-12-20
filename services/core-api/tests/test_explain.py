"""Why this stop: template reasons, the AI-rewrite validator, and every fallback.

FAKE transports and a local fake ai-service only: no test calls a real LLM API.
"""
import json
import sys
import threading
import time
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
import requests

sys.path.insert(0, str(Path(__file__).parent.parent))
from explain import (LlmExplainer, PlanContext, TemplateExplainer, check, config, make_explainer,  # noqa: E402
                     template_reason)
from explain.llm import AiServiceTransport  # noqa: E402
from test_itinerary_api import BN, PLACES, body, client, dead_url, place, post  # noqa: E402

LEG = {"mode": "cab", "minutes": {"low": 11, "high": 22}, "from": "Fort", "same_zone": False}


def stop(**over):
    s = {"id": "museum", "name": "Museum", "kind": "visit", "arrive": "10:00", "visit_start": "10:00",
         "depart": "11:00", "open_window": "09:00-17:00", "entry_fee_inr": 50, "access": "regular",
         "verification": "unverified", "last_verified": None}
    s.update(over)
    return s


def ctx(stops=None, legs=None, places=None, **over):
    stops = stops or [stop()]
    c = PlanContext(stops=stops, legs=legs if legs is not None else [LEG] * len(stops),
                    places=places or {"museum": {"name": "Museum"}, "fort": {"name": "Fort"},
                                      "jubilee-park": {"name": "Jubilee Park (Sakchi)"},
                                      "dimna-lake": {"name": "Dimna Lake"}},
                    group=["friends"], matched={"museum": ["heritage"]}, start_zone=BN)
    for k, v in over.items():
        setattr(c, k, v)
    return c


def reason(**over):
    return template_reason(stop(**over), LEG, {}, ctx())


# --- template: every status type ---------------------------------------------------

def test_template_regular_unverified():
    assert reason() == "Matches heritage; confirm hours before you go. 11–22 min by cab from Fort."


@pytest.mark.parametrize("level", ["spot-checked", "visited"])
def test_template_checked_place_with_hours_is_open_for_the_visit(level):
    assert reason(verification=level, last_verified="2026-11-02") == "Matches heritage; open for your visit. 11–22 min by cab from Fort."


@pytest.mark.parametrize("over, middle", [
    ({"verification": None}, "confirm hours before you go"),
    ({"verification": "spot-checked", "open_window": None}, "hours not recorded, confirm before you go"),
    ({"access": "exterior_only", "open_window": None, "verification": "spot-checked"}, "seen from outside, no opening hours"),
    ({"access": "exterior_only", "open_window": None}, "seen from outside, no opening hours"),
    ({"access": "event_based", "open_window": None, "verification": "visited"}, "event-based, confirm dates before you go"),
])
def test_template_status_wording(over, middle):
    text = reason(**over)
    assert f"; {middle}." in text
    assert "open for" not in text and "closed" not in text.lower()


def test_template_leaves_out_what_the_card_shows():
    text = reason(verification="spot-checked", last_verified="2026-11-02", entry_fee_inr=120, visit_minutes=60)
    for card_fact in ("₹", "120", "Entry", "fee", "60 min", "Spot-checked", "2026", "Unverified"):
        assert card_fact not in text


def test_template_lunch_stop():
    assert template_reason(stop(kind="lunch"), LEG, {}, ctx()).startswith("Your lunch stop; confirm hours before you go.")


@pytest.mark.parametrize("over, start", [
    ({"shared": True, "matched": {}}, "From the shared plan;"),
    ({"matched": {}}, "Fits your time;"),
    ({"matched": {"museum": ["lake", "nature", "food"]}}, "Matches lake and nature;"),
])
def test_template_match_sentence(over, start):
    assert template_reason(stop(), LEG, {}, ctx(**over)).startswith(start)


def test_template_flags():
    assert template_reason(stop(), LEG, {"iconic": True}, ctx(matched={})).startswith("A city landmark;")
    assert template_reason(stop(), LEG, {"local_favorite": True}, ctx(matched={})).startswith("A local favourite;")


def test_template_travel_variants():
    walk = {"mode": "walk", "minutes": {"low": 5, "high": 5}, "from": "Fort"}
    assert template_reason(stop(), walk, {}, ctx()).endswith("5 min on foot from Fort.")
    assert "min" not in template_reason(stop(), {"mode": "none", "minutes": {"low": 0, "high": 0}}, {}, ctx())


def test_template_is_two_short_sentences_even_with_long_names():
    leg = {**LEG, "from": "Sakchi Khau Gali & Street Food Hub (Old Market Road)"}
    c = ctx(matched={"museum": ["photography", "architecture", "heritage"]})
    text = template_reason(stop(), leg, {}, c)
    assert len(text) <= config.TEMPLATE_MAX == 110
    assert text.count(".") == 2 and "confirm hours" in text and text.endswith("min by cab.")


def test_template_reasons_on_real_data_stay_short(monkeypatch):
    from app import create_app
    from itinerary import build_itinerary, validate_request
    cfg = create_app().config
    zones = cfg["TRAVEL_MATRIX"].zones
    lengths = []
    for zone in zones:
        for group, interests in (("seniors", ["heritage", "temple"]), ("kids", ["lake", "food", "nature"])):
            req = validate_request({"date": "2026-12-16", "start_time": "08:00", "end_time": "18:00",
                                    "start_zone": zone, "group": group, "interests": interests}, zones,
                                   today=date(2026, 12, 16))
            out = build_itinerary(req, cfg["PLACE_REPOSITORY"].list(), cfg["TRAVEL_MATRIX"], cfg["AREA_ZONE_MAP"],
                                  dead_url(), 0.2, explainer=TemplateExplainer())
            lengths += [len(s["why"]["text"]) for s in out["itinerary"]["stops"] if s["why"]]
    assert lengths and max(lengths) <= 110


def test_template_skips_free_lunch_slot():
    lunch = stop(id=None, kind="lunch", name="Lunch break")
    out = TemplateExplainer().explain(ctx(stops=[lunch, stop()]))
    assert list(out.reasons) == ["museum"] and out.fallback == "disabled"


# --- validator ----------------------------------------------------------------------

TEMPLATE = reason()
NAMES = ["Museum", "Fort", BN]
ALL = ["Museum", "Fort", "Jubilee Park (Sakchi)", "Dimna Lake"]


def v(text, **stop_over):
    return check(text, TEMPLATE, stop(**stop_over), NAMES, ALL)


def test_validator_accepts_a_faithful_rewrite():
    assert v("Great for heritage fans, but confirm the hours first. About 11–22 min by cab from Fort.") is None


def test_validator_open_claim_only_where_the_template_says_open():
    checked = template_reason(stop(verification="spot-checked"), LEG, {}, ctx())
    ok = "A heritage favourite, open while you are there. 11–22 min by cab from Fort."
    assert check(ok, checked, stop(verification="spot-checked"), NAMES, ALL) is None
    assert v("A heritage stop, open now, but confirm hours. 11–22 min by cab.") == "open_claim"


@pytest.mark.parametrize("text, problem", [
    ("Then walk on to Dimna Lake. Confirm hours.", "unknown_place"),
    ("Jubilee Park is close by. Confirm hours.", "unknown_place"),
    ("Hours 08:00–17:00, confirm before you go.", "time"),
    ("Hours 9 to 5, confirm first.", "number"),
    ("Entry ₹500. Confirm hours.", "number"),
    ("Checked on 2025-01-01. Confirm hours.", "date"),
    ("x" * (config.MAX_CHARS + 1), "too_long"),
    ("", "empty"),
    ("<b>Great</b> museum. Confirm hours.", "markup"),
    ("See https://example.com. Confirm hours.", "markup"),
    ("A lovely museum for heritage fans.", "verification"),
    ("Visited by us. Confirm hours anyway.", "verification"),
    ("Spot-checked and lovely. Confirm hours.", "verification"),
])
def test_validator_rejects(text, problem):
    assert v(text) == problem


def test_validator_allows_names_inside_plan_names():
    names = ["Al Karim Food Van (Beldih Lake)", BN]
    tmpl = "Your lunch stop; confirm hours before you go."
    assert check("Lunch by Beldih Lake; confirm hours.", tmpl, stop(), names, ["Beldih Lake"]) is None


@pytest.mark.parametrize("text", [
    "Then walk on to Kalimati Riverside Fort after. Confirm hours.",   # an invented run, mid-sentence
    "Stop at Dhalbhumgarh after. Confirm hours.",                      # one invented word, mid-sentence
    "Sunset View Cafe is near. Confirm hours.",                        # a run of 2+ starting the sentence
    "Great food. Kalimati Ghat is next. Confirm hours.",               # the same, after a full stop
])
def test_validator_rejects_names_the_data_does_not_know(text):
    assert v(text) == "unknown_name"


@pytest.mark.parametrize("text", [
    "Lovely for heritage; confirm hours before you go. 11–22 min by cab from Fort.",
    "Then Fort: confirm hours before you go.",                         # a run whose tail is a plan name
    "Quiet on a Monday in December in Jamshedpur. Confirm hours.",     # weekday, month, the city
    "Good for Kids and Seniors who like Heritage and Temples. Confirm hours.",  # groups and interests
    "Take a Cab or a Shared Auto, 11–22 Min. Confirm hours.",         # transport and units
    "Close to Bistupur & Northern Town. Confirm hours.",               # the start point
    "Kalimati is a word that starts a sentence. Confirm hours.",       # one capitalised word starting a sentence
])
def test_validator_allows_safe_capitals(text):
    assert v(text) is None


def test_validator_allows_the_plan_zones():
    names = NAMES + ["Telco & Birsanagar"]
    assert check("Near Telco & Birsanagar. Confirm hours.", TEMPLATE, stop(), names, ALL) is None
    assert check("Near Telco & Birsanagar. Confirm hours.", TEMPLATE, stop(), NAMES, ALL) == "unknown_name"


# --- LlmExplainer fallbacks (fake transport) -----------------------------------------

class Fake:
    def __init__(self, answer=None, error=None, delay=0):
        self.answer, self.error, self.delay, self.payloads = answer, error, delay, []

    def __call__(self, payload, timeout):
        self.payloads.append(payload)
        if self.delay:
            time.sleep(self.delay)
        if self.error:
            raise self.error
        return self.answer


GOOD = "Heritage fans, this one is for you; confirm hours first. 11–22 min by cab from Fort."


def test_llm_success_marks_ai_and_sends_only_stop_data():
    fake = Fake({"status": "ok", "rewrites": {"museum": GOOD}})
    out = LlmExplainer(fake).explain(ctx())
    assert out.reasons["museum"] == {"text": GOOD, "source": "ai"} and out.fallback is None
    assert len(fake.payloads) == 1
    assert fake.payloads[0] == {"stops": [{"id": "museum", "name": "Museum", "note": TEMPLATE}]}


def test_one_call_for_all_stops():
    stops = [stop(), stop(id="fort", name="Fort")]
    fake = Fake({"status": "ok", "rewrites": {}})
    LlmExplainer(fake).explain(ctx(stops=stops))
    assert len(fake.payloads) == 1 and [s["id"] for s in fake.payloads[0]["stops"]] == ["museum", "fort"]


@pytest.mark.parametrize("fake, code", [
    (Fake(error=requests.ConnectionError("refused")), "error"),
    (Fake(error=RuntimeError("http_500")), "error"),
    (Fake(error=requests.Timeout()), "timeout"),
    (Fake({"status": "cap", "rewrites": {}}), "cap"),
    (Fake({"status": "disabled", "rewrites": {}}), "disabled"),
    (Fake({"status": "timeout", "rewrites": {}}), "timeout"),
    (Fake({"status": "rejected", "rewrites": {}}), "rejected"),
    (Fake({"status": "boom: provider said secret things"}), "error"),
    (Fake(["not", "a", "dict"]), "error"),
])
def test_llm_fallbacks_keep_the_template(fake, code):
    out = LlmExplainer(fake).explain(ctx())
    assert out.fallback == code and out.fallback in config.FALLBACK_CODES
    assert out.reasons["museum"] == {"text": TEMPLATE, "source": "template"}


def test_llm_hard_timeout():
    fake = Fake({"status": "ok", "rewrites": {"museum": GOOD}}, delay=1.0)
    started = time.monotonic()
    out = LlmExplainer(fake, timeout=0.2).explain(ctx())
    assert time.monotonic() - started < 0.8
    assert out.fallback == "timeout" and out.reasons["museum"]["source"] == "template"


def test_llm_rejected_rewrite_keeps_template_for_that_stop_only():
    stops = [stop(), stop(id="fort", name="Fort")]
    good_fort = GOOD
    fake = Fake({"status": "ok", "rewrites": {"museum": "Go to Dimna Lake instead; confirm hours.", "fort": good_fort}})
    out = LlmExplainer(fake).explain(ctx(stops=stops))
    assert out.fallback == "rejected"
    assert out.reasons["museum"]["source"] == "template" and out.reasons["fort"]["source"] == "ai"


def test_llm_skips_call_when_ranking_found_ai_down():
    fake = Fake({"status": "ok", "rewrites": {"museum": GOOD}})
    out = LlmExplainer(fake).explain(ctx(ai_down="timeout"))
    assert fake.payloads == [] and out.fallback == "timeout"


def test_make_explainer_is_template_unless_enabled(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    assert isinstance(make_explainer("http://x"), TemplateExplainer)
    monkeypatch.setenv("LLM_ENABLED", "true")
    assert isinstance(make_explainer("http://x"), LlmExplainer)


# --- through the API ------------------------------------------------------------------

def test_api_default_is_template_and_disabled(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    data = post(client(PLACES), body()).get_json()
    assert data["why_fallback"] == "disabled"
    places = [s for s in data["itinerary"]["stops"] if s["id"] is not None]
    assert places
    for s in places:
        assert s["why"]["source"] == "template" and s["why"]["text"]
    fort = next(s for s in data["itinerary"]["stops"] if s["id"] == "fort")
    assert "open for your visit" in fort["why"]["text"]   # spot-checked, with hours


def test_api_works_with_ai_service_stopped_and_llm_on(monkeypatch):
    monkeypatch.setenv("LLM_ENABLED", "true")
    r = post(client(PLACES, ai_url=dead_url()), body())
    assert r.status_code == 200
    data = r.get_json()
    assert data["why_fallback"] in ("error", "timeout")
    assert all(s["why"]["source"] == "template" for s in data["itinerary"]["stops"] if s["id"] is not None)


def test_api_free_lunch_slot_has_no_why(monkeypatch):
    monkeypatch.delenv("LLM_ENABLED", raising=False)
    places = [place("fort", minutes=60), place("gate", minutes=60, hours=("13:00-17:00",))]
    data = post(client(places), body(start_time="09:00", end_time="17:00")).get_json()
    for s in data["itinerary"]["stops"]:
        assert (s["why"] is None) == (s["id"] is None)


class FakeAiService(BaseHTTPRequestHandler):
    """ai-service stand-in: answers /recommend with the baseline's order and /explain as told."""
    explain_answer = None
    explain_delay = 0
    status = 200

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/recommend":
            out = {"results": [{"id": c["id"], "score": 1.0, "matched_terms": ["heritage"]} for c in payload["candidates"]]}
        else:
            time.sleep(self.explain_delay)
            out = self.explain_answer
        raw = json.dumps(out).encode()
        self.send_response(self.status if self.path == "/explain" else 200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def log_message(self, *a):
        pass


@pytest.fixture
def fake_ai():
    server = ThreadingHTTPServer(("127.0.0.1", 0), FakeAiService)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server, f"http://127.0.0.1:{server.server_address[1]}"
    server.shutdown()
    FakeAiService.explain_answer, FakeAiService.explain_delay, FakeAiService.status = None, 0, 200


def test_api_ai_wording_end_to_end_with_fake_service(monkeypatch, fake_ai):
    monkeypatch.setenv("LLM_ENABLED", "true")
    _, url = fake_ai
    FakeAiService.explain_answer = {"status": "ok", "rewrites": {"temple": "A heritage stop; confirm the hours before you go."}}
    data = post(client(PLACES, ai_url=url), body()).get_json()
    by_id = {s["id"]: s for s in data["itinerary"]["stops"]}
    assert by_id["temple"]["why"]["source"] == "ai"
    assert by_id["fort"]["why"]["source"] == "template"   # no rewrite returned for it
    assert data["why_fallback"] == "rejected"


@pytest.mark.parametrize("answer, status, code", [
    ({"status": "cap", "rewrites": {}}, 200, "cap"),
    ({"error": {"code": "internal_error", "message": "provider body with secrets"}}, 500, "error"),
])
def test_api_fallback_codes_hide_provider_text(monkeypatch, fake_ai, answer, status, code):
    monkeypatch.setenv("LLM_ENABLED", "true")
    _, url = fake_ai
    FakeAiService.explain_answer, FakeAiService.status = answer, status
    r = post(client(PLACES, ai_url=url), body())
    assert r.get_json()["why_fallback"] == code
    assert b"secret" not in r.data


def test_api_explain_timeout_is_bounded(monkeypatch, fake_ai):
    monkeypatch.setenv("LLM_ENABLED", "true")
    monkeypatch.setattr(config, "EXPLAIN_TIMEOUT_S", 0.3)
    monkeypatch.setattr("explain.llm.config.EXPLAIN_TIMEOUT_S", 0.3)
    _, url = fake_ai
    FakeAiService.explain_answer, FakeAiService.explain_delay = {"status": "ok", "rewrites": {}}, 1.5
    started = time.monotonic()
    data = post(client(PLACES, ai_url=url), body()).get_json()
    assert data["why_fallback"] == "timeout"
    assert time.monotonic() - started < 1.4


def test_transport_sends_service_token(monkeypatch, fake_ai):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "t")
    _, url = fake_ai
    FakeAiService.explain_answer = {"status": "ok", "rewrites": {}}
    assert AiServiceTransport(url)({"stops": []}, 1) == {"status": "ok", "rewrites": {}}

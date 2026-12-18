"""Deploy prep: CORS allows only the configured frontend origins, with no wildcard."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from cors import DEFAULT_ORIGINS, parse_origins  # noqa: E402

LIVE = "https://jamsphere-jamshedpur.pages.dev"


def client(origins=LIVE):
    app = create_app(cors_origins=origins)
    app.config["TESTING"] = True
    return app.test_client()


def test_listed_origin_gets_its_own_origin_back():
    r = client().get("/api/places?limit=1", headers={"Origin": LIVE})
    assert r.status_code == 200
    assert r.headers["Access-Control-Allow-Origin"] == LIVE
    assert "Origin" in r.headers["Vary"]


def test_unlisted_origin_gets_no_cors_headers():
    r = client().get("/api/places?limit=1", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in r.headers
    assert "Origin" in r.headers["Vary"]


def test_preflight_for_itinerary_post():
    r = client().options("/api/itinerary", headers={
        "Origin": LIVE, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type"})
    assert r.status_code == 200
    assert r.headers["Access-Control-Allow-Origin"] == LIVE
    assert "POST" in r.headers["Access-Control-Allow-Methods"]
    assert "Content-Type" in r.headers["Access-Control-Allow-Headers"]


def test_preflight_from_unlisted_origin_is_not_allowed():
    r = client().options("/api/itinerary", headers={"Origin": "https://evil.example",
                                                    "Access-Control-Request-Method": "POST"})
    assert "Access-Control-Allow-Origin" not in r.headers
    assert "Access-Control-Allow-Methods" not in r.headers


def test_comma_list_with_spaces_and_trailing_slash():
    assert parse_origins(" https://a.example/ ,https://b.example:8443,, ") == {
        "https://a.example", "https://b.example:8443"}
    c = client("https://a.example, https://b.example")
    assert c.get("/health", headers={"Origin": "https://b.example"}).headers["Access-Control-Allow-Origin"] \
        == "https://b.example"


@pytest.mark.parametrize("raw", ["*", "https://*.pages.dev", "https://a.example,*", "jamsphere-jamshedpur.pages.dev",
                                 "https://a.example/path"])
def test_wildcards_and_non_origins_are_refused(raw):
    with pytest.raises(ValueError):
        parse_origins(raw)


def test_env_var_is_read_and_empty_means_local_dev(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", LIVE)
    assert create_app().config["CORS_ORIGINS"] == {LIVE}
    monkeypatch.setenv("CORS_ORIGINS", "")  # an empty line in .env must not lock out local dev
    assert create_app().config["CORS_ORIGINS"] == parse_origins(DEFAULT_ORIGINS)
    assert "http://localhost:5173" in parse_origins(DEFAULT_ORIGINS)

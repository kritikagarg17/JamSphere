"""GET /api/site-photos: SITE_PHOTO_IDS rows from place_media.csv, never attached to a place."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.media import PlaceMedia  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402

HEAD = "place_id,file,caption,credit,license,source_url\n"
# Fictional fixture rows; not real credits.
ROWS = (
    "jamshedpur-hero,hero.jpg,Fixture hero,Fixture Person,CC BY-SA 4.0,https://example.org/h\n"
    "lake-park,lake.jpg,Fixture lake,Fixture Person,CC BY 4.0,https://example.org/l\n"
    "jamshedpur-city-view,city.jpg,,Fixture Other,CC BY-SA 4.0,\n"
    "jamshedpur-unknown,x.jpg,,Fixture,CC0,\n"
    "example-site,e.jpg,,Fixture,CC0,\n"
)


def client(tmp_path, rows=ROWS):
    m = tmp_path / "m.csv"
    m.write_text(HEAD + rows, encoding="utf-8")
    s = tmp_path / "s.csv"
    s.write_text("place_id,history,culture,food_notes,source_url,source_note\n", encoding="utf-8")
    places = [{"id": "lake-park", "name": "Lake", "category": ["nature"], "tags": []}]
    return create_app(InMemoryPlaceRepository(places), place_media=PlaceMedia(m, s)).test_client()


def test_returns_only_site_photo_rows_with_all_fields(tmp_path):
    body = client(tmp_path).get("/api/site-photos").get_json()
    assert body["count"] == 2
    assert [p["id"] for p in body["photos"]] == ["jamshedpur-hero", "jamshedpur-city-view"]
    hero = body["photos"][0]
    assert hero == {"id": "jamshedpur-hero", "file": "hero.jpg", "caption": "Fixture hero", "credit": "Fixture Person",
                    "license": "CC BY-SA 4.0", "source_url": "https://example.org/h"}
    assert body["photos"][1]["caption"] is None and body["photos"][1]["source_url"] is None


def test_row_without_credit_or_license_is_not_served(tmp_path):
    body = client(tmp_path, "jamshedpur-hero,hero.jpg,,,,\n").get("/api/site-photos").get_json()
    assert body == {"count": 0, "photos": []}


def test_site_photos_never_attached_to_places(tmp_path):
    c = client(tmp_path)
    place = c.get("/api/places/lake-park").get_json()
    assert [p["file"] for p in place["photos"]] == ["lake.jpg"]


def test_read_only(tmp_path):
    assert client(tmp_path).post("/api/site-photos").status_code == 405


def test_real_csv_has_hero_with_credit_and_license():
    photos = create_app().test_client().get("/api/site-photos").get_json()["photos"]
    by_id = {p["id"]: p for p in photos}
    assert set(by_id) == {"jamshedpur-hero", "jamshedpur-city-view", "jamshedpur-sunset"}
    for p in by_id.values():
        assert p["credit"] and p["license"] and p["file"]


def test_real_csv_hero_is_the_steel_city_and_the_sunset_keeps_its_credit():
    by_id = {p["id"]: p for p in create_app().test_client().get("/api/site-photos").get_json()["photos"]}
    assert by_id["jamshedpur-hero"] == {
        "id": "jamshedpur-hero", "file": "jamshedpur-hero.jpg", "caption": "Jamshedpur Steel City, 18 July 2013",
        "credit": "Ashokinder via Wikimedia Commons", "license": "CC BY-SA 3.0",
        "source_url": "https://commons.wikimedia.org/wiki/File:Steel_city.jpg",
    }
    sunset = by_id["jamshedpur-sunset"]
    assert (sunset["file"], sunset["credit"], sunset["license"], sunset["source_url"]) == (
        "jamshedpur-sunset.jpg", "Adi 290117 via Wikimedia Commons", "CC BY-SA 4.0",
        "https://commons.wikimedia.org/wiki/File:Colorful_Sunset_in_Jamshedpur,_India.jpg",
    )

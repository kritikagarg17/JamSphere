"""S3-2: photos and stories from CSV, merged into the place API, and their validation."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.media import MEDIA_PATH, STORIES_PATH, PlaceMedia  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from validate_places import main as validate_main  # noqa: E402
from validate_places import validate_media, validate_stories  # noqa: E402

MEDIA_HEAD = "place_id,file,caption,credit,license,source_url\n"
STORY_HEAD = "place_id,history,culture,food_notes,source_url,source_note\n"
IDS = {"lake-park", "steel-museum"}
# Fictional fixture rows; not real credits or stories.
PHOTO = "lake-park,lake.jpg,Fixture caption,Fixture Person,CC BY 4.0,https://example.org/p\n"
STORY = 'lake-park,"Fixture history.",,"Fixture food.",https://example.org/s,Fixture source note\n'


def write(tmp_path, name, text):
    path = tmp_path / name
    path.write_text(text, encoding="utf-8")
    return path


def media(tmp_path, photos=MEDIA_HEAD, stories=STORY_HEAD):
    return PlaceMedia(write(tmp_path, "m.csv", photos), write(tmp_path, "s.csv", stories))


def client_with(m):
    places = [{"id": i, "name": i, "category": ["nature"], "tags": []} for i in sorted(IDS)]
    app = create_app(InMemoryPlaceRepository(places), place_media=m)
    return app.test_client()


# Loader

def test_loader_adds_photos_and_story(tmp_path):
    c = client_with(media(tmp_path, MEDIA_HEAD + PHOTO, STORY_HEAD + STORY))
    p = c.get("/api/places/lake-park").get_json()
    assert p["photos"] == [{"file": "lake.jpg", "caption": "Fixture caption", "credit": "Fixture Person",
                            "license": "CC BY 4.0", "source_url": "https://example.org/p"}]
    assert p["story"] == {"history": "Fixture history.", "culture": None, "food_notes": "Fixture food.",
                          "source_url": "https://example.org/s", "source_note": "Fixture source note"}


def test_place_without_rows_has_empty_photos_and_null_story(tmp_path):
    c = client_with(media(tmp_path, MEDIA_HEAD + PHOTO, STORY_HEAD + STORY))
    p = c.get("/api/places/steel-museum").get_json()
    assert p["photos"] == [] and p["story"] is None


def test_list_endpoint_is_enriched_too(tmp_path):
    c = client_with(media(tmp_path, MEDIA_HEAD + PHOTO, STORY_HEAD + STORY))
    by_id = {p["id"]: p for p in c.get("/api/places").get_json()["places"]}
    assert len(by_id["lake-park"]["photos"]) == 1 and by_id["lake-park"]["story"]
    assert by_id["steel-museum"]["story"] is None


def test_loader_skips_example_and_invalid_rows(tmp_path):
    photos = MEDIA_HEAD + "example-lake,x.jpg,,Someone,CC0,\n" + "lake-park,y.jpg,,,CC0,\n"
    stories = STORY_HEAD + "lake-park,Text,,,,\n"
    c = client_with(media(tmp_path, photos, stories))
    p = c.get("/api/places/lake-park").get_json()
    assert p["photos"] == [] and p["story"] is None


def test_missing_csv_files_mean_no_media(tmp_path):
    c = client_with(PlaceMedia(tmp_path / "none.csv", tmp_path / "none2.csv"))
    p = c.get("/api/places/lake-park").get_json()
    assert p["photos"] == [] and p["story"] is None


def test_loader_picks_up_edits(tmp_path):
    m = media(tmp_path)
    place = [{"id": "lake-park"}]
    assert m.enrich(place)[0]["photos"] == []
    path = write(tmp_path, "m.csv", MEDIA_HEAD + PHOTO)
    import os
    os.utime(path, ns=(1, 10**18))
    assert len(m.enrich(place)[0]["photos"]) == 1


def test_enrich_does_not_mutate_input(tmp_path):
    place = {"id": "lake-park"}
    media(tmp_path, MEDIA_HEAD + PHOTO).enrich([place])
    assert place == {"id": "lake-park"}


# Validator

def test_valid_rows_pass(tmp_path):
    assert validate_media(write(tmp_path, "m.csv", MEDIA_HEAD + PHOTO), IDS) == []
    assert validate_stories(write(tmp_path, "s.csv", STORY_HEAD + STORY), IDS) == []


def test_site_photo_rows_pass_but_other_unknown_ids_fail(tmp_path):
    hero = "jamshedpur-hero,hero.jpg,,Fixture Person,CC BY 4.0,\n"
    city = "jamshedpur-city-view,city.jpg,,Fixture Person,CC BY 4.0,\n"
    assert validate_media(write(tmp_path, "m.csv", MEDIA_HEAD + hero + city), IDS) == []
    errors = validate_media(write(tmp_path, "m.csv", MEDIA_HEAD + hero.replace("jamshedpur-hero", "qz7-unknown")), IDS)
    assert any("unknown place_id 'qz7-unknown'" in e for e in errors), errors


@pytest.mark.parametrize("row, problem", [
    ("lake-park,a.jpg,,,CC BY 4.0,\n", "missing credit"),
    ("lake-park,a.jpg,,Fixture,,\n", "missing license"),
    ("lake-park,,,Fixture,CC0,\n", "missing file"),
    ("nowhere,a.jpg,,Fixture,CC0,\n", "unknown place_id 'nowhere'"),
    ("lake-park,a.jpg,,Fixture,CC0,ftp://x\n", "source_url must start with"),
])
def test_photo_row_errors(tmp_path, row, problem):
    errors = validate_media(write(tmp_path, "m.csv", MEDIA_HEAD + row), IDS)
    assert any(problem in e for e in errors), errors
    assert errors[0].startswith("m.csv line 2:")


@pytest.mark.parametrize("row, problem", [
    ("lake-park,Text,,,,Note\n", "missing source_url"),
    ("lake-park,Text,,,https://example.org,\n", "missing source_note"),
    ("nowhere,Text,,,https://example.org,Note\n", "unknown place_id 'nowhere'"),
    ("lake-park,,,,https://example.org,Note\n", "no history, culture or food_notes"),
])
def test_story_row_errors(tmp_path, row, problem):
    errors = validate_stories(write(tmp_path, "s.csv", STORY_HEAD + row), IDS)
    assert any(problem in e for e in errors), errors


def test_second_story_row_for_a_place_is_an_error(tmp_path):
    errors = validate_stories(write(tmp_path, "s.csv", STORY_HEAD + STORY + STORY), IDS)
    assert any("second story row" in e for e in errors)


def test_example_rows_are_skipped(tmp_path):
    assert validate_media(write(tmp_path, "m.csv", MEDIA_HEAD + "example-x,,,,,\n"), IDS) == []
    assert validate_stories(write(tmp_path, "s.csv", STORY_HEAD + "example-x,,,,,\n"), IDS) == []


def test_missing_column_is_an_error(tmp_path):
    errors = validate_media(write(tmp_path, "m.csv", "place_id,file,caption,credit,source_url\n"), IDS)
    assert "m.csv: missing column 'license'" in errors


def test_repo_csvs_have_headers_examples_and_pass():
    for path, head in ((MEDIA_PATH, MEDIA_HEAD), (STORIES_PATH, STORY_HEAD)):
        text = path.read_text(encoding="utf-8")
        assert text.startswith(head)
        assert "example-" in text and "EXAMPLE" in text


def test_main_fails_on_bad_csv(tmp_path, capsys):
    bad = write(tmp_path, "m.csv", MEDIA_HEAD + "jubilee-park,a.jpg,,,,\n")
    assert validate_main(media_path=bad) == 1
    assert "missing credit" in capsys.readouterr().out
    assert validate_main() == 0

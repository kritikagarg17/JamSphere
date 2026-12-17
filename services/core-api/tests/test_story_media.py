"""Chapter photos: story_chapter_media.csv joined with place_media.csv."""
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.media import MEDIA_PATH  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from story import StoryChapters, StoryMedia  # noqa: E402
from story.chapters import CHAPTERS_PATH  # noqa: E402
from story.media import CHAPTER_MEDIA_PATH  # noqa: E402
from validate_places import validate_chapter_media  # noqa: E402

MEDIA = (
    "place_id,file,caption,credit,license,source_url\n"
    "example-x,x.jpg,Example,Someone,CC0,\n"
    "p-a,a.jpg,Caption A,Fixture Author,CC BY 4.0,https://example.org/a\n"
    "p-b,b.jpg,,Fixture Author B,CC BY-SA 4.0,\n"
    "p-b,b2.jpg,Second photo of b,Other,CC0,\n"
    "p-bad,bad.jpg,No credit,,CC0,\n"
)
MAP_HEAD = "chapter_id,place_id,order\n"


def media(tmp_path, mapping, media_text=MEDIA):
    (tmp_path / "media.csv").write_text(media_text, encoding="utf-8")
    (tmp_path / "map.csv").write_text(MAP_HEAD + mapping, encoding="utf-8")
    return StoryMedia(tmp_path / "map.csv", tmp_path / "media.csv")


def test_frames_are_sorted_by_order_and_read_credit_from_place_media(tmp_path):
    frames = media(tmp_path, "ch-1,p-b,2\nch-1,p-a,1\n").for_chapter("ch-1")
    assert [f["place_id"] for f in frames] == ["p-a", "p-b"]
    assert frames[0]["photo"] == {
        "file": "a.jpg", "caption": "Caption A", "credit": "Fixture Author",
        "license": "CC BY 4.0", "source_url": "https://example.org/a",
    }
    assert frames[1]["photo"]["file"] == "b.jpg"  # first valid row for the place
    assert frames[1]["photo"]["caption"] is None and frames[1]["photo"]["source_url"] is None


def test_unknown_or_invalid_place_gives_null_photo(tmp_path):
    frames = media(tmp_path, "ch-1,p-missing,1\nch-1,p-bad,2\nch-1,example-x,3\n").for_chapter("ch-1")
    assert [(f["place_id"], f["photo"]) for f in frames] == [("p-missing", None), ("p-bad", None), ("example-x", None)]


def test_bad_and_duplicate_mapping_rows_are_skipped(tmp_path):
    m = media(tmp_path, "ch-1,p-a,1\nch-1,p-a,2\nch-1,,1\nch-1,p-b,two\n")
    assert [(f["place_id"], f["order"]) for f in m.for_chapter("ch-1")] == [("p-a", 1)]
    assert m.for_chapter("ch-9") == []


def test_missing_mapping_file_gives_no_frames(tmp_path):
    assert StoryMedia(tmp_path / "none.csv", tmp_path / "none2.csv").for_chapter("ch-1") == []


def test_api_serves_photos_on_list_and_detail(tmp_path):
    chapters = tmp_path / "chapters.csv"
    chapters.write_text("chapter_id,title,history,culture,food_notes,source_url,source_note\n"
                        "ch-1,T,H,,,https://example.org,N\n", encoding="utf-8")
    app = create_app(InMemoryPlaceRepository([]), story_chapters=StoryChapters(chapters),
                     story_media=media(tmp_path, "ch-1,p-a,1\nch-1,p-missing,2\n"))
    c = app.test_client()
    listed = c.get("/api/story").get_json()["chapters"][0]["photos"]
    one = c.get("/api/story/ch-1").get_json()["photos"]
    assert listed == one
    assert [f["place_id"] for f in one] == ["p-a", "p-missing"]
    assert one[0]["photo"]["credit"] == "Fixture Author" and one[1]["photo"] is None


def test_real_mapping_matches_the_agreed_order():
    with open(CHAPTER_MEDIA_PATH, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    got = [(r["chapter_id"], r["place_id"], r["order"]) for r in rows]
    assert got == [
        ("chapter-1", "jamshedpur-hero", "1"), ("chapter-1", "jamshedpur-city-view", "2"), ("chapter-1", "jamshedpur-sunset", "3"),
        ("chapter-2", "jubilee-park", "1"), ("chapter-2", "russi-modi-centre-for-excellence-rmce", "2"),
        ("chapter-3", "dalma-wildlife-sanctuary-hilltop-shiva-temple", "1"), ("chapter-3", "dimna-lake", "2"),
        ("chapter-4", "keenan-stadium", "1"), ("chapter-4", "jrd-tata-sports-complex", "2"),
        ("chapter-5", "bistupur-main-market-kamani-centre", "1"), ("chapter-5", "sakchi-bazaar", "2"),
        ("chapter-6", "founder-s-statue-jamsetji-tata-statue", "1"),
    ]


def test_real_mapping_resolves_every_photo_and_validates():
    m = StoryMedia()
    for chapter in StoryChapters(CHAPTERS_PATH).list():
        assert all(f["photo"] and f["photo"]["credit"] and f["photo"]["license"] for f in m.for_chapter(chapter["chapter_id"]))
    ids = {c["chapter_id"] for c in StoryChapters(CHAPTERS_PATH).list()}
    assert validate_chapter_media(CHAPTER_MEDIA_PATH, ids, MEDIA_PATH) == []


def test_validator_reports_unknown_chapter_missing_row_and_missing_file(tmp_path):
    (tmp_path / "media.csv").write_text(MEDIA, encoding="utf-8")
    (tmp_path / "map.csv").write_text(MAP_HEAD + "ch-x,p-a,1\nch-1,p-missing,1\nch-1,p-b,2\n", encoding="utf-8")
    (tmp_path / "pics").mkdir()
    (tmp_path / "pics" / "a.jpg").write_bytes(b"x")
    errors = validate_chapter_media(tmp_path / "map.csv", {"ch-1"}, tmp_path / "media.csv", tmp_path / "pics")
    assert any("unknown chapter_id 'ch-x'" in e for e in errors)
    assert any("no place_media.csv row for 'p-missing'" in e for e in errors)
    assert any("'b.jpg' not found" in e for e in errors)
    assert len(errors) == 3

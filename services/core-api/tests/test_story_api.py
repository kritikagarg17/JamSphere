"""Story gallery: read-only GET /api/story from story_chapters.csv."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from app import create_app  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402
from story import StoryChapters, StoryMedia  # noqa: E402
from story.chapters import CHAPTERS_PATH  # noqa: E402

HEAD = "chapter_id,title,history,culture,food_notes,source_url,source_note\n"
# Fictional fixture rows; not real history.
ONE = 'ch-1,Fixture title,"Fixture history.","Fixture culture.",,https://example.org/a,Fixture note\n'
TWO = 'ch-2,Second,"More history.",,"Fixture food.",https://example.org/b,Fixture note 2\n'


def client(tmp_path, text=HEAD + ONE + TWO):
    path = tmp_path / "chapters.csv"
    path.write_text(text, encoding="utf-8")
    app = create_app(InMemoryPlaceRepository([]), story_chapters=StoryChapters(path),
                     story_media=StoryMedia(tmp_path / "no-mapping.csv"))
    return app.test_client()


def test_lists_chapters_in_file_order_with_nulls(tmp_path):
    body = client(tmp_path).get("/api/story").get_json()
    assert body["count"] == 2
    assert [c["chapter_id"] for c in body["chapters"]] == ["ch-1", "ch-2"]
    first = body["chapters"][0]
    assert first["food_notes"] is None
    assert set(first) == {"chapter_id", "title", "history", "culture", "food_notes", "source_url", "source_note", "photos"}


def test_gets_one_chapter(tmp_path):
    r = client(tmp_path).get("/api/story/ch-2")
    assert r.status_code == 200
    assert r.get_json()["food_notes"] == "Fixture food."
    assert r.get_json()["culture"] is None


def test_unknown_chapter_is_404(tmp_path):
    r = client(tmp_path).get("/api/story/nope")
    assert r.status_code == 404
    assert r.get_json()["error"]["code"] == "chapter_not_found"


def test_rows_without_source_or_title_are_not_served(tmp_path):
    bad = "ch-3,,x,,,https://example.org/c,Note\nch-4,T,x,,,,Note\nch-5,T,x,,,ftp://x,Note\nch-1,Dup,x,,,https://e.org,N\n"
    body = client(tmp_path, HEAD + ONE + bad).get("/api/story").get_json()
    assert [c["chapter_id"] for c in body["chapters"]] == ["ch-1"]
    assert body["chapters"][0]["title"] == "Fixture title"


def test_missing_or_empty_file_gives_empty_list(tmp_path):
    app = create_app(InMemoryPlaceRepository([]), story_chapters=StoryChapters(tmp_path / "none.csv"))
    assert app.test_client().get("/api/story").get_json() == {"count": 0, "chapters": []}
    assert client(tmp_path, HEAD).get("/api/story").get_json()["count"] == 0


def test_is_read_only(tmp_path):
    c = client(tmp_path)
    assert c.post("/api/story").status_code == 405
    assert c.delete("/api/story/ch-1").status_code == 405


def test_real_csv_serves_six_chapters():
    chapters = StoryChapters(CHAPTERS_PATH).list()
    assert len(chapters) == 6
    assert all(c["title"] and c["source_url"] and c["source_note"] for c in chapters)

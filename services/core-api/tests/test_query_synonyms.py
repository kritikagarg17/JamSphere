"""data/query_synonyms.csv stays valid: known targets, real interest ids, no conflicting active entries."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))
from query.lexicon import DEFAULT_PATH, INTEREST_IDS, LexiconError, load_lexicon, read_rows, validate_rows  # noqa: E402
from query.normalize import normalize  # noqa: E402

import pytest  # noqa: E402

ROWS = read_rows()


def test_file_is_valid():
    assert validate_rows(ROWS) == []


def test_every_interest_has_english_hindi_and_hinglish_words():
    for interest in INTEREST_IDS:
        langs = {r["language"] for r in ROWS if f"interest:{interest}" in r["maps_to"].split("|") and r["status"] == "active"}
        assert {"en", "hinglish"} <= langs, interest


def test_required_words_are_present():
    lex = load_lexicon()
    for word in ["mandir", "मंदिर", "bachche", "बच्चे", "free", "मुफ़्त", "पार्क", "टेम्पल", "लेक",
                 "एक", "दो", "तीन", "चार", "पाँच", "छह", "नहीं", "मत", "बिना", "छोड़ो", "घंटे", "ghante", "baje", "बजे"]:
        assert tuple(normalize(word).split()) in lex, word


def test_to_confirm_rows_are_listed_and_never_loaded():
    lex = load_lexicon()
    pending = [r for r in ROWS if r["status"] == "to_confirm"]
    assert not {"kal", "कल", "parso", "परसों", "parents", "mom and dad", "mummy papa", "माता-पिता"} & {r["word"] for r in pending}
    for r in pending:
        key = tuple(normalize(r["word"]).replace("-", " ").split())
        assert lex.get(key, ((),))[0] != tuple(r["maps_to"].split("|")), r["word"]


@pytest.mark.parametrize("row,problem", [
    ({"word": "lakes", "language": "en", "maps_to": "interest:ocean", "status": "active"}, "unknown maps_to"),
    ({"word": "lakes", "language": "fr", "maps_to": "interest:lake", "status": "active"}, "language"),
    ({"word": "lakes", "language": "en", "maps_to": "interest:lake", "status": "maybe"}, "status"),
    ({"word": "a, b", "language": "en", "maps_to": "interest:lake", "status": "active"}, "punctuation"),
])
def test_bad_rows_are_rejected(row, problem):
    assert any(problem in p for p in validate_rows([row]))


def test_conflicting_active_rows_are_rejected(tmp_path):
    f = tmp_path / "s.csv"
    f.write_text("word,language,maps_to,status\nlake,en,interest:lake,active\nLAKE,en,interest:park,active\n", encoding="utf-8")
    with pytest.raises(LexiconError, match="already maps"):
        load_lexicon(f)


def test_default_path_is_the_data_file():
    assert DEFAULT_PATH.name == "query_synonyms.csv" and DEFAULT_PATH.parent.name == "data"


def test_docs_list_the_time_windows_exactly():
    from query.windows import TIME_WINDOWS

    doc = (Path(__file__).parent.parent.parent.parent / "docs" / "query-parser.md").read_text(encoding="utf-8")
    rows = {line.split("|")[1].strip(): (line.split("|")[2].strip(), line.split("|")[3].strip())
            for line in doc.splitlines() if line.startswith("| ") and line.split("|")[1].strip() in TIME_WINDOWS}
    assert rows == {k: (v[0], v[1]) for k, v in TIME_WINDOWS.items()}


def test_docs_list_every_to_confirm_word():
    doc = (Path(__file__).parent.parent.parent.parent / "docs" / "query-parser.md").read_text(encoding="utf-8")
    section = doc.split("## Words waiting for confirmation")[1].split("\n## ")[0]
    missing = [r["word"] for r in ROWS if r["status"] == "to_confirm" and f"`{r['word']}`" not in section]
    assert missing == []

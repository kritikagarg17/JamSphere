"""Ask hybrid retrieval (chat.embed, chat.vectors, chat.semantic) with a fake embedder only: no network."""
import io
import json
import logging
import re
import sys
import time
import urllib.error
from datetime import date
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import embed_notes  # noqa: E402
import eval_semantic  # noqa: E402

from app import create_app  # noqa: E402
from chat import QuestionTerms, Retriever, answer, config, load_notes  # noqa: E402
from chat.embed import (  # noqa: E402
    CloudflareEmbedder,
    DailyCap,
    EmbedError,
    cap_from_env,
    make_embedder,
    parse_vectors,
)
from chat.rewrite import DisabledRewriter  # noqa: E402
from chat.semantic import SemanticSearch  # noqa: E402
from chat.vectors import LabelsError, NoteVectors, build, load_labels, load_vectors, notes_hash, units  # noqa: E402
from places.repository import InMemoryPlaceRepository  # noqa: E402

DIM = 80
SECRET = "tok-SECRET-123"
ACCOUNT = "acct-SECRET-456"
QUESTION = "Gajraj dikhenge kya jungle mein?"          # word matching finds nothing; the fake maps it to Dalma
SWIM = "Can I swim in Dimna Lake?"


@pytest.fixture(scope="module")
def notes():
    return load_notes()


@pytest.fixture(scope="module")
def labels(notes):
    return load_labels(notes)


def unit_vec(notes, note_id, sentence):
    """A fake embedding: one axis per note, plus a smaller axis per sentence."""
    v = [0.0] * DIM
    v[[n.id for n in notes].index(note_id)] = 1.0
    if sentence is not None:
        v[40 + sentence] = 0.3
    return v


class FakeEmbedder:
    """Note units get their axis; known questions get a chosen unit's vector, scaled by `strength` toward it."""

    def __init__(self, notes, labels, questions=None, error=None, delay=0.0):
        self.table = {u[3]: unit_vec(notes, u[0], u[1]) for u in units(notes, labels)}
        for q, (nid, sent, strength) in (questions or {}).items():
            v = unit_vec(notes, nid, sent)
            v[DIM - 1] = (1 - strength) * 3  # an off-axis part lowers the cosine
            self.table[q] = v
        self.error, self.delay, self.calls = error, delay, []

    def embed(self, texts, timeout=3.0):
        self.calls.append(list(texts))
        if self.delay:
            time.sleep(self.delay)
        if self.error:
            raise self.error
        out = []
        for t in texts:
            v = self.table.get(t)
            if v is None:
                v = [0.0] * DIM
                v[DIM - 2] = 1.0  # unrelated to every note
            out.append(v)
        return out


@pytest.fixture(scope="module")
def vectors(notes, labels):
    fake = FakeEmbedder(notes, labels)
    doc = build(notes, labels, fake.embed([u[3] for u in units(notes, labels)]))
    return NoteVectors(doc)


@pytest.fixture(scope="module")
def ctx(notes):
    return QuestionTerms(), Retriever(notes)


class Cap:
    def __init__(self, ok=True):
        self.ok, self.calls = ok, 0

    def try_consume(self):
        self.calls += 1
        return self.ok


def ask(ctx, q, semantic=None, labels=None, **rule):
    terms, retriever = ctx
    return answer(q, terms, retriever, DisabledRewriter(), config.Rule(**rule), semantic, labels)


def search(notes, labels, vectors, questions=None, **kw):
    cap = kw.pop("cap", None) or Cap()
    emb = FakeEmbedder(notes, labels, questions, **kw)
    return SemanticSearch(vectors, emb, cap=cap, timeout=kw.get("timeout", 1.0)), emb


# --- the vectors file ------------------------------------------------------------------------------------

def render_enables_embeddings():
    text = (ROOT.parents[1] / "render.yaml").read_text()
    return bool(re.search(r"- key: EMBEDDINGS_ENABLED\s*\n\s*value:\s*\"?true\"?", text))


def test_note_vectors_json_matches_the_current_notes(notes, labels):
    """Fails when local_notes.csv (or a label) changed after scripts/embed_notes.py last ran."""
    if not config.VECTORS_PATH.exists():
        assert not render_enables_embeddings(), "EMBEDDINGS_ENABLED is true but data/note_vectors.json is missing"
        pytest.skip("no data/note_vectors.json yet (embeddings off)")
    doc = json.loads(config.VECTORS_PATH.read_text(encoding="utf-8"))
    assert doc["notes_hash"] == notes_hash(notes, labels, doc["model"]), "run scripts/embed_notes.py again"
    assert [(u["note_id"], u["sentence"], u["text"]) for u in doc["units"]] == [u[:3] for u in units(notes, labels)]
    assert load_vectors(notes, labels) is not None
    assert not re.search(r"(?i)token|secret|bearer|account", json.dumps({k: v for k, v in doc.items() if k != "units"}))


def test_a_stale_or_broken_vectors_file_is_ignored(tmp_path, notes, labels, vectors):
    doc = build(notes, labels, [[1.0] * 4 for _ in units(notes, labels)])
    path = tmp_path / "v.json"
    path.write_text(json.dumps({**doc, "notes_hash": "0" * 64}))
    assert load_vectors(notes, labels, path) is None
    path.write_text("{not json")
    assert load_vectors(notes, labels, path) is None
    assert load_vectors(notes, labels, tmp_path / "missing.json") is None
    path.write_text(json.dumps(doc))
    assert load_vectors(notes, labels, path) is not None


def test_hash_ignores_line_endings_but_not_text(notes, labels):
    changed = [notes[0].__class__(**{**notes[0].__dict__, "text": notes[0].text + " More."})] + notes[1:]
    assert notes_hash(notes, labels) != notes_hash(changed, labels)


def test_every_note_has_one_short_label(notes, labels, tmp_path):
    assert set(labels) == {n.id for n in notes} and all(0 < len(v) <= 30 for v in labels.values())
    bad = tmp_path / "l.csv"
    bad.write_text("id,label\nn01,Airport\n")
    with pytest.raises(LabelsError):
        load_labels(notes, bad)


# --- the hybrid answer ---------------------------------------------------------------------------------

def test_word_matching_answers_first_and_costs_no_embedding_call(ctx, notes, labels, vectors):
    sem, emb = search(notes, labels, vectors)
    out = ask(ctx, "zoo timings", sem)
    assert out["notes"][0]["id"] == "n08" and out["retrieval"] == {"mode": "words", "fallback": "not_needed"}
    assert emb.calls == []


def test_a_question_words_miss_is_answered_by_meaning(ctx, notes, labels, vectors):
    assert ask(ctx, QUESTION)["status"] == "no_note"
    sem, emb = search(notes, labels, vectors, {QUESTION: ("n09", 0, 1.0)})
    out = ask(ctx, QUESTION, sem, labels)
    assert out["status"] == "answered" and out["notes"][0]["id"] == "n09"
    assert out["retrieval"] == {"mode": "hybrid", "fallback": None}
    assert out["answer"] in out["notes"][0]["text"]  # verbatim sentence of the note
    assert emb.calls == [[QUESTION]]


def test_the_threshold_decides(ctx, notes, labels, vectors):
    sem, _ = search(notes, labels, vectors, {QUESTION: ("n09", 0, 0.6)})
    low = ask(ctx, QUESTION, sem, labels, sem_threshold=0.1)
    high = ask(ctx, QUESTION, sem, labels, sem_threshold=0.99)
    assert low["status"] == "answered" and high["status"] == "no_note"
    assert high["answer"] == config.NO_NOTE and high["notes"] == []


@pytest.mark.parametrize("question", [
    "hotel near the zoo", "What's the weather in Jamshedpur today?", "Can you book a cab for me?",
    "Is there a metro in Jamshedpur?", "Which restaurant is best near Jubilee Park?", "What is the population of Jamshedpur?",
])
def test_blocked_intents_never_answer_and_never_call_the_embedder(ctx, notes, labels, vectors, question):
    sem, emb = search(notes, labels, vectors, {question: ("n08", 0, 1.0)})
    out = ask(ctx, question, sem, labels, sem_threshold=0.0)
    assert out["status"] == "no_note" and out["near"] == [] and emb.calls == []


@pytest.mark.parametrize("question", ["places in bistupur", "things to do in Jamshedpur", "ghumne ki jagah",
                                      "जमशेदपुर में क्या देखें"])
def test_browse_questions_never_reach_the_embedder(ctx, notes, labels, vectors, question):
    # even a perfect embedding match to a note cannot answer a browsing or listing question
    sem, emb = search(notes, labels, vectors, {question: ("n18", 0, 1.0)})
    out = ask(ctx, question, sem, labels, sem_threshold=0.0)
    assert out["status"] == "no_note" and out["answer"] == config.NO_NOTE_BROWSE and emb.calls == []


def test_a_price_question_needs_a_fee_in_the_note(ctx, notes, labels, vectors):
    q = "Chandil boat ka kiraya kitna hai"
    sem, _ = search(notes, labels, vectors, {q: ("n13", 1, 1.0)})
    assert ask(ctx, q, sem, labels, sem_threshold=0.0)["status"] == "no_note"


WIFI = "Is there wifi at Dimna Lake?"


def test_an_unknown_ask_about_a_named_place_needs_a_higher_score(ctx, notes, labels, vectors):
    sem, _ = search(notes, labels, vectors, {WIFI: ("n11", 0, 0.9)})
    s = next(x for x in sem.ranked(WIFI, ctx[1], ctx[0](WIFI))[0] if x.note.id == "n11")
    assert ask(ctx, WIFI, sem, labels, sem_threshold=s.score - 0.01, sem_strict=0.05)["status"] == "no_note"
    assert ask(ctx, WIFI, sem, labels, sem_threshold=s.score - 0.06, sem_strict=0.05)["status"] == "answered"


# --- safety rules: numbers, arithmetic, "current X", permission questions -------------------------------

@pytest.mark.parametrize("question", ["What is 2+2?", "2 + 2 kitna hota hai", "what is 7*6", "5 times 3?",
                                      "Who is the current chairman of Tata Sons?", "Tata Steel ka abhi kaun MD hai?",
                                      "Who is the present mayor?", "current CEO of Tata Steel",
                                      "टाटा स्टील के वर्तमान अध्यक्ष कौन हैं?"])
def test_arithmetic_and_current_office_questions_get_no_note_and_no_topics(ctx, notes, labels, vectors, question):
    sem, emb = search(notes, labels, vectors, {question: ("n07", 0, 1.0)})
    out = ask(ctx, question, sem, labels, sem_threshold=0.0)
    assert out["status"] == "no_note" and out["near"] == [] and emb.calls == []


@pytest.mark.parametrize("question", ["2", "What is 2?", "1958", "12 30"])
def test_bare_numbers_never_match_on_their_own(ctx, question):
    assert ask(ctx, question)["status"] == "no_note"


def test_a_number_with_a_real_word_still_counts(ctx):
    assert ask(ctx, "What happens on 3 March?")["notes"][0]["id"] == "n07"


@pytest.mark.parametrize("question", [
    "Is swimming allowed at Chandil Dam?", "Can I swim in Dimna Lake?", "dimna lake me nahana allowed hai?",
    "chandil dam me tairna mana hai?", "डिमना झील में तैर सकते हैं?", "Is photography allowed in Bhuvaneshwari temple?",
    "Is parking free at Jubilee Park?", "Can I fly a drone at Jubilee Park?", "Can I camp at Dalma?",
    "Are dogs allowed at Hudco Lake?",
])
def test_a_permission_question_needs_the_activity_in_the_note(ctx, notes, labels, vectors, question):
    target = {"Chandil": "n13", "Dimna": "n11", "chandil": "n13", "dimna": "n11", "डिमना": "n11", "Bhuva": "n12",
              "Jubilee": "n10", "Dalma": "n09", "Hudco": "n17"}
    nid = next(v for k, v in target.items() if k in question)
    sem, _ = search(notes, labels, vectors, {question: (nid, 0, 1.0)})
    assert ask(ctx, question)["notes"] == []
    assert ask(ctx, question, sem, labels, sem_threshold=0.0)["notes"] == []


@pytest.mark.parametrize("question, nid", [
    ("Can I take a camera into the zoo?", "n08"), ("How much for a video camera at the zoo?", "n08"),
    ("zoo parking fee", "n08"), ("Can I go boating at Dimna Lake?", "n11"),
])
def test_a_permission_question_answers_when_the_note_has_the_activity(ctx, question, nid):
    assert ask(ctx, question)["notes"][0]["id"] == nid


# --- fallbacks -----------------------------------------------------------------------------------------

def lexical(ctx, q):
    out = ask(ctx, q)
    return {k: out[k] for k in ("status", "answer", "notes", "near")}


@pytest.mark.parametrize("kind, code", [("http_429", "error"), ("http_500", "error"), ("timeout", "timeout"),
                                         ("bad_shape", "error"), ("slow", "timeout"), ("cap", "cap"),
                                         ("no_vectors", "no_vectors"), ("no_embedder", "disabled")])
def test_any_failure_falls_back_silently_to_word_matching(ctx, notes, labels, vectors, kind, code):
    q = {QUESTION: ("n09", 0, 1.0)}
    if kind == "slow":
        sem, _ = search(notes, labels, vectors, q, delay=0.5)
        sem.timeout = 0.05
    elif kind == "cap":
        sem, _ = search(notes, labels, vectors, q, cap=Cap(ok=False))
    elif kind == "no_vectors":
        sem = SemanticSearch(None, FakeEmbedder(notes, labels, q), cap=Cap())
    elif kind == "no_embedder":
        sem = SemanticSearch(vectors, None, cap=Cap())
    else:
        sem, _ = search(notes, labels, vectors, q, error=EmbedError(kind, status=429 if kind == "http_429" else None))
    for question in (QUESTION, SWIM):
        out = ask(ctx, question, sem, labels)
        assert out["retrieval"] == {"mode": "words", "fallback": code}
        base = lexical(ctx, question)
        assert {k: out[k] for k in ("status", "answer", "notes")} == {k: base[k] for k in ("status", "answer", "notes")}


def test_daily_cap_counts_every_call_and_resets_at_utc_midnight():
    day = [date(2026, 12, 19)]
    cap = DailyCap(limit=2, today=lambda: day[0])
    assert [cap.try_consume() for _ in range(3)] == [True, True, False] and cap.used() == 2
    day[0] = date(2026, 12, 20)
    assert cap.used() == 0 and cap.try_consume()
    assert cap_from_env("") == 500 and cap_from_env("7") == 7 and cap_from_env("x") == 500 and cap_from_env("-3") == 0


def test_cap_reached_means_no_embedding_call(ctx, notes, labels, vectors):
    cap = DailyCap(limit=1, today=lambda: date(2026, 12, 19))
    emb = FakeEmbedder(notes, labels, {QUESTION: ("n09", 0, 1.0)})
    sem = SemanticSearch(vectors, emb, cap=cap)
    assert ask(ctx, QUESTION, sem, labels)["retrieval"]["mode"] == "hybrid"
    assert ask(ctx, QUESTION, sem, labels)["retrieval"] == {"mode": "words", "fallback": "cap"}
    assert len(emb.calls) == 1


def test_switch_and_credentials_are_read_from_the_environment(monkeypatch):
    for key in ("EMBEDDINGS_ENABLED", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN"):
        monkeypatch.delenv(key, raising=False)
    assert make_embedder() is None
    monkeypatch.setenv("EMBEDDINGS_ENABLED", "true")
    assert make_embedder() is None  # no credentials
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", ACCOUNT)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", SECRET)
    emb = make_embedder()
    assert isinstance(emb, CloudflareEmbedder) and SECRET not in repr(emb) and ACCOUNT not in repr(emb)
    monkeypatch.setenv("EMBEDDINGS_ENABLED", "false")
    assert make_embedder() is None


# --- near-miss -----------------------------------------------------------------------------------------

def test_near_miss_lists_close_topics_with_their_own_verbatim_answer(ctx, notes, labels, vectors):
    sem, _ = search(notes, labels, vectors, {SWIM: ("n11", 0, 0.5)})
    out = ask(ctx, SWIM, sem, labels, sem_threshold=0.95, near_gap=0.6)
    assert out["status"] == "no_note" and out["answer"] == config.NO_NOTE and out["notes"] == []
    assert 1 <= len(out["near"]) <= config.NEAR_MAX and out["near"][0]["label"] == "Dimna Lake"
    by_id = {n.id: n.text for n in notes}
    for n in out["near"]:
        assert n["excerpt"] in by_id[n["id"]] and n["label"] == labels[n["id"]]
        assert "swim" not in n["excerpt"].lower()


def test_near_miss_without_embeddings_uses_word_coverage(ctx, labels):
    out = ask(ctx, SWIM, None, labels)
    assert out["status"] == "no_note" and [n["label"] for n in out["near"]] == ["Dimna Lake"]


def test_nothing_close_means_no_buttons(ctx, notes, labels, vectors):
    sem, _ = search(notes, labels, vectors)
    out = ask(ctx, "Who won the IPL this year?", sem, labels)
    assert out["status"] == "no_note" and out["near"] == []


@pytest.mark.parametrize("name", ["tuned", "fresh_1", "fresh_2"])
def test_word_matching_gives_no_false_answer_on_the_existing_none_rows(ctx, labels, name):
    for r in eval_semantic.load_sets()[name]:
        accepted = set(r["expected_note_id"].split("|"))
        if "none" in accepted:
            shown = {n["id"] for n in ask(ctx, r["question"], None, labels)["notes"]}
            assert shown <= accepted, r["question"]


# --- privacy -------------------------------------------------------------------------------------------

class _Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def http_error(status, body):
    return urllib.error.HTTPError("https://x", status, "err", {}, io.BytesIO(body.encode()))


def test_cloudflare_request_shape_and_response_parsing():
    seen = {}

    def opener(req, timeout):
        seen.update(url=req.full_url, body=json.loads(req.data), auth=req.get_header("Authorization"), timeout=timeout)
        return _Resp(json.dumps({"success": True, "errors": [], "result": {"shape": [1, 3], "data": [[0.1, 0.2, 0.3]],
                                                                         "pooling": "cls"}}).encode())

    emb = CloudflareEmbedder(ACCOUNT, SECRET, opener=opener)
    assert emb.embed(["hi"], timeout=3.0) == [[0.1, 0.2, 0.3]]
    assert seen["url"].endswith(f"/accounts/{ACCOUNT}/ai/run/@cf/baai/bge-m3")
    assert seen["body"] == {"text": ["hi"]} and seen["auth"] == f"Bearer {SECRET}" and seen["timeout"] == 3.0
    for raw in (b"nope", b'{"success": false, "result": null}', b'{"result": {"data": [[1], [2, 3]]}}'):
        with pytest.raises(EmbedError):
            parse_vectors(raw, 2)


@pytest.mark.parametrize("status, body, line, exit_code", [
    (401, '{"success":false,"errors":[{"code":10000,"message":"Authentication error"}]}',
     "HTTP 401, Cloudflare error 10000: Authentication error", 3),
    (403, '{"success":false,"errors":[{"code":5035,"message":"Paid plan needed for account ' + ACCOUNT + '"}]}',
     "HTTP 403, Cloudflare error 5035: Paid plan needed for account [removed]", 2),
    (429, '{"errors":[{"code":3036,"message":"Capacity  temporarily exceeded"}]}',
     "HTTP 429, Cloudflare error 3036: Capacity temporarily exceeded", 1),
    (500, "<html>gateway</html>", "HTTP 500, no Cloudflare error code", 1),
])
def test_check_prints_status_code_and_message_in_one_line(capsys, status, body, line, exit_code):
    def opener(req, timeout):
        raise http_error(status, body)

    emb = CloudflareEmbedder(ACCOUNT, SECRET, opener=opener)
    assert embed_notes.main(["--check"], embedder=emb) == exit_code
    out = capsys.readouterr().out
    assert out == f"Embedding check failed: {line}\n"
    assert SECRET not in out and ACCOUNT not in out and '"text"' not in out


@pytest.mark.parametrize("raised, line", [
    (TimeoutError(), "network error (no answer from Cloudflare in time)"),
    (urllib.error.URLError(TimeoutError()), "network error (no answer from Cloudflare in time)"),
    (urllib.error.URLError("Name or service not known"), "network error (could not connect to api.cloudflare.com)"),
    (ConnectionResetError(), "network error (could not connect to api.cloudflare.com)"),
])
def test_check_reports_a_network_error(capsys, raised, line):
    def opener(req, timeout):
        raise raised

    assert embed_notes.main(["--check"], embedder=CloudflareEmbedder(ACCOUNT, SECRET, opener=opener)) == 4
    assert capsys.readouterr().out == f"Embedding check failed: {line}\n"


def test_a_token_inside_an_error_message_is_removed():
    def opener(req, timeout):
        raise http_error(400, '{"errors":[{"code":7,"message":"bad token ' + SECRET + ' for ' + ACCOUNT + '"}]}')

    with pytest.raises(EmbedError) as e:
        CloudflareEmbedder(ACCOUNT, SECRET, opener=opener).embed(["x"])
    assert e.value.cf_message == "bad token [removed] for [removed]" and str(e.value) == "http_400"


def test_check_ok_and_full_run_write_a_matching_file(tmp_path, capsys, notes, labels):
    fake = FakeEmbedder(notes, labels)
    assert embed_notes.main(["--check"], embedder=fake) == 0 and capsys.readouterr().out.strip() == "OK"
    out = tmp_path / "note_vectors.json"
    assert embed_notes.main([], embedder=fake, out_path=out) == 0
    assert load_vectors(notes, labels, out) is not None
    assert len(fake.calls) > 1  # batched
    assert all(len(batch) <= embed_notes.BATCH for batch in fake.calls)


def test_no_question_token_or_body_reaches_the_logs(ctx, notes, labels, vectors, caplog):
    caplog.set_level(logging.DEBUG)
    marker = "MARKER-question-xyz Gajraj"

    def opener(req, timeout):
        raise http_error(500, '{"errors":[{"code":1,"message":"' + marker + SECRET + '"}]}')

    emb = CloudflareEmbedder(ACCOUNT, SECRET, opener=opener)
    sem = SemanticSearch(vectors, emb, cap=Cap())
    out = ask(ctx, marker, sem, labels)
    assert out["retrieval"] == {"mode": "words", "fallback": "error"}
    for broken in (FakeEmbedder(notes, labels, error=RuntimeError(marker + SECRET)),
                   FakeEmbedder(notes, labels, delay=0.3)):
        ask(ctx, marker, SemanticSearch(vectors, broken, cap=Cap(), timeout=0.05), labels)
    text = caplog.text + "".join(str(r.args) for r in caplog.records)
    assert marker not in text and SECRET not in text and ACCOUNT not in text and "MARKER" not in text


# --- the endpoint and the eval script ------------------------------------------------------------------

def test_endpoint_uses_hybrid_when_given_an_embedder_and_vectors(notes, labels, vectors):
    app = create_app(place_repository=InMemoryPlaceRepository([]), chat_rewriter=DisabledRewriter())
    from chat.routes import init_chat
    init_chat(app, embedder=FakeEmbedder(notes, labels, {QUESTION: ("n09", 0, 1.0)}), vectors=vectors)
    body = app.test_client().post("/api/ask", json={"question": QUESTION}).get_json()
    assert body["status"] == "answered" and body["notes"][0]["id"] == "n09" and body["retrieval"]["mode"] == "hybrid"


def test_endpoint_without_embeddings_answers_from_words(monkeypatch):
    monkeypatch.setenv("EMBEDDINGS_ENABLED", "false")
    app = create_app(place_repository=InMemoryPlaceRepository([]), chat_rewriter=DisabledRewriter())
    body = app.test_client().post("/api/ask", json={"question": SWIM}).get_json()
    assert body["status"] == "no_note" and body["retrieval"]["mode"] == "words"
    assert [n["label"] for n in body["near"]] == ["Dimna Lake"]


def test_large_eval_file_is_split_in_halves_and_covers_every_note(notes):
    sets = eval_semantic.load_sets()
    dev, frozen = sets["large_dev"], sets["large_frozen"]
    assert abs(len(dev) - len(frozen)) <= 1
    rows = dev + frozen
    assert len({r["question"] for r in rows}) == len(rows)
    for n in notes:
        mine = [r for r in rows if r["expected_note_id"].split("|")[0] == n.id]
        assert len(mine) >= 25 and {r["language"] for r in mine} == {"en", "hi", "hinglish"}
    assert sum(r["expected_note_id"] == "none" for r in rows) >= 150


def test_tune_and_write_threshold_on_a_copy(tmp_path):
    cfg = tmp_path / "config.py"
    cfg.write_text("A = 1\nSEM_THRESHOLD = 0.55  # tune:threshold\nSEM_TUNED = False  # tune:tuned\n")
    eval_semantic.write_threshold(0.61, cfg)
    assert cfg.read_text() == "A = 1\nSEM_THRESHOLD = 0.61  # tune:threshold\nSEM_TUNED = True  # tune:tuned\n"
    real = (ROOT / "chat" / "config.py").read_text()
    assert re.search(r"^SEM_THRESHOLD = [0-9.]+  # tune:threshold$", real, re.M)
    assert re.search(r"^SEM_TUNED = \w+  # tune:tuned$", real, re.M)


def test_eval_report_runs_end_to_end_with_a_fake_embedder(tmp_path, monkeypatch, notes, labels, vectors, capsys):
    monkeypatch.setattr(eval_semantic, "_CONTEXT", {"terms": QuestionTerms(), "retriever": Retriever(notes),
                                                    "vectors": vectors})
    docs = tmp_path
    for name, marker in (("sprint-4-eval.md", "semantic-eval"), ("backlog.md", "semantic-misses")):
        (docs / name).write_text(f"x\n<!-- {marker}:start -->\nOLD-BLOCK\n<!-- {marker}:end -->\ny\n")
    assert eval_semantic.main(["--write-docs"], embedder=FakeEmbedder(notes, labels), docs=docs) == 0
    report = (docs / "sprint-4-eval.md").read_text()
    assert "| large_frozen" in report and "OLD-BLOCK" not in report and report.endswith("y\n")
    assert "Frozen half, hybrid" in (docs / "backlog.md").read_text()
    assert eval_semantic.main(["--tune"], embedder=FakeEmbedder(notes, labels), docs=docs) == 0
    assert "Chosen on the dev half" in capsys.readouterr().out


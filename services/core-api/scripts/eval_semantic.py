"""Ask retrieval: word matching only vs hybrid (word matching, then embeddings), on every question set.

Run from services/core-api, with CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN set in your own shell and
data/note_vectors.json made by scripts/embed_notes.py:

  python scripts/eval_semantic.py --tune [--write]   choose SEM_THRESHOLD on the DEV half of
                                                      data/chat_eval_large.csv; --write puts it in chat/config.py
  python scripts/eval_semantic.py [--write-docs]      the final report; the FROZEN half is the headline.
                                                      --write-docs fills the marked blocks in docs/sprint-4-eval.md
                                                      and docs/backlog.md with the numbers and the frozen misses

Sets and how they were used:
  large_dev     tuning: the threshold is chosen here (best recall - wrong-note - false-answer, adding at most
                2 points of false-answer rate to word matching alone)
  large_frozen  never used for tuning; its numbers are the ones reported
  tuned, fresh_1, fresh_2   older sets, already used to tune word matching (dev sets). Tuning also requires
                0 false answers on their "none" rows, so they are used for tuning too.

  recall            answerable questions whose expected note is shown (fresh_2: and the short answer has
                    its expected words)
  wrong-note rate   answerable questions answered with other notes only
  false-answer rate "none" questions that got a note

Question vectors are cached in .cache/question_vectors.json (keyed by a hash; no question text, no key).
Prints no key, no token and no response body.
"""
import argparse
import csv
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from chat import QuestionTerms, Retriever, answer, config, load_notes  # noqa: E402
from chat.embed import MODEL, CloudflareEmbedder, EmbedError, credentials  # noqa: E402
from chat.rewrite import DisabledRewriter  # noqa: E402
from chat.semantic import SemanticSearch  # noqa: E402
from chat.vectors import load_labels, load_vectors  # noqa: E402

DATA = ROOT / "data"
LARGE = DATA / "chat_eval_large.csv"
OLD = {"tuned": DATA / "chat_eval_questions.csv", "fresh_1": DATA / "chat_eval_fresh.csv",
       "fresh_2": DATA / "chat_eval_fresh2.csv"}
CACHE = ROOT / ".cache" / "question_vectors.json"
CONFIG = ROOT / "chat" / "config.py"
DOCS = ROOT.parent.parent / "docs"
GRID = [round(0.30 + 0.01 * i, 2) for i in range(56)]  # 0.30 .. 0.85
MAX_ADDED_FALSE = 0.02  # tuning: hybrid may add at most this much false-answer rate to word matching (dev half)
BATCH = 25


def load_sets():
    """{set name: [row]} with question, language, expected (set of ids or "none"), expected_text."""
    out = {"large_dev": [], "large_frozen": []}
    with open(LARGE, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            out["large_" + r["half"]].append({**r, "expected_text": ""})
    for name, path in OLD.items():
        with open(path, encoding="utf-8-sig", newline="") as f:
            out[name] = [{**r, "expected_text": r.get("expected_text") or ""} for r in csv.DictReader(f)]
    return out


class CachedEmbedder:
    """Embeds each distinct question once (batched) and keeps the vectors in .cache by question hash."""

    def __init__(self, inner, cache_path=CACHE):
        self.inner, self.path = inner, Path(cache_path)
        self.vectors = json.loads(self.path.read_text()) if self.path.exists() else {}

    @staticmethod
    def key(text):
        return hashlib.sha256(f"{MODEL}\n{text}".encode()).hexdigest()

    def prefetch(self, texts):
        todo = list(dict.fromkeys(t for t in texts if self.key(t) not in self.vectors))
        for i in range(0, len(todo), BATCH):
            chunk = todo[i:i + BATCH]
            for t, v in zip(chunk, self.inner.embed(chunk, timeout=60.0)):
                self.vectors[self.key(t)] = v
        if todo and self.path:
            self.path.parent.mkdir(exist_ok=True)
            self.path.write_text(json.dumps(self.vectors))

    def embed(self, texts, timeout=None):
        return [self.vectors[self.key(t)] for t in texts]


class _NoCap:
    def try_consume(self):
        return True


def score(rows, run):
    """{recall, wrong, false, answerable, none, misses: [...], false_answers: [...]} for one set and one mode."""
    hits = wrong = false = n_ans = n_none = 0
    misses, falses = [], []
    for r in rows:
        out = run(r["question"])
        shown = [n["id"] for n in out["notes"]]
        accepted = set(r["expected_note_id"].split("|"))
        if "none" in accepted:
            n_none += 1
            if shown and not set(shown) <= accepted:
                false += 1
                falses.append((r["question"], shown))
            continue
        n_ans += 1
        ok = bool(accepted & set(shown))
        if ok and r["expected_text"]:
            ok = r["expected_text"].lower() in out["answer"].lower()
        hits += ok
        if shown and not ok:
            wrong += 1
        if not ok:
            misses.append((r["question"], r["language"], r["expected_note_id"], shown))
    rate = lambda k, n: round(k / n, 3) if n else None  # noqa: E731
    return {"recall": rate(hits, n_ans), "wrong": rate(wrong, n_ans), "false": rate(false, n_none),
            "answerable": n_ans, "none": n_none, "false_count": false, "misses": misses, "false_answers": falses}


class _MemoVectors:
    """The note vectors, remembering each question's similarities so the threshold grid does not recompute them."""

    def __init__(self, vectors):
        self.inner, self.memo = vectors, {}

    def similarities(self, qvec):
        key = hash(tuple(qvec))
        if key not in self.memo:
            self.memo[key] = self.inner.similarities(qvec)
        return self.memo[key]


_CONTEXT = {}


def _context():
    if not _CONTEXT:
        notes = load_notes()
        labels = load_labels(notes)
        vectors = load_vectors(notes, labels)
        if vectors is None:
            raise SystemExit("data/note_vectors.json is missing or does not match the notes: "
                             "run scripts/embed_notes.py")
        _CONTEXT.update(terms=QuestionTerms(), retriever=Retriever(notes), vectors=_MemoVectors(vectors))
    return _CONTEXT


def runners(embedder, threshold=None):
    c = _context()
    terms, retriever, rw = c["terms"], c["retriever"], DisabledRewriter()
    rule = config.Rule(**({"sem_threshold": threshold} if threshold is not None else {}))
    sem = SemanticSearch(c["vectors"], embedder, cap=_NoCap(), timeout=30.0)
    return (lambda q: answer(q, terms, retriever, rw, rule)), (lambda q: answer(q, terms, retriever, rw, rule, sem))


def tune(sets, embedder):
    """The threshold with the best dev recall - wrong - false, under the false-answer limits; ties go higher.

    Limits: no false answer on the older sets' "none" rows, and at most MAX_ADDED_FALSE more false-answer rate
    than word matching alone on the dev half (word matching answers first, so its own false answers stay).
    """
    lexical, _ = runners(embedder)
    base_false = score(sets["large_dev"], lexical)["false"]
    best = None
    for t in GRID:
        _, hybrid = runners(embedder, t)
        dev = score(sets["large_dev"], hybrid)
        old_false = sum(score(sets[name], hybrid)["false_count"] for name in OLD)
        if dev["false"] - base_false > MAX_ADDED_FALSE + 1e-9 or old_false:
            continue
        value = dev["recall"] - dev["wrong"] - dev["false"]
        if best is None or value >= best[0]:
            best = (value, t, dev)
    if best is None:
        raise SystemExit("No threshold keeps the false-answer limits; SEM_THRESHOLD left unchanged.")
    return best[1], best[2]


def write_threshold(t, path=CONFIG):
    text = path.read_text(encoding="utf-8")
    text = re.sub(r"^SEM_THRESHOLD = [0-9.]+  # tune:threshold$", f"SEM_THRESHOLD = {t:.2f}  # tune:threshold", text,
                  count=1, flags=re.M)
    text = re.sub(r"^SEM_TUNED = \w+  # tune:tuned$", "SEM_TUNED = True  # tune:tuned", text, count=1, flags=re.M)
    path.write_text(text, encoding="utf-8")


def pct(x):
    return "n/a" if x is None else f"{x * 100:.1f}%"


def table(results, names):
    lines = ["| Set | Used for tuning | Mode | Recall | Wrong-note rate | False-answer rate |",
             "|---|---|---|---|---|---|"]
    used = {"large_dev": "yes (threshold)", "large_frozen": "no", "tuned": "yes (earlier)",
            "fresh_1": "yes (earlier)", "fresh_2": "yes (earlier)"}
    for name in names:
        for mode in ("lexical", "hybrid"):
            s = results[name][mode]
            lines.append(f"| {name} ({s['answerable']} + {s['none']} none) | {used[name]} | {mode} | {pct(s['recall'])} "
                         f"| {pct(s['wrong'])} | {pct(s['false'])} |")
    return "\n".join(lines)


def misses_block(frozen):
    head = (f"Frozen half, hybrid: {len(frozen['misses'])} answerable questions missed, "
            f"{len(frozen['false_answers'])} false answers.")
    lines = [head]
    for q, lang, exp, shown in frozen["misses"]:
        lines.append(f"- ({lang}) {q} — expected {exp}, got {', '.join(shown) if shown else 'no note'}")
    for q, shown in frozen["false_answers"]:
        lines.append(f"- (false answer) {q} — got {', '.join(shown)}")
    return "\n".join(lines)


def replace_block(path, name, body):
    start, end = f"<!-- {name}:start -->", f"<!-- {name}:end -->"
    text = path.read_text(encoding="utf-8")
    if start not in text or end not in text:
        raise SystemExit(f"{path.name}: markers {start} ... {end} not found")
    head, rest = text.split(start, 1)
    _, tail = rest.split(end, 1)
    path.write_text(f"{head}{start}\n{body}\n{end}{tail}", encoding="utf-8")


def main(argv=None, embedder=None, docs=DOCS):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--tune", action="store_true", help="choose the threshold on the dev half")
    ap.add_argument("--write", action="store_true", help="with --tune: write it into chat/config.py")
    ap.add_argument("--write-docs", action="store_true", help="fill the marked blocks in the docs")
    args = ap.parse_args(argv)
    sets = load_sets()
    if embedder is None:
        creds = credentials()
        if not creds:
            print("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in this shell first.")
            return 1
        embedder = CachedEmbedder(CloudflareEmbedder(*creds))
    try:
        if hasattr(embedder, "prefetch"):
            embedder.prefetch([r["question"] for rows in sets.values() for r in rows])
    except EmbedError as e:
        print(f"Embedding failed: {f'HTTP {e.status}' if e.status else e.code}"
              + (f", error code {e.cf_code}" if e.cf_code is not None else ""))
        return 1
    if args.tune:
        t, dev = tune(sets, embedder)
        print(f"Chosen on the dev half: SEM_THRESHOLD = {t:.2f} (dev recall {pct(dev['recall'])}, "
              f"wrong-note {pct(dev['wrong'])}, false-answer {pct(dev['false'])})")
        if args.write:
            write_threshold(t)
            print("Written to chat/config.py.")
        return 0
    lexical, hybrid = runners(embedder)
    results = {name: {"lexical": score(rows, lexical), "hybrid": score(rows, hybrid)} for name, rows in sets.items()}
    print(f"SEM_THRESHOLD = {config.SEM_THRESHOLD:.2f} ({'tuned on the dev half' if config.SEM_TUNED else 'provisional, untuned'})")
    print(table(results, ["large_frozen"]))
    if args.write_docs:
        body = (f"SEM_THRESHOLD {config.SEM_THRESHOLD:.2f}, {'chosen on the dev half' if config.SEM_TUNED else 'untuned'}"
                f". Headline: the frozen half.\n\n"
                + table(results, ["large_frozen", "large_dev", "tuned", "fresh_1", "fresh_2"]))
        frozen_misses = misses_block(results["large_frozen"]["hybrid"])
        replace_block(Path(docs) / "sprint-4-eval.md", "semantic-eval", f"{body}\n\n{frozen_misses}")
        replace_block(Path(docs) / "backlog.md", "semantic-misses", frozen_misses)
        print("Docs updated: docs/sprint-4-eval.md and docs/backlog.md.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

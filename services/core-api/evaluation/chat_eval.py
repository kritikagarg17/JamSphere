"""Ask chat retrieval evaluation over data/chat_eval_questions.csv (question, language, expected_note_id, review).

expected_note_id is a note id, or "none" when the right answer is "I don't have a note on that."
  hit rate          answerable questions whose expected note is among the notes shown
  top-1 rate        answerable questions whose expected note is shown first
  false-answer rate "none" questions that got a note instead of "I don't have a note on that."
  wrong answers     answerable questions answered with other notes only
Rows marked review are counted like the rest and listed, for a human to confirm the expected id.

Run from services/core-api:  python -m evaluation.chat_eval [--json PATH]   (no LLM, no network)
"""
import argparse
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

from chat import QuestionTerms, Retriever, answer, config, load_notes

QUESTIONS_PATH = Path(__file__).resolve().parent.parent / "data" / "chat_eval_questions.csv"
COLUMNS = ["question", "language", "expected_note_id", "review"]


class _NoRewrite:
    def rewrite(self, note):
        return None, "disabled"


def load_questions(path=QUESTIONS_PATH, note_ids=None):
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != COLUMNS:
            raise ValueError(f"columns must be {', '.join(COLUMNS)}")
        rows = list(reader)
    for n, r in enumerate(rows, start=2):
        if r["language"] not in ("en", "hi", "hinglish"):
            raise ValueError(f"line {n}: language must be en, hi or hinglish")
        if note_ids is not None and r["expected_note_id"] != "none" and r["expected_note_id"] not in note_ids:
            raise ValueError(f"line {n}: unknown note id {r['expected_note_id']}")
    return rows


def _rate(k, n):
    return round(k / n, 3) if n else None


def evaluate(rows=None, notes=None, threshold=None, min_evidence=None):
    notes = notes or load_notes()
    rows = rows if rows is not None else load_questions(note_ids={n.id for n in notes})
    terms, retriever = QuestionTerms(), Retriever(notes)
    results, by_lang = [], defaultdict(lambda: {"answerable": 0, "hits": 0, "none": 0, "false_answers": 0})
    for r in rows:
        out = answer(r["question"], terms, retriever, _NoRewrite(), threshold, min_evidence)
        shown = [n["id"] for n in out["notes"]]
        expected = r["expected_note_id"]
        lang = by_lang[r["language"]]
        if expected == "none":
            ok = not shown
            lang["none"] += 1
            lang["false_answers"] += not ok
        else:
            ok = expected in shown
            lang["answerable"] += 1
            lang["hits"] += ok
        results.append({"question": r["question"], "language": r["language"], "expected": expected, "shown": shown,
                        "ok": ok, "review": bool(r["review"].strip())})
    answerable = [x for x in results if x["expected"] != "none"]
    nones = [x for x in results if x["expected"] == "none"]
    return {
        "questions": len(results),
        "answerable": len(answerable),
        "none": len(nones),
        "hit_rate": _rate(sum(x["ok"] for x in answerable), len(answerable)),
        "top1_rate": _rate(sum(bool(x["shown"]) and x["shown"][0] == x["expected"] for x in answerable), len(answerable)),
        "wrong_answers": sum(bool(x["shown"]) and not x["ok"] for x in answerable),
        "missed": sum(not x["shown"] for x in answerable),
        "false_answer_rate": _rate(sum(not x["ok"] for x in nones), len(nones)),
        "two_notes_shown": sum(len(x["shown"]) == 2 for x in results),
        "by_language": {k: {**v, "hit_rate": _rate(v["hits"], v["answerable"]),
                            "false_answer_rate": _rate(v["false_answers"], v["none"])} for k, v in sorted(by_lang.items())},
        "threshold": config.THRESHOLD if threshold is None else threshold,
        "min_evidence": config.MIN_EVIDENCE if min_evidence is None else min_evidence,
        "failures": [x for x in results if not x["ok"]],
        "to_review": [x for x in results if x["review"]],
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--json", help="write the full result to this path")
    args = ap.parse_args(argv)
    s = evaluate()
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(s, f, indent=2, ensure_ascii=False)
    print(f"{s['questions']} questions: hit rate {s['hit_rate']} ({s['answerable']} answerable), top-1 {s['top1_rate']}, "
          f"false-answer rate {s['false_answer_rate']} ({s['none']} with no note), wrong answers {s['wrong_answers']}")
    for lang, v in s["by_language"].items():
        print(f"  {lang}: hit rate {v['hit_rate']}, false-answer rate {v['false_answer_rate']}")
    for x in s["failures"]:
        print(f"  FAIL {x['question']!r}: expected {x['expected']}, shown {x['shown'] or 'no note'}")
    return 1 if s["failures"] else 0


if __name__ == "__main__":
    sys.exit(main())

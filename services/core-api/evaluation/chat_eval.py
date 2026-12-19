"""Ask chat retrieval evaluation over two question files:

  data/chat_eval_questions.csv  the first 40 (question, language, expected_note_id, review): tuned on, optimistic
  data/chat_eval_fresh.csv      fresh set 1, 15 questions written by the project owner (question, language,
                                expected_note_id) plus 11 "none" rows: scored 6/15 before the recall fix, which was
                                then made while looking at it, so it is optimistic too
  data/chat_eval_fresh2.csv     fresh set 2, 15 questions by the project owner, with expected_text: the words the
                                short answer must contain. Missed 4 live; now a dev set, since the fix used it

expected_note_id is a note id, "none" when the right answer is "I don't have a note on that.", or several
joined by | ("none|n10": either no note or n10 is right; any other note is a false answer).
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

DATA = Path(__file__).resolve().parent.parent / "data"
QUESTIONS_PATH = DATA / "chat_eval_questions.csv"
FRESH_PATH = DATA / "chat_eval_fresh.csv"
FRESH2_PATH = DATA / "chat_eval_fresh2.csv"
LIVE_PATH = DATA / "chat_eval_live.csv"
SETS = {"tuned": QUESTIONS_PATH, "fresh_1": FRESH_PATH, "fresh_2": FRESH2_PATH, "live": LIVE_PATH}
COLUMNS = ["question", "language", "expected_note_id"]


class _NoRewrite:
    def rewrite(self, note, text=None):
        return None, "disabled"


def load_questions(path=QUESTIONS_PATH, note_ids=None):
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames not in (COLUMNS, COLUMNS + ["review"], COLUMNS + ["expected_text"], COLUMNS + ["source"]):
            raise ValueError(f"columns must be {', '.join(COLUMNS)} (and optionally review, expected_text or source)")
        rows = [{**r, "review": r.get("review") or "", "expected_text": r.get("expected_text") or ""} for r in reader]
    for n, r in enumerate(rows, start=2):
        if r["language"] not in ("en", "hi", "hinglish"):
            raise ValueError(f"line {n}: language must be en, hi or hinglish")
        unknown = set(r["expected_note_id"].split("|")) - {"none"} - (note_ids or set())
        if note_ids is not None and unknown:
            raise ValueError(f"line {n}: unknown note id {sorted(unknown)}")
    return rows


def _rate(k, n):
    return round(k / n, 3) if n else None


def evaluate(rows=None, notes=None, rule=None, path=QUESTIONS_PATH):
    notes = notes or load_notes()
    rows = rows if rows is not None else load_questions(path, note_ids={n.id for n in notes})
    terms, retriever = QuestionTerms(), Retriever(notes)
    results, by_lang = [], defaultdict(lambda: {"answerable": 0, "hits": 0, "none": 0, "false_answers": 0})
    for r in rows:
        out = answer(r["question"], terms, retriever, _NoRewrite(), rule)
        shown = [n["id"] for n in out["notes"]]
        accepted = set(r["expected_note_id"].split("|"))
        expected = r["expected_note_id"]
        lang = by_lang[r["language"]]
        if "none" in accepted:
            ok = not shown or set(shown) <= accepted
            lang["none"] += 1
            lang["false_answers"] += not ok
        else:
            ok = bool(accepted & set(shown))
            if ok and r["expected_text"]:
                # the short answer (the sentences shown first) must contain the expected words
                ok = r["expected_text"].lower() in out.get("answer", "").lower()
            lang["answerable"] += 1
            lang["hits"] += ok
        results.append({"question": r["question"], "language": r["language"], "expected": expected, "shown": shown,
                        "ok": ok, "review": bool(r["review"].strip())})
    answerable = [x for x in results if "none" not in x["expected"].split("|")]
    nones = [x for x in results if "none" in x["expected"].split("|")]
    return {
        "questions": len(results),
        "answerable": len(answerable),
        "none": len(nones),
        "hit_rate": _rate(sum(x["ok"] for x in answerable), len(answerable)),
        "correct": sum(x["ok"] for x in results),
        "top1_rate": _rate(sum(bool(x["shown"]) and x["shown"][0] in x["expected"].split("|") for x in answerable),
                           len(answerable)),
        "wrong_answers": sum(bool(x["shown"]) and not x["ok"] for x in answerable),
        "missed": sum(not x["shown"] for x in answerable),
        "false_answer_rate": _rate(sum(not x["ok"] for x in nones), len(nones)),
        "two_notes_shown": sum(len(x["shown"]) == 2 for x in results),
        "by_language": {k: {**v, "hit_rate": _rate(v["hits"], v["answerable"]),
                            "false_answer_rate": _rate(v["false_answers"], v["none"])} for k, v in sorted(by_lang.items())},
        "rule": {k: getattr(rule or config.Rule(), k) for k in
                 ("threshold", "min_evidence", "floor", "min_terms", "margin", "second_ratio", "max_notes")},
        "failures": [x for x in results if not x["ok"]],
        "to_review": [x for x in results if x["review"]],
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--json", help="write the full result to this path")
    args = ap.parse_args(argv)
    results = {name: evaluate(path=path) for name, path in SETS.items()}
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2, ensure_ascii=False)
    for name, s in results.items():
        print(f"{name}: {s['correct']}/{s['questions']} correct; hit rate {s['hit_rate']} ({s['answerable']} answerable), "
              f"top-1 {s['top1_rate']}, false-answer rate {s['false_answer_rate']} ({s['none']} with no note), "
              f"wrong answers {s['wrong_answers']}")
        for lang, v in s["by_language"].items():
            print(f"  {lang}: hit rate {v['hit_rate']}, false-answer rate {v['false_answer_rate']}")
        for x in s["failures"]:
            print(f"  FAIL {x['question']!r}: expected {x['expected']}, shown {x['shown'] or 'no note'}")
    return 1 if any(s["failures"] for s in results.values()) else 0


if __name__ == "__main__":
    sys.exit(main())

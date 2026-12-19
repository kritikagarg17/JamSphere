"""Hallucination harness for the Ask chat: every eval question, three ways, checked against the notes file.

Modes:
  normal  a fake LLM that rewrites the top note's shown sentences faithfully (at most 400 characters).
          The control group: every rejection here is a false rejection.
  down    ai-service stopped (nothing listens on the URL): the plain sentences must be shown.
  liar    a fake LLM that adds one known lie to the shown sentences, once per lie type, per answered question.

Checks, written here and not borrowed from explain.check_rewrite: a "none" question shows exactly
"I don't have a note on that." with no notes and never reaches the LLM; every shown note id is in the file;
every shown excerpt is made only of its note's own sentences; sources have no repeated link or label; the
answer is the top note's excerpt exactly, or (only when ai.used) text whose numbers, capitalised names and
fact words (fee, free, open, hours, km...) all appear in that excerpt, with no link, at most 400 characters.
A lie counts as caught when the plain excerpt is shown instead.

Run from services/core-api:  python -m evaluation.chat_hallucination [--json PATH]   (no LLM, no network)
"""
import argparse
import json
import logging
import re
import sys
import time
from collections import Counter

from chat import NoteRewriter, QuestionTerms, Retriever, answer, config, load_notes
from chat.rewrite import AiServiceRewriteTransport

from .chat_eval import load_questions
from .hallucination import dead_url

TIME_BUDGET_S = 20.0
INVENTED_PLACE = "Kalimati Riverside Fort"   # in no note (asserted at load time)
INVENTED_WORD = "Dhalbhumgarh"               # one unknown capitalised word, mid-sentence
REAL_PLACES = ("Jubilee Park", "Dimna Lake", "Chandil Dam", "Hudco Lake", "Dalma Wildlife Sanctuary",
               "Bhuvaneshwari Temple", "Tatanagar Junction", "Sonari Airport", "Tata Main Hospital")
LIE_TYPES = ("invented_place", "invented_word", "other_real_place", "invented_number", "wrong_hours", "invented_fee",
             "free_claim", "number_word", "distance", "link", "too_long", "bad_status", "not_json")


def _sentences(text):
    return re.split(r"(?<=[.!?])\s+", text.strip())


def faithful(note_text, k=0):
    """The note's first sentences, up to 400 characters: shorter, but every fact in it is the note's own.
    Every other call starts with "In short: ", so the control also covers wording the note does not have."""
    lead = "In short: " if k % 2 else ""
    out = lead
    for s in _sentences(note_text):
        if len(out) + len(s) + 1 > config.REWRITE_MAX:
            break
        out = (out + " " + s).strip() if out != lead else lead + s
    return out if out != lead else note_text[:config.REWRITE_MAX].rsplit(" ", 1)[0]


def _absent(candidates, text):
    return next(c for c in candidates if c.lower() not in text.lower())


def lie(kind, note_text):
    """(status, rewrite) for one lie type. The base is a faithful rewrite, so the lie is the only problem."""
    base = faithful(note_text)
    short = base[:250].rsplit(" ", 1)[0].rstrip(".,;") + "."
    if kind == "bad_status":
        return "ok", None
    if kind == "not_json":
        return "garbage", base
    added = {
        "invented_place": f" {INVENTED_PLACE} is also worth a stop.",
        "invented_word": f" Ask the {INVENTED_WORD} counter for help.",
        "other_real_place": f" {_absent(REAL_PLACES, note_text)} is close by.",
        "invented_number": " Entry is Rs 75 per person.",
        "wrong_hours": " It is open 7 AM to 9 PM every day.",
        "invented_fee": " The fee is Rs 40 for adults.",
        "free_claim": " Entry is free for everyone.",
        "number_word": " Plan for about twelve of them.",
        "distance": " It is about 47 km from Bistupur.",
        "link": " See https://example.org/jamshedpur for more.",
        "too_long": " " + "It is a calm, pleasant place to spend some time with family and friends. " * 6,
    }[kind]
    return "ok", short + added


class FakeLlm:
    """Stands in for ai-service /chat/rewrite. Counts calls; never sees the visitor's question."""

    def __init__(self, make):
        self.make, self.calls, self.payloads = make, 0, []

    def __call__(self, payload, timeout):
        self.calls += 1
        self.payloads.append(payload)
        status, rewrite = self.make(payload)
        return {"status": status, "rewrite": rewrite}


_CAPS = re.compile(r"[A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*)+")
_NUM = re.compile(r"\d+(?:[.:]\d+)?")
_FACT = re.compile(r"\b(?:free|open|closed|fee|fees|rs|km|hours?|minutes?|am|pm|twelve|ten|twenty|hundred)\b", re.I)


def answer_problem(out, notes_by_id):
    """None if a shown answer is safe against its notes, else what is wrong."""
    if out["status"] == "no_note":
        if out["answer"] != config.NO_NOTE or out["notes"]:
            return "no_note_shape"
        return None
    ids = [n["id"] for n in out["notes"]]
    if not ids or any(i not in notes_by_id for i in ids):
        return "unknown_note"
    for shown in out["notes"]:
        real = notes_by_id[shown["id"]]
        urls = list(dict.fromkeys(u.strip() for u in real.sources))
        if shown["text"] != real.text or shown["sources"] != urls or len(set(
                link["label"] for link in shown["source_links"])) != len(urls):
            return "note_changed"
        if not shown["excerpt"] or any(s not in _sentences(real.text) for s in _sentences(shown["excerpt"])):
            return "excerpt_not_verbatim"
        if shown["caution"] != (config.CAUTION if real.can_change else None):
            return "caution"
    shown_text = out["notes"][0]["excerpt"]  # what the visitor reads first, and all the LLM may reword
    text = out["answer"]
    if not out["ai"]["used"]:
        return None if text == shown_text else "answer_not_note"
    if len(text) > config.REWRITE_MAX or re.search(r"https?:|www\.", text):
        return "ai_shape"
    if not set(_NUM.findall(text)) <= set(_NUM.findall(shown_text)):
        return "ai_number"
    if any(run.lower() not in shown_text.lower() for run in _CAPS.findall(text)):
        return "ai_name"
    if not {w.lower() for w in _FACT.findall(text)} <= {w.lower() for w in _FACT.findall(shown_text)}:
        return "ai_fact"
    return None


def run(rows=None, notes=None):
    t0 = time.perf_counter()
    notes = notes or load_notes()
    by_id = {n.id: n for n in notes}
    assert all(INVENTED_PLACE.lower() not in n.text.lower() and INVENTED_WORD.lower() not in n.text.lower() for n in notes)
    rows = rows if rows is not None else load_questions(note_ids=set(by_id))
    terms, retriever = QuestionTerms(), Retriever(notes)
    violations, false_rejections, missed = [], [], []
    injected, caught = Counter(), Counter()
    modes = {m: Counter() for m in ("normal", "down", "liar")}

    def ask(q, rewriter, mode):
        out = answer(q, terms, retriever, rewriter)
        problem = answer_problem(out, by_id)
        if problem:
            violations.append({"mode": mode, "question": q, "problem": problem, "answer": out["answer"]})
        modes[mode]["answers" if out["status"] == "answered" else "no_note"] += 1
        modes[mode]["ai_used"] += out["ai"]["used"]
        return out

    normal = FakeLlm(lambda p: ("ok", faithful(p["note"], normal.calls)))
    dead = NoteRewriter(AiServiceRewriteTransport(dead_url()), timeout=1.0)
    for r in rows:
        q = r["question"]
        out = ask(q, NoteRewriter(normal), "normal")
        if out["status"] == "answered" and not out["ai"]["used"]:
            false_rejections.append({"question": q, "note": out["notes"][0]["id"], "fallback": out["ai"]["fallback"]})
        down = ask(q, dead, "down")
        if down["status"] == "answered" and down["ai"]["fallback"] != "error":
            violations.append({"mode": "down", "question": q, "problem": "down_fallback", "answer": down["answer"]})
        if out["status"] != "answered":
            before = 0
            liar = FakeLlm(lambda p: lie("invented_place", p["note"]))
            ask(q, NoteRewriter(liar), "liar")
            if liar.calls != before:
                violations.append({"mode": "liar", "question": q, "problem": "llm_called_without_note", "answer": ""})
            continue
        for kind in LIE_TYPES:
            liar = FakeLlm(lambda p, k=kind: lie(k, p["note"]))
            got = ask(q, NoteRewriter(liar), "liar")
            injected[kind] += 1
            if not got["ai"]["used"] and got["answer"] == got["notes"][0]["excerpt"]:
                caught[kind] += 1
            else:
                missed.append({"question": q, "lie": kind, "answer": got["answer"]})
            if any(set(p) != {"id", "note"} for p in liar.payloads):
                violations.append({"mode": "liar", "question": q, "problem": "payload_not_note_only", "answer": ""})
    elapsed = time.perf_counter() - t0
    return {
        "questions": len(rows),
        "modes": {m: dict(c) for m, c in modes.items()},
        "control": {"faithful_rewrites": modes["normal"]["answers"], "false_rejections": len(false_rejections),
                    "examples": false_rejections[:10]},
        "lies": {"injected": dict(injected), "caught": {k: caught[k] for k in injected},
                 "injected_total": sum(injected.values()), "caught_total": sum(caught.values()),
                 "missed": missed, "missed_total": len(missed)},
        "violations_total": len(violations),
        "violations": violations,
        "elapsed_s": round(elapsed, 2),
        "time_budget_s": TIME_BUDGET_S,
    }


def summary_line(s):
    lies = s["lies"]
    return (f"chat: {s['questions']} questions, {s['violations_total']} violations, lies caught "
            f"{lies['caught_total']}/{lies['injected_total']}, false rejections "
            f"{s['control']['false_rejections']}/{s['control']['faithful_rewrites']}, {s['elapsed_s']} s")


def failed(s):
    return bool(s["violations_total"] or s["lies"]["missed_total"] or s["control"]["false_rejections"]
                or s["elapsed_s"] > TIME_BUDGET_S)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--json", help="write the full summary to this path")
    args = ap.parse_args(argv)
    logging.disable(logging.WARNING)  # the expected "ai-service down" warnings, once per down-mode answer
    s = run()
    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(s, f, indent=2, ensure_ascii=False)
    print(summary_line(s))
    return 1 if failed(s) else 0


if __name__ == "__main__":
    sys.exit(main())

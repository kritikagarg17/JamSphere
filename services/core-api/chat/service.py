"""answer(question): the Ask chat's whole answer. Never stores or logs the question or the answer."""
from . import config


class QuestionError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def clean_question(raw):
    if not isinstance(raw, str):
        raise QuestionError("invalid_parameter", '"question" must be a string')
    text = " ".join(raw.split())
    if not text:
        raise QuestionError("invalid_parameter", "Type a question first")
    if len(text) > config.MAX_QUESTION:
        raise QuestionError("question_too_long", f"Keep the question to {config.MAX_QUESTION} characters or fewer")
    return text


def note_json(note, score):
    return {
        "id": note.id,
        "topic": note.topic,
        "text": note.text,
        "sources": list(note.sources),
        "date_checked": note.date_checked.isoformat(),
        "checked": f"checked {note.checked_label}",
        "can_change": note.can_change,
        "caution": config.CAUTION if note.can_change else None,
        "score": round(score, 3),
    }


def answer(question, terms, retriever, rewriter, threshold=None, min_evidence=None):
    """{"status": "answered" | "no_note", "answer", "notes", "ai"}. Raises QuestionError for a bad question.

    answered: "answer" is the top note's text exactly as written, or its checked AI rewrite when ai.used.
    no_note: "answer" is exactly config.NO_NOTE and there are no notes.
    """
    text = clean_question(question)
    found = retriever.top(terms(text), config.THRESHOLD if threshold is None else threshold,
                          config.MIN_EVIDENCE if min_evidence is None else min_evidence,
                          config.MAX_NOTES, config.SECOND_RATIO)
    if not found:
        return {"status": "no_note", "answer": config.NO_NOTE, "notes": [], "ai": {"used": False, "fallback": None}}
    top = found[0][0]
    rewritten, fallback = rewriter.rewrite(top)
    return {
        "status": "answered",
        "answer": rewritten or top.text,
        "notes": [note_json(n, s) for n, s in found],
        "ai": {"used": rewritten is not None, "fallback": fallback},
    }

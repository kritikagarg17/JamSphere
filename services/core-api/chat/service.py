"""answer(question): the Ask chat's whole answer. Never stores or logs the question or the answer."""
from . import config
from .excerpt import pick, source_links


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


def note_json(note, score, excerpt):
    links = source_links(note.sources)
    return {
        "id": note.id,
        "topic": note.topic,
        "text": note.text,
        "excerpt": excerpt,
        "sources": [link["url"] for link in links],
        "source_links": links,
        "date_checked": note.date_checked.isoformat(),
        "checked": f"checked {note.checked_label}",
        "can_change": note.can_change,
        "caution": config.CAUTION if note.can_change else None,
        "score": round(score, 3),
    }


def answer(question, terms, retriever, rewriter, rule=None):
    """{"status": "answered" | "no_note", "answer", "notes", "ai"}. Raises QuestionError for a bad question.

    answered: "answer" is the top note's excerpt (its 1 or 2 best-matching sentences, verbatim; chat.excerpt), or
    the checked AI rewrite of that excerpt when ai.used. Each note also carries its full text.
    no_note: "answer" is exactly config.NO_NOTE and there are no notes.
    """
    text = clean_question(question)
    concepts = terms(text)
    found = retriever.top(concepts, rule or config.Rule())
    if not found:
        return {"status": "no_note", "answer": config.NO_NOTE, "notes": [], "ai": {"used": False, "fallback": None}}
    excerpts = [pick(n.text, concepts, retriever.idf) for n, _ in found]
    rewritten, fallback = rewriter.rewrite(found[0][0], excerpts[0])
    return {
        "status": "answered",
        "answer": rewritten or excerpts[0],
        "notes": [note_json(n, s, e) for (n, s), e in zip(found, excerpts)],
        "ai": {"used": rewritten is not None, "fallback": fallback},
    }

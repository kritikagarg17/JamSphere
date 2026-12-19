"""answer(question): the Ask chat's whole answer. Never stores or logs the question or the answer."""
from . import config
from .excerpt import around, pick, source_links
from .retrieve import focus_words, lacks_focus, question_block
from .semantic import decide, near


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


def _no_note(near_notes=(), labels=None, concepts=(), retriever=None, retrieval=None):
    return {
        "status": "no_note", "answer": config.NO_NOTE, "notes": [], "ai": {"used": False, "fallback": None},
        "near": [{**note_json(n, 0.0, pick(n.text, concepts, retriever.idf)), "label": (labels or {}).get(n.id, n.topic)}
                 for n in near_notes],
        "retrieval": retrieval,
    }


def _retrieval(mode, fallback):
    return {"mode": mode, "fallback": fallback}


def answer(question, terms, retriever, rewriter, rule=None, semantic=None, labels=None):
    """{"status": "answered" | "no_note", "answer", "notes", "ai", "near", "retrieval"}. Raises QuestionError.

    Word matching (Retriever.top) answers first. Only when it finds nothing, and no strict intent blocks the
    question, hybrid retrieval (chat.semantic, when given and on) gets one try; on any failure the word-matching
    result stands. retrieval: {"mode": "words" | "hybrid", "fallback": None | one of config.SEMANTIC_FALLBACKS}.

    answered: "answer" is the top note's excerpt (its best-matching sentences, verbatim; chat.excerpt), or the
    checked AI rewrite of that excerpt when ai.used. Each note also carries its full text.
    Two safety rules come first: arithmetic and "who is the current X" questions get no note (retrieve.question_block),
    and for a permission or activity question ("Can I swim...", "Is photography allowed...", "Is parking free...")
    a note answers only if its own text mentions that activity (retrieve.focus_words).

    no_note: "answer" is exactly config.NO_NOTE and there are no notes. "near" lists up to config.NEAR_MAX notes
    that came close ("Closest topics we have notes on"), each with its label and its own verbatim short answer:
    it is not an answer to the question. Empty when a strict intent (hotel, taxi, live weather...) applies.
    A browsing or listing question ("places in Bistupur", "things to do") gets config.NO_NOTE_BROWSE instead and
    "links": the Discover and Plan my day pages (config.BROWSE_LINKS). Only this reply has "links".
    """
    rule = rule or config.Rule()
    text = clean_question(question)
    concepts = terms(text)
    block = question_block(text) or retriever.intent_block(concepts)
    if block == "browse":  # a fixed reply with two fixed links; nothing here goes through the rewriter
        return {**_no_note(retrieval=_retrieval("words", "not_needed")), "answer": config.NO_NOTE_BROWSE,
                "links": [dict(link) for link in config.BROWSE_LINKS]}
    if block:
        return _no_note(retrieval=_retrieval("words", "not_needed"))
    focus = focus_words(text)  # "Can I swim...?": the note must mention swimming itself
    found = [(n, s) for n, s in retriever.top(concepts, rule) if not lacks_focus(n, focus)]
    mode, fallback = "words", "not_needed"
    if found:
        excerpts = [pick(n.text, concepts, retriever.idf) for n, _ in found]
    else:
        ranked, fallback = semantic.ranked(text, retriever, concepts) if semantic else (None, "disabled")
        if ranked is None:
            close = retriever.near(concepts, config.NEAR_LEX)[:config.NEAR_MAX]
            return _no_note(close, labels, concepts, retriever, _retrieval("words", fallback))
        mode = "hybrid"
        chosen = [x for x in decide(ranked, retriever, concepts, rule) if not lacks_focus(x.note, focus)]
        if not chosen:
            return _no_note(near(ranked, retriever, concepts, rule), labels, concepts, retriever,
                            _retrieval(mode, None))
        found = [(s.note, s.score) for s in chosen]
        excerpts = [around(s.note.text, s.sentence) if s.sentence is not None
                    else pick(s.note.text, concepts, retriever.idf) for s in chosen]
        fallback = None
    rewritten, ai_fallback = rewriter.rewrite(found[0][0], excerpts[0])
    return {
        "status": "answered",
        "answer": rewritten or excerpts[0],
        "notes": [note_json(n, s, e) for (n, s), e in zip(found, excerpts)],
        "ai": {"used": rewritten is not None, "fallback": ai_fallback},
        "near": [],
        "retrieval": _retrieval(mode, fallback),
    }

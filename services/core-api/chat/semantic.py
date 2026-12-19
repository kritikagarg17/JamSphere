"""Hybrid retrieval for Ask: the question's embedding against every note sentence, blended with word coverage.

Used only when word matching (Retriever.top) finds no answer, so a question the words already answer costs no
embedding call. One call per question, with a hard total timeout and the shared daily cap (embed.embed_calls).
On anything unexpected (off, no vectors, cap, timeout, HTTP error, bad shape) it returns a fallback code and Ask
keeps its word-matching result. The question is sent to the embedder and to nothing else; it is never logged.
"""
import logging
from collections import namedtuple
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

from . import config
from .embed import EmbedError, embed_calls

log = logging.getLogger(__name__)
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="chat-embed")

# note, hybrid score, cosine of its best unit, word coverage, index of its best sentence (or None)
Scored = namedtuple("Scored", "note score cosine coverage sentence")


class SemanticSearch:
    def __init__(self, vectors, embedder, cap=None, timeout=None):
        self.vectors, self.embedder = vectors, embedder
        self.cap = embed_calls if cap is None else cap
        self.timeout = config.EMBED_TIMEOUT_S if timeout is None else timeout

    def ranked(self, question, retriever, concepts):
        """([Scored] best first, None) or (None, fallback code)."""
        if self.embedder is None:
            return None, "disabled"
        if self.vectors is None:
            return None, "no_vectors"
        if not self.cap.try_consume():
            return None, "cap"
        future = _pool.submit(self.embedder.embed, [question], self.timeout)
        try:
            qvec = future.result(timeout=self.timeout)[0]
            sims = self.vectors.similarities(qvec)
        except FutureTimeout:
            future.cancel()
            return None, "timeout"
        except EmbedError as e:
            log.info("Ask embeddings fallback (%s)", e.code)
            return None, "timeout" if e.code == "timeout" else "error"
        except Exception as e:  # noqa: BLE001 - any failure means word matching is used
            log.warning("Ask embeddings fallback (%s)", type(e).__name__)
            return None, "error"
        coverage = {m.note.id: m.coverage for m in retriever.scores(concepts)}
        w = config.SEM_WEIGHT
        out = []
        for note in retriever.notes:
            cos, sent = sims.get(note.id, (0.0, None))
            cov = coverage.get(note.id, 0.0)
            out.append(Scored(note, w * cos + (1 - w) * cov, cos, cov, sent))
        return sorted(out, key=lambda s: -s.score), None


def decide(ranked, retriever, concepts, rule):
    """[Scored] that answer (at most rule.max_notes), or [] for "I don't have a note on that.".

    The best note answers when its hybrid score reaches rule.sem_threshold and no strict intent blocks it. When
    the question has a word no note has and the note matches only its place names ("Can I swim in Dimna Lake?"),
    it must reach rule.sem_threshold + rule.sem_strict instead. A second note is shown when it also passes and is
    within rule.sem_second_gap of the best.
    """
    if not ranked:
        return []
    best = ranked[0]
    if retriever.blocked(concepts, best.note):
        return []
    need = rule.sem_threshold
    if retriever.only_names_for_an_unknown_ask(concepts, best.note):
        need += rule.sem_strict
    if best.score < need:
        return []
    out = [best]
    for s in ranked[1:rule.max_notes]:
        if (s.score >= rule.sem_threshold and best.score - s.score <= rule.sem_second_gap
                and not retriever.blocked(concepts, s.note)):
            out.append(s)
    return out


def near(ranked, retriever, concepts, rule):
    """Up to config.NEAR_MAX notes that came close: hybrid score at least rule.sem_threshold - rule.near_gap."""
    floor = rule.sem_threshold - rule.near_gap
    return [s.note for s in ranked if s.score >= floor and not retriever.blocked(concepts, s.note)][:config.NEAR_MAX]

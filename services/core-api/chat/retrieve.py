"""TF-IDF retrieval over the notes, in plain Python (no new dependency).

Notes are weighted like the ai-service recommender's scikit-learn TfidfVectorizer (smooth idf, sublinear tf,
l2 norm); each note is indexed with its topic's words and its own text.

A question is a list of concepts (one per word or phrase, each with its English alternatives, see terms.py).
A note's score is its coverage: the idf-weighted share of the question's concepts it contains. A concept no
note has keeps the highest idf, so "hotel price" covers little of any note, while "zoo entry" covers all of
the zoo note. Ties are broken by the TF-IDF cosine. A note answers only if its coverage reaches the
threshold and the idf it covers reaches MIN_EVIDENCE, so one common word ("time") is never enough.
"""
import math
from collections import Counter

from .terms import english_tokens

# Words for each topic, added to its notes' text so a question about the topic can find them. Vocabulary only.
TOPIC_WORDS = {
    "getting_there": "getting there reach travel transport",
    "when_to_visit": "best time visit season month",
    "events": "event festival celebration",
    "main_sites": "sight attraction",
    "temples": "temple",
    "nearby": "nearby trip outing",
    "safety": "safety help emergency",
    "about_the_city": "history about city",
}
# Indexed words that carry no meaning in a note; never part of a match.
DOC_STOP = frozenset("a an the and or of to in on at by for from with is are was were it its as be has have "
                     "this that these those so such about than but if not no do does".split())


def _unit(vec):
    norm = math.sqrt(sum(v * v for v in vec.values()))
    return {t: v / norm for t, v in vec.items()} if norm else {}


class Retriever:
    def __init__(self, notes):
        self.notes = list(notes)
        docs = [self._doc(n) for n in self.notes]
        n = len(docs)
        df = Counter(t for d in docs for t in set(d))
        self.idf = {t: math.log((1 + n) / (1 + c)) + 1.0 for t, c in df.items()}
        self.unknown_idf = math.log(1 + n) + 1.0
        self.vectors = [_unit({t: (1.0 + math.log(c)) * self.idf[t] for t, c in Counter(d).items()}) for d in docs]

    @staticmethod
    def _doc(note):
        words = TOPIC_WORDS.get(note.topic, note.topic.replace("_", " ")) + " " + note.text
        return [t for t in english_tokens(words) if t not in DOC_STOP]

    def _weight(self, concept):
        return max(self.idf.get(t, self.unknown_idf) for t in concept)

    def scores(self, concepts):
        """[(note, coverage, evidence, cosine)] for every note, best first, ties in file order."""
        concepts = [c for c in (tuple(t for t in c if t not in DOC_STOP) for c in concepts) if c]
        if not concepts:
            return [(note, 0.0, 0.0, 0.0) for note in self.notes]
        total = sum(self._weight(c) for c in concepts)
        q = _unit({t: self.idf.get(t, self.unknown_idf) for c in concepts for t in c})
        out = []
        for note, vec in zip(self.notes, self.vectors):
            evidence = sum(self._weight(c) for c in concepts if any(t in vec for t in c))
            cosine = sum(w * vec.get(t, 0.0) for t, w in q.items())
            out.append((note, evidence / total, evidence, cosine))
        return sorted(out, key=lambda r: (-r[1], -r[3]))

    def top(self, concepts, threshold, min_evidence, max_notes, second_ratio):
        """[(note, coverage)] that answer, best first: the best note if it clears threshold and min_evidence,
        then up to max_notes - 1 more with the same coverage and at least second_ratio of its cosine."""
        ranked = self.scores(concepts)
        if not ranked:
            return []
        note, cov, ev, cos = ranked[0]
        if cov < threshold or ev < min_evidence:
            return []
        out = [(note, cov)]
        for n2, cov2, _ev2, cos2 in ranked[1:max_notes]:
            if cov2 >= cov and cos2 >= cos * second_ratio:
                out.append((n2, cov2))
        return out

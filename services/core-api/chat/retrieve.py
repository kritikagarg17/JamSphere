"""TF-IDF retrieval over the notes, in plain Python (no new dependency).

Notes are weighted like the ai-service recommender's scikit-learn TfidfVectorizer (smooth idf, sublinear tf,
l2 norm); each note is indexed with its topic's words and its own text.

A question is a list of concepts (one per word or phrase, each with its English alternatives, see terms.py).
A note's score is its coverage: the idf-weighted share of the question's concepts it contains. A concept no
note has keeps the highest idf, so "hotel price" covers little of any note, while "zoo entry" covers all of
the zoo note. Ties are broken by the TF-IDF cosine. Retriever.top has the full "no note" rule.
"""
import math
import re
from collections import Counter, namedtuple

from .terms import english_tokens, norm_word

Match = namedtuple("Match", "note coverage evidence cosine matched")


def _stems(words):
    return frozenset(norm_word(w) for w in words.split())


# Strict intents. The notes have no hotels, taxis, bookings, live weather, metro, restaurant tips ("where can I get
# good X"), depths, counts ("how many") or facts about the city as a whole (population, literacy, mayor, crime, altitude, size),
# so a question about them never gets a note, however
# well its other words match ("population" is in the Dalma note, but about elephants). "clocktime" is the live clock
# ("what time is it"). A price, fare or
# "free" question gets a note only if that note itself has a fee word. Question words map to these English words
# in data/chat_terms.csv.
# "browse": browsing and listing questions (places to visit, things to do, tourist spots, places in an area). The
# notes hold no list of places; only phrases map to it in data/chat_terms.csv, never "visit" or "place" alone.
_BROWSE = _stems("browse")
_ALWAYS_BLOCK = _stems("weather hotel taxi book clocktime howmany cityfact metro restaurant depth")
_TODAY = _stems("today")
_SEASON = _stems("monsoon hot winter degree season")
_PRICE = _stems("price fare free")
_PRICE_EVIDENCE = _stems("rs fee fees price free cost ticketed")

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
DOC_STOP = frozenset()  # stop words are dropped by english_tokens, before stemming

# Question-level blocks, read from the question text itself: arithmetic ("2+2", "5 times 3") and "who is the
# current X" (office holders change; the notes name none). Such a question never gets a note or near topics.
_ARITHMETIC = re.compile(r"\d\s*[+*/×÷=^]\s*\d|\d+\s+(?:plus|minus|times|multiplied by|divided by)\s+\d+", re.I)
_WHO = re.compile(r"\b(?:who|kaun)\b|कौन", re.I)
_CURRENT = re.compile(r"\b(?:current|currently|present|abhi|now)\b|वर्तमान|मौजूदा|अभी", re.I)
_OFFICE = re.compile(r"\b(?:current|present)\s+(?:chairman|chairperson|ceo|md|president|mayor|mla|mp|minister|"
                     r"dc|collector|head|director|owner|chief|governor|commissioner)\b", re.I)

# Yes/no permission questions about an activity ("Can I swim...", "Is photography allowed...", "Is parking
# free..."): the answering note must itself mention the activity, read in its own text (not stemmed, so parking
# is never the "Park" of Jubilee Park). Question words -> words the note must contain one of.
_ACTIVITIES = [
    (re.compile(r"\bswim|\btair(?:na|ne)?\b|\bnahan[ae]\b|तैर|नहान|नहाना", re.I), ("swim",)),
    (re.compile(r"\bphoto|\bcamera|फोटो|कैमरा", re.I), ("camera", "photo")),
    (re.compile(r"\bparking\b|पार्किंग", re.I), ("parking",)),
    (re.compile(r"\bdrones?\b|ड्रोन", re.I), ("drone",)),
    (re.compile(r"\bcamp(?:ing)?\b", re.I), ("camp",)),
    (re.compile(r"\bfishing\b", re.I), ("fishing",)),
    (re.compile(r"\bsmok(?:e|ing)\b|\balcohol\b|\bliquor\b|\bsharab\b|\bdaru\b", re.I),
     ("smok", "alcohol", "liquor")),
    (re.compile(r"\b(?:pets?|dogs?)\b", re.I), ("pet", "dog")),
]


def question_block(text):
    """"arithmetic" or "current_office" when the question itself is one the notes never answer, else None."""
    if _ARITHMETIC.search(text):
        return "arithmetic"
    if _OFFICE.search(text) or (_WHO.search(text) and _CURRENT.search(text)):
        return "current_office"
    return None


def focus_words(text):
    """For a permission or activity question, the word groups the answering note must contain (one of each)."""
    return [need for pattern, need in _ACTIVITIES if pattern.search(text)]


def lacks_focus(note, focus):
    low = note.text.lower()
    return any(not any(w in low for w in need) for need in focus)


def _number_only(concept):
    """A bare number ("2", "112"): never a match on its own."""
    return all(t.isdigit() for t in concept)


_SENTENCE = re.compile(r"(?<=[.!?])\s+")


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
        # Per note: the words of each sentence, plus the topic words, which belong to every sentence.
        self.sentences = [[set(english_tokens(sent)) | set(english_tokens(TOPIC_WORDS.get(nt.topic, "")))
                           for sent in _SENTENCE.split(nt.text)] for nt in self.notes]
        # Words the notes write as names (capitalised inside a sentence: Dimna, Lake, Jubilee, Park...).
        self.names = {t for nt in self.notes for w in re.findall(r"(?<=[a-z,] )[A-Z][a-z]+", nt.text)
                      for t in english_tokens(w)}
        self.vectors = [_unit({t: (1.0 + math.log(c)) * self.idf[t] for t, c in Counter(d).items()}) for d in docs]

    @staticmethod
    def _doc(note):
        words = TOPIC_WORDS.get(note.topic, note.topic.replace("_", " ")) + " " + note.text
        return [t for t in english_tokens(words) if t not in DOC_STOP]

    def _weight(self, concept):
        return max(self.idf.get(t, self.unknown_idf) for t in concept)

    def scores(self, concepts):
        """[Match] for every note, best first (coverage, then cosine), ties in file order."""
        concepts = [c for c in concepts if c]
        if not concepts:
            return [Match(note, 0.0, 0.0, 0.0, 0) for note in self.notes]
        total = sum(self._weight(c) for c in concepts)
        q = _unit({t: self.idf.get(t, self.unknown_idf) for c in concepts for t in c})
        out = []
        for note, vec in zip(self.notes, self.vectors):
            # A matched concept counts with the idf of the word the note actually has, so a broad alias
            # ("what time" -> time, timing, open) cannot borrow a rare word's weight through a common one.
            hits = [c for c in concepts if any(t in vec for t in c)]
            if all(_number_only(c) for c in hits):
                hits = []  # bare numbers alone never make a match ("What is 2+2?" and "2 to 3 hours")
            evidence = sum(max(self.idf[t] for t in c if t in vec) for c in hits)
            cosine = sum(w * vec.get(t, 0.0) for t, w in q.items())
            out.append(Match(note, evidence / total, evidence, cosine, len(hits)))
        return sorted(out, key=lambda m: (-m.coverage, -m.cosine))

    def near(self, concepts, floor):
        """Notes the question's words come close to (coverage at least floor), best first, unblocked."""
        return [m.note for m in self.scores(concepts)
                if m.matched and m.coverage >= floor and not self.blocked(concepts, m.note)]

    def same_sentence(self, concepts, note):
        """How many of the question's concepts the note's best single sentence has."""
        i = self.notes.index(note)
        return max((sum(1 for c in concepts if any(t in sent for t in c)) for sent in self.sentences[i]), default=0)

    def only_names_for_an_unknown_ask(self, concepts, note):
        """True when the question has a word no note has ("swim") and the note matches only its place names: the
        note is about the place but not about what was asked."""
        vec = self.vectors[self.notes.index(note)]
        unknown = [c for c in concepts if c and not any(t in self.idf for t in c)]
        matched = [c for c in concepts if c and any(t in vec for t in c)]
        return bool(unknown) and all(any(t in self.names for t in c) for c in matched)

    @staticmethod
    def intent_block(concepts):
        """The strict intent that stops every note from answering (hotel, taxi, live weather...), or None."""
        words = {t for c in concepts for t in c}
        if words & _BROWSE:
            return "browse"
        if words & _ALWAYS_BLOCK:
            return "no_note_topic"
        if words & _TODAY and words & _SEASON:
            return "live_weather"
        return None

    def blocked(self, concepts, note):
        """The strict intent that stops this note from answering, or None (see STRICT)."""
        if found := self.intent_block(concepts):
            return found
        words = {t for c in concepts for t in c}
        if words & _PRICE and not (_PRICE_EVIDENCE & set(self.vectors[self.notes.index(note)])):
            return "no_price_in_note"
        return None

    def top(self, concepts, rule):
        """[(note, coverage)] that answer, best first, or [] for "I don't have a note on that.".

        The best note answers when no strict intent blocks it and either
          strong:   it covers at least rule.threshold of the question and rule.min_evidence idf, or
          partial:  it covers at least rule.floor, matches at least rule.min_terms of the question's words and at
                    least half of them, has rule.min_terms of them in one sentence, and leads the next note by
                    rule.margin of coverage. A word no note has lowers coverage but never blocks on its own.
        A second note is shown when it covers as much and has at least rule.second_ratio of its cosine.
        """
        ranked = self.scores(concepts)
        if not ranked:
            return []
        # Among notes within rule.margin of the best coverage, the one with the most question words in a single
        # sentence wins: there the words are used together, in the question's sense ("When was Jubilee Park built?"
        # is the park's opening, not the Founder's Day lights at the park).
        close = [m for m in ranked if m.coverage >= ranked[0].coverage - rule.margin]
        best = max(close, key=lambda m: self.same_sentence(concepts, m.note))
        if (best.matched == 0 or self.blocked(concepts, best.note)
                or self.only_names_for_an_unknown_ask(concepts, best.note)):
            return []
        ranked = [best] + [m for m in ranked if m is not best]
        nxt = max(ranked[1:], key=lambda m: m.coverage, default=Match(None, 0.0, 0.0, 0.0, 0))
        lead = best.coverage - nxt.coverage >= rule.margin
        strong = best.coverage >= rule.threshold and best.evidence >= rule.min_evidence
        concepts = [c for c in concepts if c]
        partial = (best.coverage >= rule.floor and best.matched >= rule.min_terms and lead
                   and best.matched * 2 >= len(concepts)                        # at least half the content words
                   and self.same_sentence(concepts, best.note) >= rule.min_terms)  # used together, in one sense
        if not (strong or partial):
            return []
        out = [(best.note, best.coverage)]
        for m in ranked[1:rule.max_notes]:
            if m.coverage >= best.coverage and m.cosine >= best.cosine * rule.second_ratio:
                out.append((m.note, m.coverage))
        return out

"""A visitor's question, in English, Hindi or Hinglish, to the English search terms the notes use.

Text is normalised with the planner's query.normalize. Phrases (up to 4 words, longest first) are looked up in
data/chat_terms.csv first, then in the planner's data/query_synonyms.csv (read only): its filler words are
dropped and its interest words become the interest id (मंदिर -> temple, jheel -> lake). Any other word is kept
as it is, so an unknown word still counts against a weak match instead of vanishing.
"""
import csv
import re

from query import load_lexicon
from query.normalize import norm_tokens

from . import config

COLUMNS = ["word", "language", "maps_to"]
LANGUAGES = {"en", "hi", "hinglish"}
MAX_PHRASE = 4
_TARGET = re.compile(r"^(?:stop|[a-z0-9]+(?: [a-z0-9]+)*)$")
_LATIN = re.compile(r"[a-z0-9]+")


class TermsError(ValueError):
    pass


# Words that carry no meaning in a note or a question once lower-cased; dropped before stemming.
STOP = frozenset("a an the and or of to in on at by for from with is are was were it its as be has have this that "
                 "these those so such about than but if not no do does".split())
_DOUBLE = re.compile(r"([b-df-hj-np-tv-z])\1$")


def norm_word(word):
    """A light stemmer, the same for notes and questions: plurals, -ing, -ed and a final e are dropped, so
    elephants -> elephant, seeing -> see, named and name -> nam, timings and time -> tim, boating -> boat."""
    w = word
    if len(w) <= 3 or not w.isalpha():
        return w
    if w.endswith("ies") and len(w) > 4:
        w = w[:-3] + "y"
    elif w.endswith("sses"):
        w = w[:-2]
    elif w.endswith("s") and not w.endswith(("ss", "us", "is")):
        w = w[:-1]
    if w.endswith("ing") and len(w) > 5:
        w = w[:-3]
        if _DOUBLE.search(w):
            w = w[:-1]
    elif w.endswith("ed") and len(w) > 4:
        w = w[:-2]
        if _DOUBLE.search(w):
            w = w[:-1]
    if w.endswith("e") and len(w) > 3 and not w.endswith("ee"):
        w = w[:-1]
    return w


def english_tokens(text):
    return [norm_word(w) for w in _LATIN.findall((text or "").lower()) if w not in STOP]


def _key(word):
    return tuple(t for kind, t in norm_tokens(word) if kind != "brk")


def load_terms(path=None):
    """{phrase tokens: (english words, ...) or ()} where () means a stop word. Raises TermsError on a bad file."""
    path = path or config.TERMS_PATH
    with open(path, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != COLUMNS:
            raise TermsError(f"chat terms: columns must be {', '.join(COLUMNS)}")
        rows = list(reader)
    out, problems = {}, []
    for n, row in enumerate(rows, start=2):
        word, lang, maps_to = ((row.get(k) or "").strip() for k in COLUMNS)
        key = _key(word)
        where = f"line {n} ({word!r})"
        if lang not in LANGUAGES:
            problems.append(f"{where}: language must be en, hi or hinglish")
        if not _TARGET.match(maps_to):
            problems.append(f"{where}: maps_to must be stop or lower-case English words")
        if not key or len(key) > MAX_PHRASE:
            problems.append(f"{where}: must be 1 to {MAX_PHRASE} words")
            continue
        target = () if maps_to == "stop" else tuple(maps_to.split())
        if key in out and out[key] != target:
            problems.append(f"{where}: {' '.join(key)!r} is already mapped differently")
        out[key] = target
    if problems:
        raise TermsError("; ".join(problems[:10]))
    return out


def planner_terms(lexicon=None):
    """The planner's synonyms as chat terms: filler -> stop, interest:x -> x. Other rows are not used."""
    lexicon = load_lexicon() if lexicon is None else lexicon
    out = {}
    for key, (targets, _lang) in lexicon.items():
        if "filler" in targets:
            out[key] = ()
        else:
            interests = tuple(t.split(":", 1)[1] for t in targets if t.startswith("interest:"))
            if interests:
                out[key] = interests
    return out


class QuestionTerms:
    def __init__(self, chat=None, planner=None):
        self.chat = load_terms() if chat is None else chat
        self.planner = planner_terms() if planner is None else planner

    def __call__(self, question):
        """The question's concepts, in order: one tuple of English alternatives per word or phrase found
        (हवाई अड्डा -> ("airport", "flight")). Stop words are gone; an unknown word stays as its own concept."""
        words = [t for kind, t in norm_tokens(question) if kind != "brk"]
        out, i = [], 0
        while i < len(words):
            for size in range(min(MAX_PHRASE, len(words) - i), 0, -1):
                key = tuple(words[i:i + size])
                target = self.chat.get(key, self.planner.get(key))
                if target is not None:
                    alts = tuple(dict.fromkeys(w for t in target for w in english_tokens(t)))
                    if alts:
                        out.append(alts)
                    i += size
                    break
            else:
                word = words[i]
                alts = tuple(english_tokens(word)) if _LATIN.fullmatch(word) else (word,)
                out.extend((a,) for a in alts)
                i += 1
        return out

"""Text normalisation shared by the synonyms file and the visitor's sentence, so both are compared the same way.

Steps: Unicode NFC, casefold, zero-width characters removed, curly quotes straightened and apostrophes inside
words dropped (don't -> dont), Latin accents removed (café -> cafe), Devanagari nukta removed and chandrabindu
read as anusvara (मुफ़्त -> मुफ्त, पाँच -> पांच), Devanagari digits read as ASCII digits (४ -> 4).
Then the text is split into tokens. Matching is exact on these tokens: there is no fuzzy matching.
"""
import re
import unicodedata

ZERO_WIDTH = dict.fromkeys(map(ord, "\u200b\u200c\u200d\u2060\ufeff\u00ad"), None)
NUKTA, CHANDRABINDU, ANUSVARA = "\u093c", "\u0901", "\u0902"
DEVANAGARI_DIGITS = {ord("०") + i: str(i) for i in range(10)}
QUOTES = {ord(c): "'" for c in "\u2018\u2019\u02bc`\u00b4"}

# One token: a clock time (9:30), a number (2 or 2.5), a word (Latin, digits, Devanagari letters and signs but not
# the danda), a symbol that is a word on its own (₹, &), or a clause break (punctuation, danda).
TOKEN = re.compile(
    r"(?P<clock>\d{1,2}:\d{2})"
    r"|(?P<num>\d+(?:\.\d+)?)"
    r"|(?P<word>[a-z\u0900-\u0963\u0970-\u097f]+)"
    r"|(?P<sym>[₹&])"
    r"|(?P<brk>[,.;!?\u0964\u0965|:()\[\]{}\"\n])"
)
# Digits stuck to letters are split (4hrs -> 4 hrs, 6pm -> 6 pm, ₹100 is split by TOKEN itself).
_GLUE = [
    (re.compile(r"(\d)([a-z\u0900-\u097f])"), r"\1 \2"),
    (re.compile(r"([a-z\u0900-\u097f])(\d)"), r"\1 \2"),
]


def _strip_latin_accents(text):
    out = []
    for ch in unicodedata.normalize("NFD", text):
        # Combining marks only after Latin letters; Devanagari vowel signs are combining marks too and must stay.
        if unicodedata.combining(ch) and out and "a" <= out[-1] <= "z":
            continue
        out.append(ch)
    return unicodedata.normalize("NFC", "".join(out))


def normalize(text):
    text = unicodedata.normalize("NFC", text or "").translate(ZERO_WIDTH).casefold()
    text = _strip_latin_accents(text)
    # NFC splits precomposed nukta letters (U+0958-095F) into letter + nukta, so removing U+093C covers both forms.
    text = text.replace(NUKTA, "").replace(CHANDRABINDU, ANUSVARA)
    text = text.translate(DEVANAGARI_DIGITS).translate(QUOTES)
    text = re.sub(r"(?<=[a-z])'(?=[a-z])", "", text).replace("'", " ")
    text = text.replace("-", " ").replace("_", " ")
    for pattern, repl in _GLUE:
        text = pattern.sub(repl, text)
    return text


def tokenize(text):
    """[(kind, text)] for already normalised text; kind is clock, num, word or brk (sym counts as word)."""
    out = []
    for m in TOKEN.finditer(text):
        kind = m.lastgroup
        out.append(("word" if kind == "sym" else kind, m.group()))
    return out


def norm_tokens(text):
    return tokenize(normalize(text))

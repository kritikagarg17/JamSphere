"""Checks an AI rewrite against the stop's own data before it is shown. Any doubt: reject.

Rejected when it is empty or too long, carries markup or a link, names a place outside the plan, has a
time, date or number that is not in the template reason for that stop, or changes the verification claim.
A name the data does not know at all is caught by its capitals: every run of capitalised words must come
from this stop's template, the plan's stop names, zones and start point, or a short list of safe words.
"""
import re

from ranking import GROUPS, INTERESTS

from . import config

_WEEKDAYS = "Monday Tuesday Wednesday Thursday Friday Saturday Sunday Mon Tue Wed Thu Fri Sat Sun"
_MONTHS = ("January February March April May June July August September October November December "
           "Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec")
_UNITS = "Min Mins Minute Minutes Hr Hrs Hour Hours Km AM PM"
_TRANSPORT = "Cab Cabs Auto Autos Shared Reserved Taxi"
# Capitalised words a faithful rewrite may use anywhere. Compared lower-case.
SAFE_WORDS = frozenset(w.lower() for w in " ".join((_WEEKDAYS, _MONTHS, _UNITS, _TRANSPORT, "Jamshedpur I")).split()) \
    | {w.lower() for pair in INTERESTS for w in pair} | {g.lower() for g in GROUPS}
_CAP_RUN = re.compile(r"(?<![\w'’-])[A-Z][\w'’-]*(?:[ \t]+[A-Z][\w'’-]*)*")
_SENTENCE_END = re.compile(r"(?:^|[.!?:][\"'’”)]*)\s*$")

_DATE = re.compile(r"\b\d{4}-\d{1,2}-\d{1,2}\b")
_TIME = re.compile(r"\b(\d{1,2})[:.](\d{2})\b")
_NUMBER = re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?")
# An unchecked stop's rewrite must keep a caution: "confirm", "unverified" or "not verified".
_UNVERIFIED = re.compile(r"\bconfirm|\bunverified\b|\bnot (?:yet )?(?:been )?(?:verified|checked)\b", re.I)
_VISITED = re.compile(r"\bvisited by us\b|\bwe visited\b", re.I)
_SPOT = re.compile(r"\bspot[- ]checked\b", re.I)


def _norm_name(name):
    return re.sub(r"\s+", " ", name.strip().lower())


def name_variants(name):
    """The name, and the part before a bracket: "Jubilee Park (Sakchi)" also matches "Jubilee Park"."""
    full = _norm_name(name or "")
    short = _norm_name(full.split("(")[0])
    return {v for v in (full, short) if len(v) >= 4}


def _facts(text):
    dates = set(_DATE.findall(text))
    rest = _DATE.sub(" ", text)
    times = {(int(h), int(m)) for h, m in _TIME.findall(rest)}
    rest = _TIME.sub(" ", rest)
    numbers = {float(n.replace(",", "")) for n in _NUMBER.findall(rest)}
    return dates, times, numbers


def _known_run(words, allowed_low):
    phrase = " ".join(words).lower()
    if re.search(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", allowed_low):
        return True
    return all(w.lower().strip("'’-") in SAFE_WORDS for w in words)


def unknown_capitalised(text, allowed_text):
    """The first run of capitalised words that nothing allows, or None. A single capitalised word that starts
    a sentence is ordinary English; a run of two or more is checked even there ("Sunset View Cafe is near"),
    and passes if the whole run, or the run after its first word ("Then Jubilee Park"), is allowed."""
    allowed_low = re.sub(r"\s+", " ", allowed_text.lower())
    for m in _CAP_RUN.finditer(text):
        words = m.group(0).split()
        starts_sentence = _SENTENCE_END.search(text[:m.start()]) is not None
        if starts_sentence and len(words) == 1:
            continue
        if _known_run(words, allowed_low) or (starts_sentence and _known_run(words[1:], allowed_low)):
            continue
        return m.group(0)
    return None


def check(rewrite, template, stop, plan_names, all_names):
    """None if the rewrite may be shown, else a short reason (for tests and logs, never the response)."""
    if not isinstance(rewrite, str) or not rewrite.strip():
        return "empty"
    text = rewrite.strip()
    if len(text) > config.MAX_CHARS:
        return "too_long"
    if re.search(r"[<>]|https?:|www\.", text, re.I):
        return "markup"
    allowed_text = template + " " + " ".join(plan_names)
    d, t, n = _facts(text)
    ad, at, an = _facts(allowed_text)
    if not d <= ad:
        return "date"
    if not t <= at:
        return "time"
    if not n <= an:
        return "number"
    low = text.lower()
    allowed_names = " | ".join(_norm_name(x) for x in [template, *plan_names])
    for name in all_names:
        for v in name_variants(name):
            if re.search(r"(?<!\w)" + re.escape(v) + r"(?!\w)", low) and v not in allowed_names:
                return "unknown_place"
    if unknown_capitalised(text, allowed_text):
        return "unknown_name"
    level = stop.get("verification") or "unverified"
    if re.search(r"\bconfirm", template, re.I) and not _UNVERIFIED.search(text):
        return "verification"
    if level != "visited" and _VISITED.search(text):
        return "verification"
    if level == "unverified" and _SPOT.search(text):
        return "verification"
    if "open for your visit" not in template and re.search(r"\bopen\b", low):
        return "open_claim"  # only a checked place with recorded hours may be called open
    return None


# Words that state a fact on their own: a rewrite of a note may use one only if the note does.
_NUMBER_WORDS = re.compile(
    r"\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|"
    r"sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|"
    r"thousand|lakh|crore|dozen|half|quarter|noon|midnight|once|twice|daily|weekly)\b", re.I)
_CLAIM_WORDS = re.compile(
    r"\b(?:free|paid|cheap|expensive|costly|open|opens|closed|closes|shut|safe|unsafe|crowded|always|never|"
    r"rs|inr|rupees?|fees?|tickets?|fares?|price[sd]?|cost[s]?|km|kms|miles?|metres?|meters?|ft|feet|"
    r"hours?|hrs?|minutes?|mins?|am|pm)\b|₹", re.I)


def _words(pattern, text):
    return {w.lower() for w in pattern.findall(text)}


def check_rewrite(rewrite, source, max_chars):
    """None if a rewrite of one source text adds nothing to it, else a short reason. Used by the Ask chat.

    The source is the whole allowed text: every date, time, number, capitalised name, number word and fact
    word (fee, hours, distance, open, free...) in the rewrite must already be in it. No markup or links.
    """
    if not isinstance(rewrite, str) or not rewrite.strip():
        return "empty"
    text = rewrite.strip()
    if len(text) > max_chars:
        return "too_long"
    if re.search(r"[<>\[\]]|https?:|www\.|\w\.(?:com|in|org|net|gov)\b", text, re.I):
        return "markup"
    d, t, n = _facts(text)
    ad, at, an = _facts(source)
    if not d <= ad:
        return "date"
    if not t <= at:
        return "time"
    if not n <= an:
        return "number"
    if not _words(_NUMBER_WORDS, text) <= _words(_NUMBER_WORDS, source):
        return "number_word"
    if not _words(_CLAIM_WORDS, text) <= _words(_CLAIM_WORDS, source):
        return "claim"
    if unknown_name_strict(text, source):
        return "unknown_name"
    return None


# Sentence openers that may sit in front of a known name ("Then Jubilee Park ..."). Compared lower-case.
_OPENERS = frozenset("then also and but so at in on from near by for after before during visit try see the its "
                     "it this there you your a an".split())


def unknown_name_strict(text, source):
    """Like unknown_capitalised, for a text with no list of place names to fall back on: a run of capitalised
    words passes only if the whole run is in the source, or it is all safe words, or it starts a sentence with
    one opener word ("Then") before a run that is in the source. "Jubilee Park is close by" against a note
    that never names it is caught, though "Park" alone is a safe word."""
    source_low = re.sub(r"\s+", " ", source.lower())

    def in_source(words):
        phrase = " ".join(words).lower()
        return bool(re.search(r"(?<!\w)" + re.escape(phrase) + r"(?!\w)", source_low))

    for m in _CAP_RUN.finditer(text):
        words = m.group(0).split()
        starts_sentence = _SENTENCE_END.search(text[:m.start()]) is not None
        if starts_sentence and len(words) == 1:
            continue
        if in_source(words) or all(w.lower().strip("'’-") in SAFE_WORDS for w in words):
            continue
        if starts_sentence and words[0].lower() in _OPENERS and in_source(words[1:]):
            continue
        return m.group(0)
    return None

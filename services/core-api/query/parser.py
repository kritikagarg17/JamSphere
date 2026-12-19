"""Rule-based parser: a visitor's sentence -> the planner's form fields, with what it did not understand.

Deterministic, no LLM. Only phrases in data/query_synonyms.csv (status=active) are understood, matched exactly
after normalisation, longest phrase first. Everything else is reported back as ignored, never guessed.

Rules (docs/query-parser.md has the visitor-facing version):
- A number counts only right next to a unit (hours, घंटे, din, baje, बजे, am, pm, rupees) or a time of day
  (shaam 6). Standing alone it is ignored. A clock hour of 1-12 needs am/pm or a time of day in the same clause.
- Negation applies to the keywords right after an English negation word (no temples) or right before a Hindi one
  (मंदिर नहीं), up to two words away; if none is there it looks the other way. It carries across and/or/aur/या/और
  and stops at punctuation and but/lekin/लेकिन/par. A negated keyword is never selected: it is reported as
  declined. Negating a fee word (no entry fee, बिना टिकट, फ़ीस नहीं) means free entry.
- Dates are computed in Asia/Kolkata. A weekday means its next date, today included.
"""
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from ranking import INTERESTS

from .normalize import norm_tokens
from .windows import PM_WINDOWS, TIME_WINDOWS

IST = timezone(timedelta(hours=5, minutes=30))
MAX_CHARS = 300
MAX_GAP = 2  # words allowed between a negation word and the first keyword it negates
HOURS_RANGE = (0.5, 16)
INTEREST_LABELS = dict(INTERESTS)
GROUP_LABELS = {"kids": "With kids", "seniors": "With seniors", "couple": "As a couple",
                "friends": "With friends", "solo": "Solo"}
CATEGORY_LABELS = {"food": "Food", "heritage": "Heritage", "nature": "Nature", "family": "Family",
                   "adventure": "Adventure"}
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
KEYWORD_KINDS = {"interest", "category", "group", "time", "date", "day", "fee", "fee_word"}
QUIET_UNUSED = {"filler", "join", "break", "mark", "unit:am", "unit:days"}
PROMPT = ("I couldn't find a plan in that. Tell me what you'd like to see (lakes, temples, food), "
          "who is with you (kids, friends, solo) or how many hours you have.")


@dataclass
class Item:
    kind: str  # lex, num, clock, unknown, brk
    text: str
    targets: tuple = ()
    lang: str | None = None
    value: float | None = None
    used: bool = False
    negated: bool = False
    clause: int = 0
    extra: dict = field(default_factory=dict)

    def has(self, prefix):
        return any(t == prefix or t.startswith(prefix + ":") for t in self.targets)

    def arg(self, prefix):
        for t in self.targets:
            if t.startswith(prefix + ":"):
                return t.split(":", 1)[1]
        return None

    @property
    def keyword(self):
        return self.kind == "lex" and any(t.split(":")[0] in KEYWORD_KINDS for t in self.targets)


def _lang(text, source_lang=None):
    if any("\u0900" <= c <= "\u097f" for c in text):
        return "hi"
    if source_lang == "hinglish":
        return "hi-Latn"
    if source_lang == "en":
        return "en"
    return None


def _cap(text):
    text = text or ""
    if len(text) <= MAX_CHARS:
        return text, False
    cut = text[:MAX_CHARS]
    space = cut.rfind(" ", MAX_CHARS - 40)
    return (cut[:space] if space > 0 else cut), True


def _items(text, lexicon, max_phrase):
    tokens = norm_tokens(text)
    items, i = [], 0
    while i < len(tokens):
        kind, tok = tokens[i]
        if kind == "brk":
            items.append(Item("brk", tok))
            i += 1
            continue
        match = None
        for n in range(min(max_phrase, len(tokens) - i), 0, -1):
            span = tokens[i:i + n]
            if any(k == "brk" for k, _ in span):
                continue
            key = tuple(t for _, t in span)
            if key in lexicon:
                match = (n, " ".join(key), *lexicon[key])
                break
        if match:
            n, phrase, targets, lang = match
            item = Item("lex", phrase, targets, _lang(phrase, lang))
            num = item.arg("num")
            if num is not None:
                item = Item("num", phrase, targets, item.lang, value=int(num))
            items.append(item)
            i += n
        elif kind == "num":
            items.append(Item("num", tok, value=float(tok)))
            i += 1
        elif kind == "clock":
            items.append(Item("clock", tok))
            i += 1
        else:
            items.append(Item("unknown", tok, lang=_lang(tok)))
            i += 1
    clause = 0
    for it in items:
        if it.kind == "brk" or it.has("break"):
            clause += 1
        it.clause = clause
    return items


def _hhmm(minutes):
    minutes = max(0, min(24 * 60, int(round(minutes))))
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def _minutes(hhmm):
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _resolve_clock(h, m, half):
    """24-hour 'HH:MM', or None when it cannot be told without guessing."""
    if m > 59 or h > 23:
        return None
    if 13 <= h <= 23:
        return f"{h:02d}:{m:02d}"
    if h == 0 or half is None:
        return None
    if half == "am":
        return None if h == 12 else f"{h:02d}:{m:02d}"
    return f"{(h if h == 12 else h + 12):02d}:{m:02d}"


def _window_half(items, i, clause):
    """am/pm from the nearest time-of-day word in the same clause, or None."""
    best = None
    for j, it in enumerate(items):
        if it.clause == clause and it.has("time") and not it.negated:
            w = it.arg("time")
            if w == "full_day":
                continue
            if best is None or abs(j - i) < abs(best[0] - i):
                best = (j, "pm" if w in PM_WINDOWS else "am")
    return best[1] if best else None


def _numbers(items, out):
    """Binds numbers to the unit or time word next to them. Unbound numbers stay unused (reported as ignored)."""
    n = len(items)

    def at(j):
        return items[j] if 0 <= j < n and items[j].kind != "brk" and not items[j].has("break") else None

    for i, it in enumerate(items):
        if it.used or it.kind not in ("num", "clock"):
            continue
        nxt, prev = at(i + 1), at(i - 1)
        if it.kind == "num":
            if nxt and nxt.has("unit:hours"):
                it.used = nxt.used = True
                if HOURS_RANGE[0] <= it.value <= HOURS_RANGE[1]:
                    out["hours"].append((it.value, f"{it.text} {nxt.text}", it.lang or nxt.lang))
                else:
                    it.used = nxt.used = False
                continue
            if nxt and nxt.has("unit:days"):
                it.used = nxt.used = True
                out["days"].append((it.value, f"{it.text} {nxt.text}", it.lang or nxt.lang))
                continue
            if nxt and nxt.has("unit:inr") or prev and prev.has("unit:inr"):
                unit = nxt if nxt and nxt.has("unit:inr") else prev
                it.used = unit.used = True
                src = f"{it.text} {unit.text}" if unit is nxt else f"{unit.text}{it.text}"
                out["fees"].append((int(it.value), src, it.lang or unit.lang))
                continue
        if it.kind == "num" and it.value != int(it.value):
            continue
        h, m = (int(it.value), 0) if it.kind == "num" else map(int, it.text.split(":"))
        parts, half = [it], None
        j = i + 1
        unit = at(j)
        if unit and unit.has("unit:clock"):
            parts.append(unit)
            j += 1
            unit = at(j)
        if unit and (unit.has("unit:am") or unit.has("unit:pm")):
            parts.append(unit)
            half = "am" if unit.has("unit:am") else "pm"
        window_next = (nxt and nxt.has("time")) or (prev and prev.has("time"))
        if it.kind == "num" and len(parts) == 1 and not window_next:
            continue  # a bare number: not a time
        if half is None and h <= 12:
            half = _window_half(items, i, it.clause)
        for p in parts:
            p.used = True
        first, last = i, i + len(parts) - 1
        role, mark = None, None
        before, after = at(first - 1), at(last + 1)
        if before and before.has("mark") and before.lang == "en" and not before.used:
            mark = before
        elif after and after.has("mark") and after.lang in ("hi", "hi-Latn") and not after.used:
            mark = after
        if mark:
            role = mark.arg("mark")
            mark.used = True
        source = " ".join(p.text for p in parts)
        value = _resolve_clock(h, m, half)
        if value is None:
            for p in parts:
                p.used = False
            if mark:
                mark.used = False
            it.extra["unresolved"] = source
            continue
        out["clocks"].append({"value": value, "role": role, "source": source, "lang": it.lang or parts[-1].lang})


def _chain(items, start, step):
    """Keywords negated from position start in direction step (+1 forward, -1 backward)."""
    clause = items[start].clause
    found, gap, joined = [], 0, False
    j = start + step
    while 0 <= j < len(items):
        it = items[j]
        if it.kind == "brk" or it.has("break") or it.clause != clause:
            break
        if it.keyword and not it.negated:
            if found and not joined:
                break
            found.append(it)
            joined = False
        elif it.has("join") and found:
            joined = True
        elif it.has("neg"):
            break
        else:
            gap += 1
            if gap > MAX_GAP:
                break
        j += step
    return found


def _negation(items):
    for i, it in enumerate(items):
        if not (it.kind == "lex" and it.has("neg")):
            continue
        step = 1 if it.arg("neg") == "forward" else -1
        found = _chain(items, i, step) or _chain(items, i, -step)
        if found:
            it.used = True
            for k in found:
                k.negated = True


def _date_for(item, today):
    day = item.arg("day")
    if day is not None:
        d = today + timedelta(days=(int(day) - today.weekday()) % 7)
    else:
        d = today + timedelta(days={"today": 0, "tomorrow": 1, "day_after_tomorrow": 2}[item.arg("date")])
    return d


def _num_label(v):
    return str(int(v)) if v == int(v) else str(v)


def parse(text, lexicon, allowed_interests=None, now=None):
    """The parse result as a JSON-ready dict. allowed_interests: ids GET /api/interests serves (None = all)."""
    text, truncated = _cap(text)
    today = (now or datetime.now(IST)).astimezone(IST).date()
    max_phrase = max((len(k) for k in lexicon), default=1)
    items = _items(text, lexicon, max_phrase)
    out = {"hours": [], "days": [], "fees": [], "clocks": []}
    _negation(items)
    _numbers(items, out)

    chips, declined, ignored = [], [], []
    seen = set()

    def chip(fieldname, value, label, source, lang, use="form"):
        key = (fieldname, str(value))
        if key in seen:
            return
        seen.add(key)
        chips.append({"field": fieldname, "value": value, "label": label, "source": source, "lang": lang, "use": use})

    def ignore(word, lang):
        if not any(x["word"] == word for x in ignored):
            ignored.append({"word": word, "lang": lang})

    understood = {"interests": [], "categories": [], "group": [], "kid_friendly": None, "senior_friendly": None,
                  "max_fee": None, "date": None, "time_of_day": [], "start_time": None, "end_time": None,
                  "hours": None, "days": None}
    declined_values = set()
    for it in items:
        if it.negated:
            if it.has("fee_word"):
                understood["max_fee"] = 0
                chip("fee", 0, "Free entry only", it.text, it.lang, "noted")
                continue
            for t in it.targets:
                kind, _, arg = t.partition(":")
                label = {"interest": INTEREST_LABELS.get(arg), "group": GROUP_LABELS.get(arg),
                         "category": CATEGORY_LABELS.get(arg), "time": TIME_WINDOWS.get(arg, (0, 0, None))[2],
                         "fee": "Free entry", "day": WEEKDAYS[int(arg)] if kind == "day" and arg.isdigit() else None,
                         "date": arg.replace("_", " ").capitalize() if kind == "date" else None}.get(kind)
                if label and (kind, arg) not in declined_values:
                    declined_values.add((kind, arg))
                    declined.append({"field": kind, "value": arg, "label": label, "source": it.text, "lang": it.lang})

    for it in items:
        if it.negated or it.kind != "lex":
            continue
        for t in it.targets:
            kind, _, arg = t.partition(":")
            if (kind, arg) in declined_values:
                continue
            if kind == "interest":
                if allowed_interests is not None and arg not in allowed_interests:
                    ignore(it.text, it.lang)
                    continue
                if arg not in understood["interests"]:
                    understood["interests"].append(arg)
                chip("interest", arg, INTEREST_LABELS[arg], it.text, it.lang)
                it.used = True
            elif kind == "category":
                if arg not in understood["categories"]:
                    understood["categories"].append(arg)
                chip("category", arg, f"{CATEGORY_LABELS[arg]} places", it.text, it.lang, "noted")
                it.used = True
            elif kind == "group":
                if arg not in understood["group"]:
                    understood["group"].append(arg)
                if arg == "kids":
                    understood["kid_friendly"] = True
                if arg == "seniors":
                    understood["senior_friendly"] = True
                chip("group", arg, GROUP_LABELS[arg], it.text, it.lang)
                it.used = True
            elif kind == "time":
                start, end, label = TIME_WINDOWS[arg]
                if arg not in understood["time_of_day"]:
                    understood["time_of_day"].append(arg)
                chip("time", {"window": arg, "start": start, "end": end}, f"{label} {start}–{end}", it.text, it.lang)
                it.used = True
            elif kind in ("date", "day"):
                if understood["date"] is None:
                    d = _date_for(it, today)
                    understood["date"] = d.isoformat()
                    chip("date", d.isoformat(), f"{WEEKDAYS[d.weekday()]} {d.day} {d.strftime('%b')}", it.text, it.lang)
                    it.used = True
            elif kind == "fee":
                understood["max_fee"] = 0
                chip("fee", 0, "Free entry only", it.text, it.lang, "noted")
                it.used = True

    if out["fees"] and understood["max_fee"] is None:
        fee, src, lang = out["fees"][0]
        understood["max_fee"] = fee
        chip("fee", fee, f"Entry up to ₹{fee}", src, lang, "noted")
    if out["hours"]:
        h, src, lang = out["hours"][0]
        understood["hours"] = int(h) if h == int(h) else h
        chip("hours", understood["hours"], f"{_num_label(h)} hours", src, lang)
    if out["days"]:
        d, src, lang = out["days"][0]
        understood["days"] = int(d)
        chip("days", int(d), f"{_num_label(d)} days (the planner plans one day at a time)", src, lang, "noted")

    clocks = out["clocks"]
    start = next((c for c in clocks if c["role"] == "start"), None) or next((c for c in clocks if c["role"] is None), None)
    end = next((c for c in clocks if c["role"] == "end" and c is not start), None) or next(
        (c for c in clocks if c["role"] is None and c is not start), None)
    if start and end and end["value"] <= start["value"]:
        ignore(end["source"], end["lang"])
        end = None
    for c in clocks:
        if c is not start and c is not end:
            ignore(c["source"], c["lang"])
    if start:
        chip("start_time", start["value"], f"Start {start['value']}", start["source"], start["lang"])
    if end:
        chip("end_time", end["value"], f"End {end['value']}", end["source"], end["lang"])
    times = resolve_times([c for c in chips if c["field"] in ("time", "start_time", "end_time", "hours")])
    understood["start_time"], understood["end_time"] = times

    for it in items:
        if it.used or it.negated or it.kind == "brk":
            continue
        if it.kind == "clock" or it.kind == "num":
            ignore(it.extra.get("unresolved") or it.text, it.lang)
        elif it.kind == "unknown":
            ignore(it.text, it.lang)
        elif not any(t in QUIET_UNUSED or t.split(":")[0] in QUIET_UNUSED for t in it.targets):
            ignore(it.text, it.lang)

    nothing = not chips and not declined
    return {
        "understood": understood,
        "chips": chips,
        "declined": declined,
        "ignored": ignored,
        "truncated": truncated,
        "nothing_understood": nothing,
        "prompt": PROMPT if not chips else None,
    }


def resolve_times(chips, default_start=None):
    """(start, end) from time, start_time, end_time and hours chips. The frontend repeats this rule
    (lib/describe.ts) so a removed chip changes the times: explicit clock times win, then hours from the
    start, then the window(s) from earliest start to latest end."""
    windows = [c["value"] for c in chips if c["field"] == "time"]
    start = next((c["value"] for c in chips if c["field"] == "start_time"), None)
    end = next((c["value"] for c in chips if c["field"] == "end_time"), None)
    hours = next((c["value"] for c in chips if c["field"] == "hours"), None)
    if start is None and windows:
        start = min(w["start"] for w in windows)
    if hours is not None:
        if end is None and (start or default_start):
            end = _hhmm(_minutes(start or default_start) + hours * 60)
        elif start is None and end is not None:
            start = _hhmm(_minutes(end) - hours * 60)
    if end is None and windows:
        end = max(w["end"] for w in windows)
    if start and end and end <= start:
        end = None
    return start, end

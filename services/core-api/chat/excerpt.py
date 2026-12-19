"""The short answer: the 1 or 2 sentences of a note that best match the question, verbatim.

No rewriting and nothing added: the excerpt is a run of the note's own sentences, in the note's order. A sentence
that leans on the one before it ("It is on...", "The two official pages...") brings that sentence along.
"""
import re
from urllib.parse import unquote, urlsplit

from .terms import english_tokens

_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"(])")
_BACK_REFERENCE = re.compile(r"^(It|Its|It's|This|That|These|Those|They|Their|Them|The two|Both|He|She|His|Her)\b")


def sentences(text):
    return [s for s in _SPLIT.split(text.strip()) if s]


def pick(text, concepts, idf):
    """The excerpt of note text for the question's concepts (see the module doc)."""
    sents = sentences(text)
    if len(sents) <= 1:
        return text.strip()
    concepts = [c for c in concepts if c]
    words = [set(english_tokens(s)) for s in sents]

    def hits(i):
        return {c for c in concepts if any(t in words[i] for t in c)}

    def score(i):
        # Each matched concept counts with the idf of the word this sentence has, as in retrieval. An alias's
        # first word is its main sense ("entry fee" -> fee, then entry), so it counts a little more.
        return sum(max(idf.get(t, 0.0) * (1.0 if t == c[0] else 0.9) for t in c if t in words[i]) for c in hits(i))

    order = sorted(range(len(sents)), key=lambda i: (-score(i), i))
    chosen = [order[0]] if score(order[0]) > 0 else [0]
    covered = hits(chosen[0])
    for i in order[1:]:
        if score(i) > 0 and hits(i) - covered:
            chosen.append(i)
            break
    keep = set(chosen)
    for i in sorted(chosen):
        while i > 0 and _BACK_REFERENCE.match(sents[i]):
            i -= 1
            keep.add(i)
    return " ".join(sents[i] for i in sorted(keep))


def around(text, index):
    """The note's sentence at index, verbatim, with the sentence before it when it leans on that one."""
    sents = sentences(text)
    if not 0 <= index < len(sents):
        return text.strip()
    start = index
    while start > 0 and _BACK_REFERENCE.match(sents[start]):
        start -= 1
    return " ".join(sents[start:index + 1])


def _page_name(path):
    parts = [p for p in unquote(path).split("/") if p]
    if not parts:
        return ""
    name = re.sub(r"\.(html?|aspx|php|pdf)$", "", parts[-1], flags=re.IGNORECASE)
    name = re.sub(r"[_\-+]+", " ", name).strip()
    if not re.search(r"[A-Za-z]{3}", name) or name.lower() in {"index", "home", "about", "node"}:
        return ""
    words = name.split()
    short = " ".join(words[:5]) + ("…" if len(words) > 5 else "")
    return short[:1].upper() + short[1:]


def source_links(urls):
    """[{url, label}] with identical links removed and no label shown twice.

    A label is the site plus a short page name ("en.wikipedia.org · Jubilee Park, Jamshedpur"), or the site plus
    "source n" when the link has no readable page name.
    """
    seen, out = set(), []
    for url in urls:
        key = url.strip().rstrip("/").lower()
        if not key or key in seen:
            continue
        seen.add(key)
        parts = urlsplit(url.strip())
        site = (parts.hostname or url).removeprefix("www.")
        name = _page_name(parts.path)
        out.append({"url": url.strip(), "label": f"{site} · {name}" if name else site})
    labels = [o["label"] for o in out]
    for n, o in enumerate(out, start=1):
        if labels.count(o["label"]) > 1:
            o["label"] = f"{o['label']} · source {n}"
    return out

"""Keyword matching for the q search. Same plural rule as ranking.baseline, kept here so modules stay independent."""
import re

_WORD = re.compile(r"[a-z0-9]+")
SEARCH_FIELDS = ("name", "area", "tags", "category", "aliases")


def norm(word: str) -> str:
    return word[:-1] if len(word) > 3 and word.endswith("s") and not word.endswith("ss") else word


def words(text) -> list[str]:
    return [norm(w) for w in _WORD.findall((text or "").lower())]


def place_words(place: dict) -> set[str]:
    out = set()
    for field in SEARCH_FIELDS:
        value = place.get(field)
        for item in value if isinstance(value, list) else [value]:
            out.update(words(item if isinstance(item, str) else None))
    return out


def matches(place: dict, query: str) -> bool:
    """Every query word must start some word of the place (so typing 'dim' finds Dimna)."""
    needles = words(query)
    if not needles:
        return False
    hay = place_words(place)
    return all(any(h.startswith(n) for h in hay) for n in needles)

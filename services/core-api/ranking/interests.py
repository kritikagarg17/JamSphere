"""The interest words the planner offers, and how many places each one matches.

This is the only copy of the list. The frontend keeps the same ids and labels as an offline
fallback, and a frontend test fails if the two differ.
A place counts for a word when the word is in its tags, category or description: the fields both
the keyword baseline and the ai-service recommender read, so a counted place can be returned by either.
"""
from .baseline import _words, filter_places

# (id, label). Chip order in the planner; GET /api/interests sorts by count, then label.
INTERESTS = (
    ("heritage", "Heritage"),
    ("food", "Food"),
    ("nature", "Nature"),
    ("family", "Family"),
    ("adventure", "Adventure"),
    ("temple", "Temples"),
    ("park", "Parks"),
    ("lake", "Lakes"),
    ("hills", "Hills"),
    ("museum", "Museums"),
    ("cafe", "Cafes"),
    ("picnic", "Picnic"),
    ("sunrise", "Sunrise"),
    ("sunset", "Sunset"),
)

MATCH_FIELDS = ("tags", "category", "description")


def _place_words(place):
    out = set()
    for field in MATCH_FIELDS:
        value = place.get(field)
        for item in value if isinstance(value, list) else [value]:
            out |= _words(item if isinstance(item, str) else None)
    return out


def interest_counts(places):
    """[{"id", "label", "places"}] for words matching at least one place the planner may use,
    most places first, ties by label. Places the rankers always skip (event_based) are not counted."""
    usable = [_place_words(p) for p in filter_places(places, {})]
    out = []
    for word_id, label in INTERESTS:
        needles = _words(word_id)
        n = sum(1 for words in usable if needles & words)
        if n:
            out.append({"id": word_id, "label": label, "places": n})
    out.sort(key=lambda i: (-i["places"], i["label"]))
    return out

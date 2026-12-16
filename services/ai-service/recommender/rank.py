"""TF-IDF content recommender. Stateless: the vectorizer is fitted on each request's candidates.

See docs/ranking.md for how it differs from the core-api keyword baseline.
"""
import re

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

# Field weights, applied by repeating each field's tokens (same weights as the baseline).
FIELD_REPEATS = {"tags": 3, "category": 2, "description": 1}

# Words added to the query for each group. Each group's words share GROUP_TOTAL_WEIGHT,
# half of one interest word, so a group can reorder matches but never outweigh an interest.
# Recommender only: the baseline does not use these.
GROUP_TERMS = {
    "kids": ("family", "park", "picnic", "zoo", "boating"),
    "seniors": ("quiet", "peaceful", "spiritual", "garden"),
    "couple": ("sunset", "cafe", "lake", "romantic"),
    "friends": ("adventure", "street", "cafe", "trek"),
    "solo": ("walking", "museum", "cafe", "quiet"),
}
GROUP_TOTAL_WEIGHT = 0.5

# Small popularity nudge. With interests, only places that match are returned at all. Capped so it never outweighs relevance.
BOOSTS = {"iconic": 0.03, "local_favorite": 0.02, "hidden_gem": 0.02}
BOOST_CAP = 0.05

_WORD = re.compile(r"[a-z0-9]+")


def _norm(word):
    return word[:-1] if len(word) > 3 and word.endswith("s") and not word.endswith("ss") else word


def tokens(text):
    return [_norm(w) for w in _WORD.findall((text or "").lower())]


def _doc_tokens(c):
    out = []
    for field, times in FIELD_REPEATS.items():
        value = getattr(c, field)
        words = [t for v in value for t in tokens(v)] if isinstance(value, list) else tokens(value)
        out.extend(words * times)
    return out


def boost(c):
    return min(BOOST_CAP, sum(w for flag, w in BOOSTS.items() if getattr(c, flag)))


def _allowed(c, groups, exclude):
    if c.id in exclude:
        return False
    if "kids" in groups and c.kid_friendly is not True:
        return False
    if "seniors" in groups and c.senior_friendly is not True:
        return False
    return True


def query_weights(interests, groups):
    interest_words = {t for i in interests for t in tokens(i)}
    weights = dict.fromkeys(interest_words, 1.0)
    for g in sorted(groups):
        each = GROUP_TOTAL_WEIGHT / len(GROUP_TERMS[g])
        for t in GROUP_TERMS[g]:
            t = _norm(t)
            if t not in interest_words:
                weights[t] = max(weights.get(t, 0.0), each)
    return weights


def rank(req):
    """Returns [{"id", "score", "matched_terms"}], best first, ties by id."""
    groups, exclude = set(req.group), set(req.exclude_ids)
    cands = [c for c in req.candidates if _allowed(c, groups, exclude)]
    if not cands:
        return []
    qw = query_weights(req.interests, groups)
    interest_terms = {t for i in req.interests for t in tokens(i)}

    docs = [_doc_tokens(c) for c in cands]
    sims = np.zeros(len(cands))
    present = None
    if qw and any(docs):
        vec = TfidfVectorizer(analyzer=lambda toks: toks, sublinear_tf=True)
        X = vec.fit_transform(docs)
        vocab = vec.vocabulary_
        q = np.zeros(len(vocab))
        for term, w in qw.items():
            if term in vocab:
                q[vocab[term]] = w * vec.idf_[vocab[term]]
        norm = np.linalg.norm(q)
        if norm:
            sims = X @ (q / norm)
            present = {t: X[:, vocab[t]].toarray().ravel() for t in qw if t in vocab}

    results = []
    for i, c in enumerate(cands):
        matched = sorted(t for t, col in (present or {}).items() if col[i] > 0)
        if interest_terms and not interest_terms.intersection(matched):
            continue  # group words refine the order; they never add a place on their own
        score = round(float(sims[i]) + boost(c), 6)
        results.append({"id": c.id, "score": score, "matched_terms": matched})
    results.sort(key=lambda r: (-r["score"], r["id"]))
    return results

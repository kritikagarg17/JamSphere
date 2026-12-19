"""data/note_vectors.json: one embedding per note sentence (and one for the whole note), made offline by
scripts/embed_notes.py. Holds note ids, sentence text, vectors and a hash of the notes; never a key.

Each unit is embedded as "<label>: <text>", where the label is the note's short topic label from
data/note_labels.csv (Railway station, Zoo, Dalma...). The hash covers the model, the labels and every note's
id, topic and text (not the file's bytes, so line endings do not matter): when local_notes.csv changes, the
file no longer matches, the app falls back to word matching and a test fails until the script is run again.
"""
import csv
import hashlib
import json
import logging
import math

from . import config
from .embed import MODEL
from .excerpt import sentences

log = logging.getLogger(__name__)
FORMAT = 1


class LabelsError(ValueError):
    pass


def load_labels(notes, path=None):
    """{note id: label}. Raises LabelsError unless every note has exactly one short label."""
    with open(path or config.LABELS_PATH, encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != ["id", "label"]:
            raise LabelsError("note labels: columns must be id, label")
        rows = [(r["id"].strip(), r["label"].strip()) for r in reader]
    labels = dict(rows)
    ids = {n.id for n in notes}
    problems = [f"{i}: no label" for i in sorted(ids - set(labels))]
    problems += [f"{i}: not a note" for i in sorted(set(labels) - ids)]
    problems += [f"{i}: label must be 1 to 30 characters" for i, lab in rows if not 0 < len(lab) <= 30]
    if len(rows) != len(labels):
        problems.append("duplicate id")
    if problems:
        raise LabelsError("; ".join(problems))
    return labels


def units(notes, labels):
    """[(note id, sentence index or None for the whole note, text, text to embed)] in a fixed order."""
    out = []
    for n in notes:
        for i, s in enumerate(sentences(n.text)):
            out.append((n.id, i, s, f"{labels[n.id]}: {s}"))
        out.append((n.id, None, n.text, f"{labels[n.id]}: {n.text}"))
    return out


def notes_hash(notes, labels, model=MODEL):
    payload = json.dumps({"format": FORMAT, "model": model, "labels": labels,
                          "notes": [[n.id, n.topic, n.text] for n in notes]}, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def build(notes, labels, vectors, model=MODEL):
    """The note_vectors.json document for these notes and their unit vectors (rounded to 5 decimals)."""
    us = units(notes, labels)
    if len(vectors) != len(us):
        raise ValueError("one vector per unit")
    return {
        "format": FORMAT,
        "model": model,
        "notes_hash": notes_hash(notes, labels, model),
        "dim": len(vectors[0]),
        "units": [{"note_id": nid, "sentence": idx, "text": text, "vector": [round(x, 5) for x in vec]}
                  for (nid, idx, text, _), vec in zip(us, vectors)],
    }


def unit_vector(vec):
    norm = math.sqrt(sum(x * x for x in vec))
    return [x / norm for x in vec] if norm else None


class NoteVectors:
    def __init__(self, doc):
        self.dim = doc["dim"]
        self.units = []  # (note id, sentence index or None, unit vector)
        for u in doc["units"]:
            vec = unit_vector(u["vector"])
            if vec is None or len(vec) != self.dim:
                raise ValueError("bad vector")
            self.units.append((u["note_id"], u["sentence"], vec))

    def similarities(self, qvec):
        """{note id: (best cosine over its units, index of its best sentence or None)}."""
        q = unit_vector(qvec)
        if q is None or len(q) != self.dim:
            raise ValueError("bad question vector")
        best = {}
        for nid, idx, vec in self.units:
            cos = sum(a * b for a, b in zip(q, vec))
            score, sent, sent_cos = best.get(nid, (-1.0, None, -1.0))
            if idx is not None and cos > sent_cos:
                sent, sent_cos = idx, cos
            best[nid] = (max(score, cos), sent, sent_cos)
        return {nid: (score, sent) for nid, (score, sent, _) in best.items()}


def load_vectors(notes, labels, path=None):
    """NoteVectors, or None when the file is missing, unreadable or made from other notes (logged, no detail)."""
    try:
        with open(path or config.VECTORS_PATH, encoding="utf-8") as f:
            doc = json.load(f)
        if doc.get("notes_hash") != notes_hash(notes, labels, doc.get("model", MODEL)):
            log.warning("note vectors do not match the notes; Ask uses word matching")
            return None
        return NoteVectors(doc)
    except FileNotFoundError:
        return None
    except (OSError, ValueError, KeyError, TypeError):
        log.warning("note vectors unreadable; Ask uses word matching")
        return None

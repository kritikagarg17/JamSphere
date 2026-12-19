"""Speech transcripts through the same parser as typed words.

Browsers return transcripts lower-case and mostly without punctuation. With en-IN they come back in English or
Romanised Hinglish; with hi-IN in Devanagari, where English words often arrive spelt in Devanagari (संडे, लेक,
किड्स). These cases are the three kinds the voice input produces. They use only active synonym rows.
"""
import sys
from datetime import datetime
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent.parent))
from query import load_lexicon, parse  # noqa: E402
from query.parser import IST  # noqa: E402

LEX = load_lexicon()
NOW = datetime(2026, 12, 19, 10, 0, tzinfo=IST)  # a Saturday
SUN = "2026-12-20"
MORNING = {"time_of_day": ["morning"], "start_time": "06:00", "end_time": "12:00"}
KIDS = {"group": ["kids"], "kid_friendly": True}


def understood(text):
    r = parse(text, LEX, now=NOW)
    u = {k: v for k, v in r["understood"].items() if v not in (None, [])}
    return u, [(d["field"], d["value"]) for d in r["declined"]], [i["word"] for i in r["ignored"]]


CASES = [
    # en-IN, English
    ("show me lakes and parks with kids on sunday morning no entry fee",
     {"interests": ["lake", "park"], **KIDS, "max_fee": 0, "date": SUN, **MORNING}, []),
    # en-IN, Romanised Hinglish
    ("sunday ko bachchon ke saath jheel aur park jana hai mandir nahi",
     {"interests": ["lake", "park"], **KIDS, "date": SUN}, [("interest", "temple")]),
    # hi-IN, Hindi in Devanagari
    ("रविवार सुबह बच्चों के साथ झील और पार्क जाना है मंदिर नहीं",
     {"interests": ["lake", "park"], **KIDS, "date": SUN, **MORNING}, [("interest", "temple")]),
    # hi-IN, English words spelt in Devanagari (Hinglish)
    ("संडे मॉर्निंग किड्स के साथ लेक और पार्क टेंपल नहीं",
     {"interests": ["lake", "park"], **KIDS, "date": SUN, **MORNING}, [("interest", "temple")]),
    ("मुझे फूड और टेम्पल देखना है फ्रेंड्स के साथ तीन घंटे",
     {"interests": ["food", "temple"], "group": ["friends"], "hours": 3}, []),
]


@pytest.mark.parametrize("text,expected,declined", CASES)
def test_transcripts_in_all_three_kinds(text, expected, declined):
    u, d, _ = understood(text)
    assert u == expected
    assert d == declined


def test_same_day_three_ways_reads_the_same():
    en, _, _ = understood("sunday morning lake with kids")
    hi, _, _ = understood("रविवार सुबह बच्चों के साथ झील")
    mixed, _, _ = understood("संडे मॉर्निंग किड्स के साथ लेक")
    assert en == hi == mixed


def test_unconfirmed_devanagari_english_words_are_skipped_not_guessed():
    # इवनिंग, फोर, आवर्स, विद are waiting for confirmation (status=to_confirm): until then they are listed as
    # skipped words and nothing is guessed from them, while the rest of the sentence still reads.
    u, _, ignored = understood("लेक विद फ्रेंड्स इवनिंग फोर आवर्स")
    assert u == {"interests": ["lake"], "group": ["friends"]}
    assert {"विद", "इवनिंग", "फोर", "आवर्स"} <= set(ignored)


def test_empty_transcript_reads_nothing():
    u, d, _ = understood("")
    assert u == {} and d == []

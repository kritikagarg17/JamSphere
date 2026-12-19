"""The time-of-day windows, in IST. This is the only copy: the parser, its tests and docs/query-parser.md read it.

(start, end, label). When a sentence names several, the plan runs from the earliest start to the latest end.
"""
TIME_WINDOWS = {
    "early_morning": ("05:30", "08:30", "Early morning"),
    "morning": ("06:00", "12:00", "Morning"),
    "afternoon": ("12:00", "16:00", "Afternoon"),
    "evening": ("16:00", "20:00", "Evening"),
    "night": ("19:00", "22:00", "Night"),
    "full_day": ("09:00", "18:00", "Full day"),
}

# Which half of the day a bare clock hour (1-12, no am or pm) belongs to when the same clause names a window.
PM_WINDOWS = {"afternoon", "evening", "night"}

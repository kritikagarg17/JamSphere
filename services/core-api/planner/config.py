"""Optimizer constants and travel-mode rules. Change values here only."""

DEFAULT_MAX_STOPS = 6
SEARCH_POOL = 8          # exact search runs over the best this-many open candidates
MAX_WAIT_MIN = 30        # wait for opening only if it is this many minutes or fewer

# Objective: sum of normalised scores (best candidate = 1.0) minus this much per travel minute
# (high estimate, return leg included). 0.003 means an hour on the road costs 0.18 of the best place.
TRAVEL_PENALTY_PER_MIN = 0.003

# Walking, only inside one zone and only for groups without seniors.
WALK_MAX_KM = 0.5        # straight-line distance between the two places
WALK_SPEED_KMH = 4.0
WALK_ROAD_FACTOR = 1.3   # straight line to street distance
WALK_SLOW_FACTOR = 1.25  # high estimate = low x this

# Mode rules between zones, checked in order. A rule applies when its condition holds AND the
# mode has a numeric fare on that route. Conditions are defined in planner/modes.py.
CROSS_ZONE_MODE_RULES = [
    ("cab", "seniors_in_group", "seniors in group"),
    ("cab", "cab_recommended", "cab recommended for this route"),
    ("cab", "destination_needs_cab", "this place needs a cab"),
    ("reserved_auto", "kids_in_group", "kids in group: a reserved auto, not a shared one"),
    ("shared_auto", "always", "shared auto runs on this route"),
    ("reserved_auto", "always", "no shared auto on this route"),
    ("cab", "always", "no auto fare known for this route"),
]
SAME_ZONE_WALK_REASON = "short walk inside the zone"
SAME_ZONE_HOP_REASON = "short auto hop inside the zone"

MODES = ("walk", "shared_auto", "reserved_auto", "cab")
FARE_NOTE = "Cab and reserved auto fares are per vehicle; shared auto is per person. Entry fees are not included."

# Lunch: a day longer than LUNCH_MIN_DAY_MIN gets a lunch stop that starts between these times.
# A food place from the ranked list is used if one fits (for at least LUNCH_MINUTES, or its own visit
# time if longer); otherwise a free "Lunch break" slot with no place. See docs/optimizer.md.
LUNCH_MIN_DAY_MIN = 6 * 60
LUNCH_EARLIEST = 12 * 60 + 30
LUNCH_LATEST = 14 * 60
LUNCH_MINUTES = 45
LUNCH_CATEGORY = "food"
LUNCH_BREAK_NAME = "Lunch break"
LUNCH_OUTSIDE_NOTE = "No lunch stop: your day does not reach the 12:30-14:00 lunch window."
LUNCH_NO_FIT_NOTE = "No lunch stop: a 45-minute lunch could not fit between 12:30 and 14:00 without breaking the plan."
LUNCH_DROPPED_NOTE = "To fit a 45-minute lunch, {names} {were} left out."
LUNCH_FREE_NOTE = "No food place on your list fits at lunchtime, so the plan keeps a free lunch break: eat near where you are."

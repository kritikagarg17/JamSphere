"""Itinerary endpoint settings."""
from planner import config as planner_config

CANDIDATES = 20              # top-ranked places passed to the optimizer; each gets a stop or a dropped reason
MAX_STOPS_LIMIT = planner_config.SEARCH_POOL
DEFAULT_MAX_STOPS = planner_config.DEFAULT_MAX_STOPS
APPROX_NOTE = ("Times and fares are approximate: travel times come from a zone-to-zone estimate, "
               "not live traffic, and the plan uses the high end of each range.")
UNVERIFIED_NOTE = "Some stops are unverified: check opening hours before you go."
DEPARTURE_NOTE = "Your first stop opens later, so leave at {departure} instead of {start}."
SHARED_NOTE = "Opened from a shared link: the stops are as shared, re-timed here against today's data."
UNKNOWN_IDS_NOTE = "{count} place{s} in the link could not be found on JamSphere and {were} left out."

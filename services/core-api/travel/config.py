"""Single place for travel constants. Change values here only."""
from pathlib import Path

DATA_DIR = Path(__file__).parent.parent / "data"
TRAVEL_MATRIX_PATH = DATA_DIR / "travel_matrix.csv"
AREA_ZONE_MAP_PATH = DATA_DIR / "area_zone_map.csv"

APPROX_NOTE = "Times and fares are approximate. Check a maps app or the driver before you travel."

# Travel inside one zone: a short auto hop. Rough range, not sourced.
SAME_ZONE_MINUTES = 10
SAME_ZONE_FARE_LOW_INR = 0
SAME_ZONE_FARE_HIGH_INR = 100
SAME_ZONE_MODE = "short auto hop"
SAME_ZONE_VERIFICATION = "estimated"

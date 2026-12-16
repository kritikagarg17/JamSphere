"""Area -> zone lookup from area_zone_map.csv. Places get their zone only through this file."""
import csv

from . import config

COLUMNS = ["area", "zone", "confidence", "reason"]
CONFIDENCE = {"sure", "guess"}


class AreaZoneMapError(ValueError):
    pass


def load_area_zone_map(valid_zones, path=config.AREA_ZONE_MAP_PATH):
    """Returns {area: zone}. Raises AreaZoneMapError on a bad header, value or duplicate area."""
    valid = set(valid_zones)
    with open(path, newline="", encoding="utf-8-sig") as f:  # utf-8-sig: Excel adds a BOM
        reader = csv.DictReader(f)
        if [h.strip() for h in reader.fieldnames or []] != COLUMNS:
            raise AreaZoneMapError(f"area_zone_map.csv header must be {','.join(COLUMNS)}")
        result = {}
        for line, row in enumerate(reader, start=2):
            area, zone = (row["area"] or "").strip(), (row["zone"] or "").strip()
            confidence = (row["confidence"] or "").strip()
            if not area:
                raise AreaZoneMapError(f"area_zone_map.csv line {line}: area is empty")
            if zone not in valid:
                raise AreaZoneMapError(f"area_zone_map.csv line {line}: '{zone}' is not a zone in travel_matrix.csv")
            if confidence not in CONFIDENCE:
                raise AreaZoneMapError(f"area_zone_map.csv line {line}: confidence must be sure or guess")
            if area in result:
                raise AreaZoneMapError(f"area_zone_map.csv line {line}: area '{area}' appears twice")
            result[area] = zone
    return result


def zone_for_place(place, area_zone_map):
    """Zone name for a place, or None when its area is not mapped."""
    return area_zone_map.get((place.get("area") or "").strip())


def unmapped_places(places, area_zone_map):
    return [p["id"] for p in places if zone_for_place(p, area_zone_map) is None]

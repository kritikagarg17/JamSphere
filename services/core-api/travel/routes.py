"""HTTP routes for zones and travel. Data comes from app.config['TRAVEL_MATRIX'], ['AREA_ZONE_MAP'] and ['PLACE_REPOSITORY']."""
from flask import Blueprint, current_app, jsonify, request

from .zones import zone_centres

travel_bp = Blueprint("travel", __name__)
MAX_ZONE_LEN = 80


def error(status, code, message):
    return jsonify(error={"code": code, "message": message}), status


@travel_bp.get("/api/zones")
def list_zones():
    matrix, area_map = current_app.config["TRAVEL_MATRIX"], current_app.config["AREA_ZONE_MAP"]
    centres = zone_centres(current_app.config["PLACE_REPOSITORY"].list(), area_map)
    # centre: average position of the zone's places, null when the zone has none.
    zones = [{"name": z, "areas": sorted(a for a, zone in area_map.items() if zone == z), "centre": centres.get(z)}
             for z in matrix.zones]
    return jsonify(count=len(zones), zones=zones)


@travel_bp.get("/api/travel")
def get_travel():
    matrix = current_app.config["TRAVEL_MATRIX"]
    names = {}
    for param in ("from_zone", "to_zone"):
        value = (request.args.get(param) or "").strip()
        if not value:
            return error(400, "missing_parameter", f"'{param}' is required")
        if len(value) > MAX_ZONE_LEN:
            return error(400, "invalid_parameter", f"'{param}' must be at most {MAX_ZONE_LEN} characters")
        if not matrix.has_zone(value):
            return error(404, "zone_not_found", f"No zone named '{value}'. See /api/zones")
        names[param] = value
    return jsonify(matrix.get(names["from_zone"], names["to_zone"]))

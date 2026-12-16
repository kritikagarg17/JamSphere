"""HTTP route for POST /api/itinerary."""
from flask import Blueprint, current_app, jsonify, request

from .service import build_itinerary
from .validate import InvalidRequest, validate_request

itinerary_bp = Blueprint("itinerary", __name__)


def error(status, code, message):
    return jsonify(error={"code": code, "message": message}), status


@itinerary_bp.post("/api/itinerary")
def create_itinerary():
    cfg = current_app.config
    body = request.get_json(silent=True)
    try:
        req = validate_request(body, cfg["TRAVEL_MATRIX"].zones)
    except InvalidRequest as e:
        return error(400, e.code, str(e))
    try:
        result = build_itinerary(req, cfg["PLACE_REPOSITORY"].list(), cfg["TRAVEL_MATRIX"],
                                 cfg["AREA_ZONE_MAP"], cfg["AI_SERVICE_URL"], cfg["AI_TIMEOUT_S"])
    except ValueError as e:  # constraint the optimizer rejects
        return error(400, "invalid_parameter", str(e))
    return jsonify(result)

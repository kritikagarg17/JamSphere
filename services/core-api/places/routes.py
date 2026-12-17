"""HTTP routes for places. Data comes from the repository in app.config['PLACE_REPOSITORY']."""
from flask import Blueprint, current_app, jsonify, request

from .filters import InvalidParam, apply_filters, parse_params

places_bp = Blueprint("places", __name__)
MAX_ID_LEN = 100
# Research bookkeeping kept in the data file but never shown to visitors, so never sent.
INTERNAL_FIELDS = ("notes", "source_id")


def _public(places):
    return [{k: v for k, v in p.items() if k not in INTERNAL_FIELDS} for p in places]


def error(status: int, code: str, message: str):
    return jsonify(error={"code": code, "message": message}), status


def _repo():
    return current_app.config["PLACE_REPOSITORY"]


def _media():
    return current_app.config["PLACE_MEDIA"]


@places_bp.get("/api/places")
def list_places():
    try:
        params = parse_params(request.args)
    except InvalidParam as e:
        return error(400, "invalid_parameter", str(e))
    matched = apply_filters(_repo().list(), params)
    start, limit = params["offset"], params["limit"]
    page = _public(_media().enrich(matched[start:start + limit]))
    return jsonify(count=len(page), total=len(matched), limit=limit, offset=start, places=page)


@places_bp.get("/api/places/<place_id>")
def get_place(place_id):
    if len(place_id) > MAX_ID_LEN:
        return error(404, "place_not_found", "No place with that id")
    place = _repo().get(place_id)
    if place is None:
        return error(404, "place_not_found", f"No place with id '{place_id}'")
    return jsonify(_public(_media().enrich([place]))[0])


@places_bp.get("/api/site-photos")
def site_photos():
    """Read-only site photos from place_media.csv, the only source of their file, caption, credit and licence."""
    photos = _media().site_photos()
    return jsonify(count=len(photos), photos=photos)

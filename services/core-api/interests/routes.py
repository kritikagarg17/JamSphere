"""GET /api/interests. Place data does not change while the app runs, so the answer is computed once
per place repository and kept in memory."""
from flask import Blueprint, current_app, jsonify, request

from ranking import interest_counts

interests_bp = Blueprint("interests", __name__)
_CACHE_KEY = "jamsphere.interests"


def _cached():
    repo = current_app.config["PLACE_REPOSITORY"]
    cache = current_app.extensions.setdefault(_CACHE_KEY, {})
    if cache.get("repo") is not repo:
        cache.update(repo=repo, body={"interests": interest_counts(repo.list())})
        cache["body"]["count"] = len(cache["body"]["interests"])
    return cache["body"]


@interests_bp.get("/api/interests")
def list_interests():
    if request.args:
        return jsonify(error={"code": "invalid_parameter", "message": "This endpoint takes no parameters"}), 400
    body = _cached()
    return jsonify(count=body["count"], interests=body["interests"])

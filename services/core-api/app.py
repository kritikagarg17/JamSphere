import os

import requests
from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException

from cors import init_cors
from itinerary import itinerary_bp
from places import make_repository, places_bp
from places.media import PlaceMedia
from ratelimit import init_rate_limit
from recommend import warmup
from recommend.config import RECOMMENDER_TIMEOUT_S
from story import StoryChapters, StoryMedia, story_bp
from travel import load_area_zone_map, load_travel_matrix, travel_bp


MAX_BODY_BYTES = 16 * 1024


def create_app(place_repository=None, travel_matrix=None, area_zone_map=None, place_media=None, story_chapters=None,
               story_media=None, cors_origins=None, rate_limiter=None, trusted_proxy_hops=None):
    app = Flask(__name__)
    # Request bodies are small JSON objects; anything bigger is refused with 413 before it is read.
    app.config["MAX_CONTENT_LENGTH"] = MAX_BODY_BYTES
    init_cors(app, cors_origins)
    init_rate_limit(app, rate_limiter, trusted_proxy_hops)
    app.config["PLACE_REPOSITORY"] = place_repository or make_repository()
    app.config["PLACE_MEDIA"] = place_media or PlaceMedia()
    app.config["STORY_CHAPTERS"] = story_chapters or StoryChapters()
    app.config["STORY_MEDIA"] = story_media or StoryMedia()
    app.config["TRAVEL_MATRIX"] = travel_matrix or load_travel_matrix()
    app.config["AREA_ZONE_MAP"] = (
        area_zone_map if area_zone_map is not None else load_area_zone_map(app.config["TRAVEL_MATRIX"].zones)
    )
    app.config["AI_SERVICE_URL"] = os.getenv("AI_SERVICE_URL", "http://localhost:8000")
    app.config["AI_TIMEOUT_S"] = RECOMMENDER_TIMEOUT_S

    @app.get("/health")
    def health():
        # The frontend calls this on start: wake ai-service too, in the background, without waiting.
        warmup.wake(app.config["AI_SERVICE_URL"])
        return jsonify(status="ok", service="core-api")

    @app.get("/health/deps")
    def health_deps():
        """Reports ai-service status. core-api itself stays healthy even if the AI service is down."""
        try:
            r = requests.get(
                f"{app.config['AI_SERVICE_URL']}/health",
                timeout=app.config["AI_TIMEOUT_S"],
            )
            ai = "up" if r.ok else "degraded"
        except requests.RequestException:
            ai = "down"
        return jsonify(status="ok", service="core-api", ai_service=ai)

    app.register_blueprint(places_bp)
    app.register_blueprint(travel_bp)
    app.register_blueprint(itinerary_bp)
    app.register_blueprint(story_bp)

    @app.after_request
    def security_headers(response):
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        return response

    @app.errorhandler(HTTPException)
    def http_error(e):
        code = (e.name or "error").lower().replace(" ", "_")
        if e.code == 413:
            return jsonify(error={"code": "body_too_large",
                                  "message": f"Request body must be {MAX_BODY_BYTES // 1024} KB or less"}), 413
        return jsonify(error={"code": code, "message": e.description}), e.code

    @app.errorhandler(Exception)
    def unhandled_error(e):
        app.logger.exception("Unhandled error")
        return jsonify(error={"code": "internal_error", "message": "Something went wrong"}), 500

    return app


app = create_app()

if __name__ == "__main__":
    # Local runs only; production uses gunicorn (Dockerfile), which never enables the debugger.
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")), debug=os.getenv("FLASK_DEBUG") == "1")

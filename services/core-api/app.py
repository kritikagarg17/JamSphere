import logging
import os
import threading
import time

import requests
from flask import Flask, g, jsonify, request
from werkzeug.exceptions import HTTPException

from chat import chat_bp, init_chat
from cors import init_cors
from interests import interests_bp
from itinerary import itinerary_bp
from places import make_repository, places_bp
from query import query_bp
from places.media import PlaceMedia
from ratelimit import init_rate_limit
from recommend import warmup
from recommend.config import RECOMMENDER_TIMEOUT_S
from story import StoryChapters, StoryMedia, story_bp
from travel import load_area_zone_map, load_travel_matrix, travel_bp


MAX_BODY_BYTES = 16 * 1024
DEPS_CACHE_S = 30  # /health/deps asks ai-service at most once per this many seconds

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
request_log = logging.getLogger("core-api.requests")


def _safe_path(path):
    """The path for a log line: at most 200 characters, control characters replaced. Never the query string."""
    return "".join(c if c.isprintable() else "?" for c in path[:200])


def create_app(place_repository=None, travel_matrix=None, area_zone_map=None, place_media=None, story_chapters=None,
               story_media=None, cors_origins=None, rate_limiter=None, trusted_proxy_hops=None,
               chat_notes=None, chat_rewriter=None):
    app = Flask(__name__)

    # One log line per request: method, path (no query string), status, duration. No body, headers or IP.
    # Registered first, so it also times requests the rate limiter refuses.
    @app.before_request
    def _start_timer():
        g.started = time.perf_counter()

    @app.after_request
    def _log_request(response):
        ms = (time.perf_counter() - g.get("started", time.perf_counter())) * 1000
        level = logging.WARNING if response.status_code >= 400 else logging.INFO
        request_log.log(level, "%s %s %s %.0fms", request.method, _safe_path(request.path), response.status_code, ms)
        return response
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

    deps_cache = {"at": float("-inf"), "ai": "unknown"}
    deps_lock = threading.Lock()

    @app.get("/health/deps")
    def health_deps():
        """Reports ai-service status, cached for DEPS_CACHE_S. core-api stays healthy even if ai-service is down."""
        with deps_lock:
            if time.monotonic() - deps_cache["at"] < DEPS_CACHE_S:
                return jsonify(status="ok", service="core-api", ai_service=deps_cache["ai"])
            # Claim the slot before asking, so concurrent callers reuse the last answer instead of piling up.
            deps_cache["at"] = time.monotonic()
        try:
            r = requests.get(
                f"{app.config['AI_SERVICE_URL']}/health",
                timeout=app.config["AI_TIMEOUT_S"],
            )
            ai = "up" if r.ok else "degraded"
        except requests.RequestException:
            ai = "down"
        with deps_lock:
            deps_cache.update(at=time.monotonic(), ai=ai)
        return jsonify(status="ok", service="core-api", ai_service=ai)

    app.register_blueprint(places_bp)
    app.register_blueprint(travel_bp)
    app.register_blueprint(itinerary_bp)
    app.register_blueprint(story_bp)
    app.register_blueprint(interests_bp)
    app.register_blueprint(query_bp)
    init_chat(app, notes=chat_notes, rewriter=chat_rewriter)
    app.register_blueprint(chat_bp)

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

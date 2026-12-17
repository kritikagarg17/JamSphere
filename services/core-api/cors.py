"""CORS for the browser frontend, without a dependency.

CORS_ORIGINS is a comma-separated list of exact origins (scheme://host[:port]). A wildcard is refused:
in production the frontend lives on one known domain. Unlisted origins get no CORS headers, so the
browser blocks the response.
"""
import os

from flask import request

DEFAULT_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"
ALLOW_METHODS = "GET, POST, OPTIONS"
ALLOW_HEADERS = "Accept, Content-Type"
MAX_AGE_S = "600"


def parse_origins(raw):
    origins = []
    for part in (raw or "").split(","):
        origin = part.strip().rstrip("/")
        if not origin:
            continue
        if "*" in origin:
            raise ValueError("CORS_ORIGINS must list exact origins; a wildcard is not allowed")
        if not origin.startswith(("http://", "https://")) or "/" in origin.split("://", 1)[1]:
            raise ValueError(f"CORS_ORIGINS entry {origin!r} is not an origin like https://example.org")
        origins.append(origin)
    return frozenset(origins)


def init_cors(app, raw=None):
    allowed = parse_origins((os.getenv("CORS_ORIGINS") or DEFAULT_ORIGINS) if raw is None else raw)
    app.config["CORS_ORIGINS"] = allowed

    @app.after_request
    def add_cors_headers(response):
        response.vary.add("Origin")
        origin = request.headers.get("Origin")
        if origin and origin in allowed:
            response.headers["Access-Control-Allow-Origin"] = origin
            if request.method == "OPTIONS":
                response.headers["Access-Control-Allow-Methods"] = ALLOW_METHODS
                response.headers["Access-Control-Allow-Headers"] = ALLOW_HEADERS
                response.headers["Access-Control-Max-Age"] = MAX_AGE_S
        return response

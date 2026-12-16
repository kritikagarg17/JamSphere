import os

import requests
from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException

from places import JsonPlaceRepository, places_bp


def create_app(place_repository=None):
    app = Flask(__name__)
    app.config["PLACE_REPOSITORY"] = place_repository or JsonPlaceRepository()
    app.config["AI_SERVICE_URL"] = os.getenv("AI_SERVICE_URL", "http://localhost:8000")
    app.config["AI_TIMEOUT_S"] = float(os.getenv("AI_TIMEOUT_S", "3"))

    @app.get("/health")
    def health():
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

    @app.errorhandler(HTTPException)
    def http_error(e):
        code = (e.name or "error").lower().replace(" ", "_")
        return jsonify(error={"code": code, "message": e.description}), e.code

    @app.errorhandler(Exception)
    def unhandled_error(e):
        app.logger.exception("Unhandled error")
        return jsonify(error={"code": "internal_error", "message": "Something went wrong"}), 500

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)

import json
import os
from pathlib import Path

import requests
from flask import Flask, jsonify

DATA_PATH = Path(__file__).parent / "data" / "places.json"


def load_places(path=DATA_PATH):
    if not Path(path).exists():
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def create_app():
    app = Flask(__name__)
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

    @app.get("/api/places")
    def list_places():
        places = load_places()
        return jsonify(count=len(places), places=places)

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)

"""Recommender client settings. AI_TIMEOUT_S in the environment overrides the default."""
import os

DEFAULT_TIMEOUT_S = 4.0
RECOMMENDER_TIMEOUT_S = float(os.getenv("AI_TIMEOUT_S", DEFAULT_TIMEOUT_S))
RECOMMEND_PATH = "/recommend"
# Background warm-up of a sleeping ai-service: a free Render instance takes about a minute to wake.
WARMUP_TIMEOUT_S = 75.0
WARMUP_INTERVAL_S = 30.0
CANDIDATE_FIELDS = ("id", "name", "category", "tags", "description", "kid_friendly",
                    "senior_friendly", "iconic", "local_favorite", "hidden_gem")
# Shared secret that ai-service requires on /recommend, sent in this header. Read per call from the
# environment; never logged. Missing or wrong: ai-service answers 401 and the plan uses the baseline.
TOKEN_HEADER = "X-Service-Token"


def service_token():
    return os.getenv("AI_SERVICE_TOKEN", "")

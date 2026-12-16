"""Recommender client settings. AI_TIMEOUT_S in the environment overrides the default."""
import os

DEFAULT_TIMEOUT_S = 3.0
RECOMMENDER_TIMEOUT_S = float(os.getenv("AI_TIMEOUT_S", DEFAULT_TIMEOUT_S))
RECOMMEND_PATH = "/recommend"
CANDIDATE_FIELDS = ("id", "name", "category", "tags", "description", "kid_friendly",
                    "senior_friendly", "iconic", "local_favorite", "hidden_gem")

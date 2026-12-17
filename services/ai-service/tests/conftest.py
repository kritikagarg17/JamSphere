"""Test settings: a throwaway service token, set before main.py is imported. Not a real secret."""
import os

os.environ["AI_SERVICE_TOKEN"] = "test-only-token"
AUTH = {"X-Service-Token": "test-only-token"}

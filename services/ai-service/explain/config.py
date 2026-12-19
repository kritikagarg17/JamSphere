"""LLM explanation settings, read from the environment on each call. Keys are never logged or returned."""
import os

PROVIDER_TIMEOUT_S = 2.5   # below core-api's 3 s hard limit, so a slow provider still leaves time to answer
MAX_STOPS = 30
MAX_NOTE = 400             # longest template note accepted from core-api
MAX_REWRITE = 1000         # longest rewrite passed back; core-api applies the real length limit
DEFAULT_PROVIDER = "cloudflare"
DEFAULT_CLOUDFLARE_MODEL = "@cf/meta/llama-3.1-8b-instruct"


def llm_enabled(raw=None):
    raw = os.getenv("LLM_ENABLED", "") if raw is None else raw
    return str(raw).strip().lower() in {"1", "true", "yes", "on"}


def provider_name():
    return (os.getenv("LLM_PROVIDER", "") or DEFAULT_PROVIDER).strip().lower()

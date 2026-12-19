"""Rewrite template reasons in friendlier words with one LLM call per plan.

Only each stop's id, name and template note go to the provider: never visitor text. The answer is parsed
here; core-api then checks every rewrite against its own data before showing it (and falls back to the
template on any problem). Status codes are fixed words; provider errors are logged as short codes only.
"""
import json
import logging

from usage import llm_calls

from . import config
from .providers import ProviderError, ProviderNotConfigured, ProviderTimeout, make_provider

log = logging.getLogger("ai-service.explain")

SYSTEM = (
    "You rewrite short notes about stops on a day plan in Jamshedpur, India, for a visitor. "
    "For each note, write one or two warm, plain English sentences of at most 150 characters. "
    "Keep every number and name exactly as written. Keep any warning, such as 'confirm hours before you "
    "go'. Do not say a place is open unless the note says so. Add no facts, no other places, no numbers, "
    "no prices and no advice that is not in the note. Answer with JSON only: an object that maps each id "
    "to its rewritten note."
)


def _user_message(stops):
    return json.dumps([{"id": s.id, "name": s.name, "note": s.note} for s in stops], ensure_ascii=False)


def _parse(text, ids):
    """{id: rewrite} for the ids we sent, or None if the answer is not that JSON object."""
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        return None
    try:
        obj = json.loads(text[start:end + 1])
    except ValueError:
        return None
    if not isinstance(obj, dict):
        return None
    out = {k: v.strip()[:config.MAX_REWRITE] for k, v in obj.items() if k in ids and isinstance(v, str) and v.strip()}
    return out or None


def explain(req, provider_factory=make_provider, cap=llm_calls, enabled=None):
    """Returns {"status": ..., "rewrites": {...}}. Never raises for provider problems."""
    if not (config.llm_enabled() if enabled is None else enabled):
        return {"status": "disabled", "rewrites": {}}
    try:
        provider = provider_factory()
    except ProviderNotConfigured as e:
        log.warning("LLM explanations enabled but not configured (%s)", e)
        return {"status": "disabled", "rewrites": {}}
    if not cap.try_consume():
        log.info("LLM daily cap reached; template reasons used")
        return {"status": "cap", "rewrites": {}}
    try:
        text = provider.complete(SYSTEM, _user_message(req.stops))
    except ProviderTimeout:
        log.warning("LLM provider %s timed out", provider.name)
        return {"status": "timeout", "rewrites": {}}
    except ProviderError as e:
        log.warning("LLM provider %s failed (%s)", provider.name, e)
        return {"status": "error", "rewrites": {}}
    rewrites = _parse(text, {s.id for s in req.stops})
    if rewrites is None:
        log.warning("LLM provider %s answer was not the expected JSON", provider.name)
        return {"status": "rejected", "rewrites": {}}
    return {"status": "ok", "rewrites": rewrites}

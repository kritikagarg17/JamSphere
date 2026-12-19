"""Rewrite one Ask note in plainer words, with the same provider, switch, daily cap and timeout as explain.

Only the note's own text goes to the provider: the visitor's question never reaches this service, so it
cannot instruct the model. core-api checks the rewrite against the note (explain.check_rewrite) and shows
the plain note on any problem. Status codes are fixed words; provider errors are logged as short codes only.
"""
import logging

from explain import config
from explain.providers import ProviderError, ProviderNotConfigured, ProviderTimeout, make_provider
from usage import llm_calls

log = logging.getLogger("ai-service.chat")

MAX_REWRITE = 1000  # passed back as is up to this; core-api applies the real 400-character limit

SYSTEM = (
    "You rewrite one short note about Jamshedpur, India, for a visitor, in plain, warm English of at most "
    "350 characters. Use only what the note says. Keep every number, time, fee, distance and name exactly as "
    "written, or leave it out. Keep any warning, such as 'check before you go'. Add no facts, no places, no "
    "numbers, no prices, no links and no advice that is not in the note. Answer with the rewritten note only."
)


def _clean(text):
    text = (text or "").strip().strip('"').strip()
    return text[:MAX_REWRITE] or None


def rewrite(req, provider_factory=make_provider, cap=llm_calls, enabled=None):
    """Returns {"status": ..., "rewrite": str | None}. Never raises for provider problems."""
    if not (config.llm_enabled() if enabled is None else enabled):
        return {"status": "disabled", "rewrite": None}
    try:
        provider = provider_factory()
    except ProviderNotConfigured as e:
        log.warning("LLM chat wording enabled but not configured (%s)", e)
        return {"status": "disabled", "rewrite": None}
    if not cap.try_consume():
        log.info("LLM daily cap reached; plain note used")
        return {"status": "cap", "rewrite": None}
    try:
        text = provider.complete(SYSTEM, req.note)
    except ProviderTimeout:
        log.warning("LLM provider %s timed out", provider.name)
        return {"status": "timeout", "rewrite": None}
    except ProviderError as e:
        log.warning("LLM provider %s failed (%s)", provider.name, e)
        return {"status": "error", "rewrite": None}
    out = _clean(text)
    if out is None:
        return {"status": "rejected", "rewrite": None}
    return {"status": "ok", "rewrite": out}

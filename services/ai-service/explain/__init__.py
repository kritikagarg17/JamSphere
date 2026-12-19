"""Explain module: friendlier "Why this stop" wording from an LLM, off unless LLM_ENABLED is true.

Public interface: explain, ExplainRequest, ExplainResponse, Provider, CloudflareProvider, ProviderError,
ProviderTimeout, ProviderNotConfigured, make_provider, PROVIDERS, config.
"""
from . import config
from .providers import (PROVIDERS, CloudflareProvider, Provider, ProviderError, ProviderNotConfigured,
                        ProviderTimeout, make_provider)
from .schemas import ExplainRequest, ExplainResponse
from .service import SYSTEM, explain

__all__ = ["explain", "SYSTEM", "ExplainRequest", "ExplainResponse", "Provider", "CloudflareProvider",
           "ProviderError", "ProviderTimeout", "ProviderNotConfigured", "make_provider", "PROVIDERS", "config"]

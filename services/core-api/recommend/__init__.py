"""Recommend module: calls ai-service with a short timeout, falls back to the baseline ranker.

Public interface: recommend, config, warmup.wake.
"""
from . import config, warmup
from .client import recommend

__all__ = ["recommend", "config", "warmup"]

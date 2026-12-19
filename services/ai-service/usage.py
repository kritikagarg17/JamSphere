"""In-memory daily cap on paid LLM calls, shared by every ai-service feature that calls an LLM.

This is a SOFT guard. The count lives in this process only: a restart or a free-tier spin-down resets it
to zero, and several workers would each keep their own count. The real protection is the provider
account itself (Cloudflare Workers Free plan errors once its daily allocation is used, it never charges).
The day rolls over at UTC midnight, the same moment Cloudflare resets its free allocation.
"""
import os
import threading
from datetime import datetime, timezone

DEFAULT_DAILY_CAP = 15


def cap_from_env(raw=None):
    raw = os.getenv("LLM_DAILY_CAP", "") if raw is None else raw
    try:
        value = int(str(raw).strip())
    except ValueError:
        return DEFAULT_DAILY_CAP
    return max(0, value)


def utc_today():
    return datetime.now(timezone.utc).date()


class DailyCap:
    def __init__(self, limit=None, today=utc_today):
        self.limit = cap_from_env() if limit is None else limit
        self._today = today
        self._lock = threading.Lock()
        self._day = None
        self._used = 0

    def _roll(self):
        day = self._today()
        if day != self._day:
            self._day, self._used = day, 0

    def try_consume(self):
        """Count one call. False (and nothing counted) when today's cap is reached."""
        with self._lock:
            self._roll()
            if self._used >= self.limit:
                return False
            self._used += 1
            return True

    def used(self):
        with self._lock:
            self._roll()
            return self._used


# One counter for the whole process: "Why this stop" explanations and Ask chat wording share it.
llm_calls = DailyCap()

"""Wake a sleeping ai-service in the background so the next plan can use it.

Free hosts put idle services to sleep; the first request then takes about a minute. core-api never
waits for that: callers fire wake() and move on. One warm-up runs at a time, at most once per interval.
"""
import logging
import threading
import time

import requests

from . import config

log = logging.getLogger(__name__)

_lock = threading.Lock()
_in_flight = False
_last_started = float("-inf")


def _ping(base_url):
    global _in_flight
    try:
        requests.get(base_url.rstrip("/") + "/health", timeout=config.WARMUP_TIMEOUT_S)
    except requests.RequestException as e:
        log.info("ai-service warm-up did not answer: %s", type(e).__name__)
    finally:
        with _lock:
            _in_flight = False


def wake(base_url, now=time.monotonic):
    """Start a background GET /health on ai-service unless one is running or ran recently.

    Returns the started thread, or None when throttled. Never blocks and never raises.
    """
    global _in_flight, _last_started
    if not base_url:
        return None
    with _lock:
        t = now()
        if _in_flight or t - _last_started < config.WARMUP_INTERVAL_S:
            return None
        _in_flight, _last_started = True, t
    thread = threading.Thread(target=_ping, args=(base_url,), name="ai-warmup", daemon=True)
    thread.start()
    return thread


def reset():
    """For tests."""
    global _in_flight, _last_started
    with _lock:
        _in_flight, _last_started = False, float("-inf")

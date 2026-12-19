"""Per-IP rate limiting in memory, without a dependency.

Each client IP gets a token bucket per rule. Counts live in this worker process only: with several
workers or instances each keeps its own count, and a restart resets them (see docs/security.md).
The number of tracked IPs is capped, least recently seen first out, so memory stays bounded.

The client IP comes from X-Forwarded-For only for the hops we trust: TRUSTED_PROXY_HOPS=1 on Render
(its proxy appends the address it saw), 0 locally, where the header is ignored and the socket address
is used. Entries a client writes itself sit to the left of the trusted hops and are never read.
"""
import ipaddress
import math
import os
import threading
import time
from collections import OrderedDict

MAX_TRACKED_IPS = 10_000
MAX_FORWARDED_LEN = 1_000  # longer X-Forwarded-For headers are not parsed
EXEMPT_PATHS = ("/health",)  # exactly /health: Render's health check and the frontend's wake call


class Rule:
    def __init__(self, name, capacity, per_seconds):
        self.name, self.capacity, self.rate = name, capacity, capacity / per_seconds


# POST /api/itinerary runs the optimizer and may call ai-service: a tighter limit than reads.
# POST /api/parse-query takes free text from visitors: a tight limit, so it cannot be used to probe or flood.
# POST /api/ask takes free text too and may call the LLM: the tightest limit of all.
DEFAULT_RULES = (
    ("POST", "/api/itinerary", Rule("itinerary", 20, 60)),
    ("POST", "/api/parse-query", Rule("parse_query", 10, 60)),
    ("POST", "/api/ask", Rule("ask", 6, 60)),
    (None, "/", Rule("default", 120, 60)),
)


def trusted_hops(raw=None):
    raw = os.getenv("TRUSTED_PROXY_HOPS", "0") if raw is None else raw
    try:
        hops = int(str(raw).strip())
    except ValueError:
        raise ValueError("TRUSTED_PROXY_HOPS must be a whole number like 0 or 1") from None
    if not 0 <= hops <= 5:
        raise ValueError("TRUSTED_PROXY_HOPS must be between 0 and 5")
    return hops


def _valid_ip(value):
    try:
        return str(ipaddress.ip_address(value.strip()))
    except ValueError:
        return None


def client_ip(remote_addr, forwarded_for, hops):
    """The address the nearest trusted proxy saw, or the socket address when no proxy is trusted.

    With hops trusted proxies, each appended one entry, so the client is hops entries from the right.
    A missing, too long, too short or malformed header falls back to the socket address.
    """
    fallback = remote_addr or "unknown"
    if hops <= 0 or not forwarded_for or len(forwarded_for) > MAX_FORWARDED_LEN:
        return fallback
    parts = [p for p in forwarded_for.split(",")]
    if len(parts) < hops:
        return fallback
    return _valid_ip(parts[-hops]) or fallback


class RateLimiter:
    def __init__(self, rules=DEFAULT_RULES, max_ips=MAX_TRACKED_IPS, clock=time.monotonic):
        self.rules, self.max_ips, self.clock = rules, max_ips, clock
        self._buckets = OrderedDict()  # (rule name, ip) -> (tokens, last time)
        self._lock = threading.Lock()

    def rule_for(self, method, path):
        if path in EXEMPT_PATHS:  # /health/deps is limited: it calls ai-service
            return None
        for m, prefix, rule in self.rules:
            if (m is None or m == method) and path.startswith(prefix):
                return rule
        return None

    def hit(self, rule, ip):
        """Takes one token. Returns 0 when allowed, else the whole seconds until a token is back."""
        key, now = (rule.name, ip), self.clock()
        with self._lock:
            tokens, last = self._buckets.pop(key, (rule.capacity, now))
            tokens = min(rule.capacity, tokens + (now - last) * rule.rate)
            allowed = tokens >= 1
            if allowed:
                tokens -= 1
            self._buckets[key] = (tokens, now)
            while len(self._buckets) > self.max_ips:
                self._buckets.popitem(last=False)
        return 0 if allowed else max(1, math.ceil((1 - tokens) / rule.rate))

    def tracked(self):
        return len(self._buckets)


def init_rate_limit(app, limiter=None, hops=None):
    from flask import jsonify, request

    limiter = limiter or RateLimiter()
    hops = trusted_hops() if hops is None else hops
    app.config["RATE_LIMITER"] = limiter

    @app.before_request
    def _limit():
        if request.method == "OPTIONS":
            return None
        rule = limiter.rule_for(request.method, request.path)
        if rule is None:
            return None
        wait = limiter.hit(rule, client_ip(request.remote_addr, request.headers.get("X-Forwarded-For"), hops))
        if not wait:
            return None
        body = jsonify(error={"code": "rate_limited",
                              "message": f"Too many requests. Try again in {wait} seconds."})
        return body, 429, {"Retry-After": str(wait)}

    return limiter

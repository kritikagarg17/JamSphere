"""Per-IP rate limiting and a body size cap for ai-service, in memory, without a dependency.

The limiter core is the same as services/core-api/ratelimit.py; keep the two in step.

Each client IP gets a token bucket per rule. Counts live in this worker process only: with several
workers or instances each keeps its own count, and a restart resets them (see docs/security.md).
The number of tracked IPs is capped, least recently seen first out, so memory stays bounded.

The client IP comes from X-Forwarded-For only for the hops we trust: TRUSTED_PROXY_HOPS=1 on Render
(its proxy appends the address it saw), 0 locally, where the header is ignored and the socket address
is used. Entries a client writes itself sit to the left of the trusted hops and are never read.
"""
import ipaddress
import logging
import math
import os
import threading
import time
from collections import OrderedDict

log = logging.getLogger("ai-service.requests")

MAX_TRACKED_IPS = 10_000
MAX_FORWARDED_LEN = 1_000  # longer X-Forwarded-For headers are not parsed
EXEMPT_PATHS = ("/health",)  # exactly /health: Render's health check and core-api's wake call


class Rule:
    def __init__(self, name, capacity, per_seconds):
        self.name, self.capacity, self.rate = name, capacity, capacity / per_seconds


# core-api is the main caller, and all its traffic shares one address: the limit is wide, and when it is
# reached core-api falls back to its baseline ranking, so visitors still get a plan.
DEFAULT_RULES = (
    ("POST", "/recommend", Rule("recommend", 300, 60)),
    # One call per plan; the daily LLM cap (usage.py) limits paid calls, this limits request floods.
    ("POST", "/explain", Rule("explain", 120, 60)),
    # One call per Ask answer; core-api's own /api/ask limit is per visitor and much tighter.
    ("POST", "/chat/rewrite", Rule("chat_rewrite", 60, 60)),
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
        if path in EXEMPT_PATHS:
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


MAX_BODY_BYTES = 1024 * 1024  # 1000 candidates with descriptions fit well inside this


def _json(status, code, message, extra=()):
    import json
    body = json.dumps({"error": {"code": code, "message": message}}).encode()
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode()), *extra]
    return status, headers, body


def _safe_path(path):
    """The path for a log line: at most 200 characters, control characters replaced. Never the query string."""
    return "".join(c if c.isprintable() else "?" for c in path[:200])


class LimitMiddleware:
    """Pure ASGI: refuses too many requests per IP (429) and bodies over MAX_BODY_BYTES (413).

    It also adds X-Content-Type-Options: nosniff to every response and logs every 4xx and 5xx response
    (method, path, status): no query string, headers, body or client address.
    """

    def __init__(self, app, limiter=None, hops=None, max_body=MAX_BODY_BYTES):
        self.app, self.max_body = app, max_body
        self.limiter = limiter or RateLimiter()
        self.hops = trusted_hops() if hops is None else hops

    async def _send(self, send, status, headers, body):
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": body})

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        outer_send = send

        async def send(message):
            if message["type"] == "http.response.start":
                status = message["status"]
                message = {**message, "headers": [*message.get("headers", []), (b"x-content-type-options", b"nosniff")]}
                if status >= 400:
                    log.warning("%s %s %s", scope["method"], _safe_path(scope["path"]), status)
            await outer_send(message)

        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        rule = None if scope["method"] == "OPTIONS" else self.limiter.rule_for(scope["method"], scope["path"])
        if rule is not None:
            peer = (scope.get("client") or ("unknown", 0))[0]
            wait = self.limiter.hit(rule, client_ip(peer, headers.get("x-forwarded-for"), self.hops))
            if wait:
                return await self._send(send, *_json(429, "rate_limited", f"Too many requests. Try again in {wait} seconds.",
                                                     [(b"retry-after", str(wait).encode())]))
        too_big = _json(413, "body_too_large", f"Request body must be {self.max_body // 1024} KB or less")
        try:
            declared = int(headers.get("content-length", "0") or 0)
        except ValueError:
            declared = self.max_body + 1
        if declared > self.max_body:
            return await self._send(send, *too_big)

        # Read the body here, up to the cap, then hand it on: a chunked body cannot slip past the limit.
        chunks, size, more = [], 0, True
        while more:
            message = await receive()
            if message["type"] != "http.request":
                return  # client went away
            chunk = message.get("body", b"")
            size += len(chunk)
            if size > self.max_body:
                return await self._send(send, *too_big)
            chunks.append(chunk)
            more = message.get("more_body", False)
        body, sent = b"".join(chunks), False

        async def replay():
            nonlocal sent
            if sent:
                return await receive()
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}

        await self.app(scope, replay, send)

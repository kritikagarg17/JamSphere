"""Optional sentence embeddings for Ask, from Cloudflare Workers AI (@cf/baai/bge-m3), over its REST API.

Standard library only (urllib). Off unless EMBEDDINGS_ENABLED is true and both Cloudflare variables are set.
Nothing here logs or keeps a question, a token or a response body: an EmbedError carries only a short code
("http_429", "cf_5035", "timeout", ...), the HTTP status and Cloudflare's numeric error code.
"""
import json
import os
import threading
import urllib.error
import urllib.request
from datetime import datetime, timezone

MODEL = "@cf/baai/bge-m3"
URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{model}"
DEFAULT_DAILY_CAP = 500
MAX_RESPONSE = 20_000_000  # bytes; 100 vectors of 1024 floats fit easily


class EmbedError(Exception):
    """str() is a short code safe to log. status: HTTP status or None. cf_code: Cloudflare's error code or None."""

    def __init__(self, code, status=None, cf_code=None):
        super().__init__(code)
        self.code, self.status, self.cf_code = code, status, cf_code


def _flag(name, default=""):
    return os.getenv(name, default).strip().lower() in {"1", "true", "yes", "on"}


def embeddings_enabled():
    return _flag("EMBEDDINGS_ENABLED")


def credentials():
    """(account id, token) from the environment, or None when either is missing. Never logged."""
    account, token = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip(), os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
    return (account, token) if account and token else None


def cap_from_env(raw=None):
    raw = os.getenv("EMBED_DAILY_CAP", "") if raw is None else raw
    try:
        return max(0, int(str(raw).strip()))
    except ValueError:
        return DEFAULT_DAILY_CAP


def _utc_today():
    return datetime.now(timezone.utc).date()


class DailyCap:
    """One in-memory count of embedding calls for the whole process; resets at UTC midnight and on restart."""

    def __init__(self, limit=None, today=_utc_today):
        self.limit = cap_from_env() if limit is None else limit
        self._today, self._lock, self._day, self._used = today, threading.Lock(), None, 0

    def try_consume(self):
        with self._lock:
            day = self._today()
            if day != self._day:
                self._day, self._used = day, 0
            if self._used >= self.limit:
                return False
            self._used += 1
            return True

    def used(self):
        with self._lock:
            return self._used if self._day == self._today() else 0


embed_calls = DailyCap()


def _cf_code(raw):
    try:
        errors = json.loads(raw).get("errors") or []
        code = errors[0].get("code") if errors and isinstance(errors[0], dict) else None
        return code if isinstance(code, int) else None
    except (ValueError, AttributeError, TypeError):
        return None


def parse_vectors(raw, expected):
    """The vectors from a Workers AI embeddings response: result.data, one list of floats per input."""
    try:
        body = json.loads(raw)
    except ValueError:
        raise EmbedError("bad_json") from None
    result = body.get("result") if isinstance(body, dict) else None
    if not isinstance(body, dict) or body.get("success") is False or not isinstance(result, dict):
        raise EmbedError("unsuccessful", cf_code=_cf_code(raw))
    data = result.get("data")
    if (not isinstance(data, list) or len(data) != expected
            or not all(isinstance(v, list) and v and all(isinstance(x, (int, float)) for x in v) for v in data)):
        raise EmbedError("bad_shape")
    if len({len(v) for v in data}) != 1:
        raise EmbedError("bad_shape")
    return [[float(x) for x in v] for v in data]


class CloudflareEmbedder:
    """embed(texts) -> [[float]]; raises EmbedError. The token is sent in a header only, never logged."""

    def __init__(self, account_id, api_token, model=MODEL, opener=None):
        if not account_id or not api_token:
            raise EmbedError("missing_credentials")
        self._account, self._token, self.model = account_id, api_token, model
        self._open = opener or urllib.request.urlopen

    def __repr__(self):  # never show the token, even in a traceback
        return f"CloudflareEmbedder(model={self.model!r})"

    def embed(self, texts, timeout=3.0):
        req = urllib.request.Request(
            URL.format(account=self._account, model=self.model), data=json.dumps({"text": list(texts)}).encode(),
            method="POST", headers={"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"})
        try:
            with self._open(req, timeout=timeout) as resp:
                raw = resp.read(MAX_RESPONSE)
        except urllib.error.HTTPError as e:
            try:
                cf = _cf_code(e.read(20_000))
            except Exception:  # noqa: BLE001 - only the code is wanted
                cf = None
            raise EmbedError(f"http_{e.code}", status=e.code, cf_code=cf) from None
        except TimeoutError:
            raise EmbedError("timeout") from None
        except urllib.error.URLError as e:
            if isinstance(e.reason, TimeoutError):
                raise EmbedError("timeout") from None
            raise EmbedError("connection_error") from None
        except OSError:
            raise EmbedError("connection_error") from None
        return parse_vectors(raw, len(texts))


def make_embedder():
    """The configured embedder, or None when embeddings are off or a Cloudflare variable is missing."""
    if not embeddings_enabled():
        return None
    creds = credentials()
    return CloudflareEmbedder(*creds) if creds else None

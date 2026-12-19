"""LLM providers behind one small interface, so another (for example Groq) is one class away.

A provider takes a system and a user message and returns the model's text, or raises ProviderTimeout or
ProviderError. Error messages carry only a short code, never a response body, header or key.
"""
import json
import logging
import os
import socket
import urllib.error
import urllib.request

from . import config

log = logging.getLogger("ai-service.explain")


class ProviderError(Exception):
    """The provider failed. str() is a short code safe to log (for example http_429), nothing more."""


class ProviderTimeout(ProviderError):
    pass


class ProviderNotConfigured(ProviderError):
    pass


class Provider:
    name = "base"

    def complete(self, system, user):  # pragma: no cover - interface
        raise NotImplementedError


class CloudflareProvider(Provider):
    """Cloudflare Workers AI over its REST API, with the standard library (no SDK dependency)."""
    name = "cloudflare"
    URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/{model}"

    def __init__(self, account_id, api_token, model=None, timeout=config.PROVIDER_TIMEOUT_S, opener=None):
        if not account_id or not api_token:
            raise ProviderNotConfigured("missing_credentials")
        self._account, self._token = account_id, api_token
        self.model = model or config.DEFAULT_CLOUDFLARE_MODEL
        self.timeout = timeout
        self._open = opener or urllib.request.urlopen

    @classmethod
    def from_env(cls):
        return cls(os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip(), os.getenv("CLOUDFLARE_API_TOKEN", "").strip(),
                   os.getenv("LLM_MODEL", "").strip() or None)

    def complete(self, system, user):
        body = json.dumps({"messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
                           "max_tokens": 900, "temperature": 0.3}).encode()
        req = urllib.request.Request(self.URL.format(account=self._account, model=self.model), data=body,
                                     method="POST", headers={"Authorization": f"Bearer {self._token}",
                                                             "Content-Type": "application/json"})
        try:
            with self._open(req, timeout=self.timeout) as resp:
                raw = resp.read(200_000)
        except urllib.error.HTTPError as e:
            raise ProviderError(f"http_{e.code}") from None
        except (TimeoutError, socket.timeout):
            raise ProviderTimeout("timeout") from None
        except urllib.error.URLError as e:
            if isinstance(e.reason, (TimeoutError, socket.timeout)):
                raise ProviderTimeout("timeout") from None
            raise ProviderError("connection_error") from None
        except OSError:
            raise ProviderError("connection_error") from None
        return _cloudflare_text(raw)


def _cloudflare_text(raw):
    """The model's text from a Workers AI response: result.response, or an OpenAI-style choices list."""
    try:
        body = json.loads(raw)
    except ValueError:
        raise ProviderError("bad_json") from None
    if not isinstance(body, dict) or body.get("success") is False or not isinstance(body.get("result"), dict):
        raise ProviderError("unsuccessful")
    result = body["result"]
    text = result.get("response")
    if text is None and isinstance(result.get("choices"), list) and result["choices"]:
        text = (result["choices"][0].get("message") or {}).get("content")
    if isinstance(text, (dict, list)):  # some models return already-parsed JSON
        text = json.dumps(text)
    if not isinstance(text, str):
        raise ProviderError("no_text")
    return text


PROVIDERS = {"cloudflare": CloudflareProvider}


def make_provider(name=None):
    """The configured provider. Raises ProviderNotConfigured for an unknown name or missing keys."""
    name = name or config.provider_name()
    cls = PROVIDERS.get(name)
    if cls is None:
        raise ProviderNotConfigured("unknown_provider")
    return cls.from_env()

"""Optional AI wording of the top note's short answer, off unless LLM_ENABLED is true.

Only the shown sentences of the note go to ai-service (/chat/rewrite): never the visitor's question, so nothing a
visitor types can instruct the model. The rewrite is shown only if explain.check_rewrite finds nothing added to
those sentences; on any problem (disabled, cap, timeout, error, rejected) the plain sentences are shown.
"""
import logging
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

import requests

from explain import check_rewrite
from explain import config as explain_config
from recommend import config as recommend_config

from . import config

log = logging.getLogger(__name__)
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="chat-rewrite")
_STATUSES = {"disabled", "cap", "timeout", "rejected"}


class AiServiceRewriteTransport:
    """POSTs to ai-service /chat/rewrite. Returns the parsed body; raises on any HTTP or network problem."""

    def __init__(self, base_url):
        self.url = (base_url or "").rstrip("/") + config.REWRITE_PATH

    def __call__(self, payload, timeout):
        token = recommend_config.service_token()
        headers = {recommend_config.TOKEN_HEADER: token} if token else {}
        resp = requests.post(self.url, json=payload, headers=headers, timeout=timeout)
        if resp.status_code != 200:
            raise RuntimeError(f"http_{resp.status_code}")
        return resp.json()


class NoteRewriter:
    def __init__(self, transport, timeout=None):
        self.transport = transport
        self.timeout = config.REWRITE_TIMEOUT_S if timeout is None else timeout

    def rewrite(self, note, text=None):
        """(rewrite, None) for a checked rewrite of text (the shown sentences; the whole note by default),
        else (None, fallback code)."""
        text = note.text if text is None else text
        future = _pool.submit(self.transport, {"id": note.id, "note": text}, self.timeout)
        try:
            body = future.result(timeout=self.timeout)
        except FutureTimeout:
            future.cancel()
            return None, "timeout"
        except requests.Timeout:
            return None, "timeout"
        except Exception as e:  # noqa: BLE001 - any failure means the plain note is shown
            log.warning("chat rewrite call failed (%s)", type(e).__name__)
            return None, "error"
        if not isinstance(body, dict):
            return None, "error"
        status = body.get("status")
        if status != "ok":
            return None, status if status in _STATUSES else "error"
        problem = check_rewrite(body.get("rewrite"), text, config.REWRITE_MAX)
        if problem:
            log.info("chat rewrite for %s rejected (%s)", note.id, problem)
            return None, "rejected"
        return body["rewrite"].strip(), None


class DisabledRewriter:
    def rewrite(self, note, text=None):
        return None, "disabled"


def make_rewriter(ai_url):
    return NoteRewriter(AiServiceRewriteTransport(ai_url)) if explain_config.llm_enabled() else DisabledRewriter()

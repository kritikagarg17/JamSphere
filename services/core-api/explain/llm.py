"""LlmExplainer: asks ai-service for friendlier wording of the template reasons, one call per plan.

Off unless LLM_ENABLED is true. Each rewrite is checked against the stop's data (validate.check); a
rejected one keeps its template text. Timeout (3 s total), error, cap or disabled: every stop keeps its
template text and the response carries only a short fallback code.
"""
import logging
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout

import requests

from recommend import config as recommend_config

from . import config
from .template import TemplateExplainer
from .types import Explanations, PlanContext
from .validate import check

log = logging.getLogger(__name__)
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="explain")
_STATUS_TO_CODE = {"disabled": "disabled", "cap": "cap", "timeout": "timeout", "rejected": "rejected"}


class AiServiceTransport:
    """POSTs to ai-service /explain. Returns the parsed body; raises on any HTTP or network problem."""

    def __init__(self, base_url):
        self.url = (base_url or "").rstrip("/") + config.EXPLAIN_PATH

    def __call__(self, payload, timeout):
        token = recommend_config.service_token()
        headers = {recommend_config.TOKEN_HEADER: token} if token else {}
        resp = requests.post(self.url, json=payload, headers=headers, timeout=timeout)
        if resp.status_code != 200:
            raise RuntimeError(f"http_{resp.status_code}")
        return resp.json()


class LlmExplainer:
    def __init__(self, transport, timeout=None, base=None):
        self.transport = transport
        self.timeout = config.EXPLAIN_TIMEOUT_S if timeout is None else timeout
        self.base = base or TemplateExplainer(fallback=None)

    def _call(self, payload):
        """The ai-service answer within the hard total timeout, or a fallback code."""
        future = _pool.submit(self.transport, payload, self.timeout)
        try:
            body = future.result(timeout=self.timeout)
        except FutureTimeout:
            future.cancel()
            return None, "timeout"
        except requests.Timeout:
            return None, "timeout"
        except Exception as e:  # noqa: BLE001 - any failure means the template is shown
            log.warning("explain call failed (%s)", type(e).__name__)
            return None, "error"
        if not isinstance(body, dict) or not isinstance(body.get("rewrites", {}), dict):
            return None, "error"
        status = body.get("status")
        if status != "ok":
            return None, _STATUS_TO_CODE.get(status, "error")
        return body.get("rewrites") or {}, None

    def explain(self, ctx: PlanContext) -> Explanations:
        out = self.base.explain(ctx)
        if not out.reasons:
            return out
        if ctx.ai_down:  # ranking already found ai-service asleep or down: do not wait again
            return Explanations(out.reasons, ctx.ai_down)
        stops = {s["id"]: s for s in ctx.stops if s.get("id") in out.reasons}
        payload = {"stops": [{"id": i, "name": (stops[i].get("name") or "")[:200], "note": r["text"]}
                             for i, r in out.reasons.items()]}
        rewrites, code = self._call(payload)
        if rewrites is None:
            return Explanations(out.reasons, code)
        plan_names = [s.get("name") or "" for s in ctx.stops] + [s.get("zone") or "" for s in ctx.stops] \
            + [ctx.start_zone]
        all_names = [p.get("name") or "" for p in ctx.places.values()]
        rejected = 0
        reasons = {}
        for pid, r in out.reasons.items():
            text = rewrites.get(pid)
            problem = check(text, r["text"], stops[pid], plan_names, all_names) if text is not None else "missing"
            if problem is None:
                reasons[pid] = {"text": text.strip(), "source": "ai"}
            else:
                rejected += 1
                log.info("AI reason for %s rejected (%s)", pid, problem)
                reasons[pid] = r
        return Explanations(reasons, "rejected" if rejected else None)


def make_explainer(ai_url):
    """LlmExplainer when LLM_ENABLED is true, else the template with fallback code "disabled"."""
    if config.llm_enabled():
        return LlmExplainer(AiServiceTransport(ai_url))
    return TemplateExplainer(fallback="disabled")

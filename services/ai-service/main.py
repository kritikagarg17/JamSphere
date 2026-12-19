import hmac
import logging
import os

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from ratelimit import LimitMiddleware
from explain import ExplainRequest, ExplainResponse
from explain import explain as explain_stops
from explain import config as explain_config
from recommender import RecommendRequest, RecommendResponse, rank
from chat import RewriteRequest, RewriteResponse
from chat import rewrite as rewrite_note

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("ai-service")

def docs_settings(flag=None):
    """FastAPI's /docs, /redoc and /openapi.json: off unless ENABLE_API_DOCS=1 (local development only)."""
    flag = os.getenv("ENABLE_API_DOCS", "") if flag is None else flag
    if flag.strip() == "1":
        return {}
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


def token_ok(sent):
    """True when the request carries AI_SERVICE_TOKEN. With no token configured, nothing is accepted."""
    expected = os.getenv("AI_SERVICE_TOKEN", "")
    if not expected or not sent:
        return False
    return hmac.compare_digest(sent.encode("utf-8"), expected.encode("utf-8"))


class TokenMiddleware:
    """Refuses requests to PROTECTED paths without the service token (401), before the body is parsed."""
    PROTECTED = ("/recommend", "/explain", "/chat/rewrite")

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"] in self.PROTECTED and scope["method"] != "OPTIONS":
            sent = next((v.decode("latin-1") for k, v in scope.get("headers", []) if k == b"x-service-token"), "")
            if not token_ok(sent):
                body = b'{"error": {"code": "unauthorized", "message": "Missing or wrong service token"}}'
                await send({"type": "http.response.start", "status": 401, "headers": [
                    (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]})
                return await send({"type": "http.response.body", "body": body})
        return await self.app(scope, receive, send)


if explain_config.llm_enabled():
    log.info("LLM explanations on (provider %s)", explain_config.provider_name())
if not os.getenv("AI_SERVICE_TOKEN"):
    log.warning("AI_SERVICE_TOKEN is not set: /recommend refuses every request")

app = FastAPI(title="JamSphere AI service", **docs_settings())
app.add_middleware(TokenMiddleware)  # inner: runs after the rate limit and body cap
app.add_middleware(LimitMiddleware)


def _error(status, code, message):
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


@app.exception_handler(RequestValidationError)
async def invalid_body(request: Request, exc: RequestValidationError):
    # Field paths only: never the submitted values or pydantic's internals.
    fields = sorted({".".join(str(p) for p in e.get("loc", ())[1:]) or "body" for e in exc.errors()})[:5]
    return _error(422, "invalid_body", "Invalid request: check " + ", ".join(f[:60] for f in fields))


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "error")
    return _error(exc.status_code, code, str(exc.detail)[:200])


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("Unhandled error")
    return _error(500, "internal_error", "Something went wrong")


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service"}


@app.post("/recommend", response_model=RecommendResponse)
def recommend(req: RecommendRequest):
    """Rank the given candidates. Stateless: reads no database or files. Only core-api may call it (TokenMiddleware)."""
    return {"results": rank(req)}


@app.post("/explain", response_model=ExplainResponse)
def explain(req: ExplainRequest):
    """Friendlier wording for template reasons, one LLM call per plan. Only core-api may call it."""
    return explain_stops(req)


@app.post("/chat/rewrite", response_model=RewriteResponse)
def chat_rewrite(req: RewriteRequest):
    """Plainer wording of one Ask note (never the visitor's question). Only core-api may call it."""
    return rewrite_note(req)

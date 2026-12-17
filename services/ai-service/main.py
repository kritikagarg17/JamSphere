import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from ratelimit import LimitMiddleware
from recommender import RecommendRequest, RecommendResponse, rank

log = logging.getLogger("ai-service")

app = FastAPI(title="JamSphere AI service")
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
    """Rank the given candidates. Stateless: reads no database or files."""
    return {"results": rank(req)}

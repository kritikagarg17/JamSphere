from fastapi import FastAPI

from recommender import RecommendRequest, RecommendResponse, rank

app = FastAPI(title="JamSphere AI service")


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service"}


@app.post("/recommend", response_model=RecommendResponse)
def recommend(req: RecommendRequest):
    """Rank the given candidates. Stateless: reads no database or files."""
    return {"results": rank(req)}

from fastapi import FastAPI

app = FastAPI(title="JamSphere AI service")


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-service"}

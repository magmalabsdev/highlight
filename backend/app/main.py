"""FastAPI entrypoint for the audio/video empty-region analyzer."""
from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .routes import analyze, media

app = FastAPI(title="AV Empty-Region Analyzer")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(media.router, prefix="/api")
app.include_router(analyze.router, prefix="/api")


@app.get("/api/health")
def health():
    return {"ok": True}

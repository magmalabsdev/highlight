"""Analysis job kickoff + progress (SSE stream and poll fallback)."""
from __future__ import annotations

import asyncio
import json
import threading

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from .. import storage
from ..analysis import audio as audio_mod
from ..analysis import video as video_mod
from ..analysis.types import Settings

router = APIRouter()


class AnalyzeRequest(BaseModel):
    media_id: str
    kind: str  # "video" | "audio"
    settings: Settings = Settings()


def _run_job(job: storage.Job, path: str, kind: str, duration: float, settings: Settings):
    def progress(p: float, stage: str):
        job.progress = max(0.0, min(1.0, p))
        job.stage = stage

    try:
        if kind == "video":
            result = video_mod.analyze_video(path, settings, duration, progress)
        else:
            result = audio_mod.analyze_audio(path, settings, progress)
        job.segments = result.segments
        job.baseline_db = result.baseline_db
        job.progress = 1.0
        job.stage = "done"
        job.status = "done"
    except Exception as e:  # noqa: BLE001
        job.status = "error"
        job.error = str(e)


@router.post("/analyze")
def analyze(req: AnalyzeRequest):
    media = storage.get_media(req.media_id)
    if not media:
        raise HTTPException(404, "media not found")
    if req.kind == "video" and not media.has_video:
        raise HTTPException(400, "media has no video stream")
    if req.kind == "audio" and not media.has_audio:
        raise HTTPException(400, "media has no audio stream")

    job = storage.create_job(req.media_id, req.kind)
    thread = threading.Thread(
        target=_run_job,
        args=(job, media.path, req.kind, media.duration, req.settings),
        daemon=True,
    )
    thread.start()
    return {"job_id": job.id}


def _job_payload(job: storage.Job) -> dict:
    return {
        "job_id": job.id,
        "status": job.status,
        "progress": job.progress,
        "stage": job.stage,
        "error": job.error,
        "kind": job.kind,
        "baseline_db": job.baseline_db,
        "segments": [s.model_dump() for s in job.segments] if job.status == "done" else [],
    }


@router.get("/jobs/{job_id}")
def job_status(job_id: str):
    job = storage.get_job(job_id)
    if not job:
        raise HTTPException(404, "job not found")
    return _job_payload(job)


@router.get("/jobs/{job_id}/events")
async def job_events(job_id: str):
    job = storage.get_job(job_id)
    if not job:
        raise HTTPException(404, "job not found")

    async def event_stream():
        last = None
        while True:
            snapshot = (round(job.progress, 3), job.stage, job.status)
            if snapshot != last:
                yield f"data: {json.dumps(_job_payload(job))}\n\n"
                last = snapshot
            if job.status in ("done", "error"):
                break
            await asyncio.sleep(0.15)

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )

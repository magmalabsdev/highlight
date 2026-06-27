"""Media upload, range-streaming, and per-instant frame/spectrum endpoints."""
from __future__ import annotations

import mimetypes
import os

from fastapi import APIRouter, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse

from .. import ffprobe, storage
from ..analysis import audio as audio_mod
from ..analysis import video as video_mod
from ..analysis.types import Settings

router = APIRouter()


@router.post("/uploads")
async def upload(file: UploadFile):
    data = await file.read()
    name = file.filename or "upload"
    # ffprobe needs a real file on disk; persist first, then probe.
    media = storage.add_media(name, data, ffprobe.ProbeResult(0, False, False, 0, 0, 0))
    try:
        result = ffprobe.probe(media.path)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"could not probe media: {e}")
    media.duration = result.duration
    media.has_video = result.has_video
    media.has_audio = result.has_audio
    media.fps = result.fps
    media.width = result.width
    media.height = result.height
    return {
        "media_id": media.id,
        "name": media.name,
        "duration": media.duration,
        "has_video": media.has_video,
        "has_audio": media.has_audio,
        "fps": media.fps,
        "width": media.width,
        "height": media.height,
    }


def _content_type(path: str) -> str:
    ctype, _ = mimetypes.guess_type(path)
    return ctype or "application/octet-stream"


@router.get("/media/{media_id}/stream")
def stream(media_id: str, request: Request):
    """Serve the original file with HTTP Range support so <video>/<audio> can
    seek. Returns 206 Partial Content when a Range header is present."""
    media = storage.get_media(media_id)
    if not media:
        raise HTTPException(404, "media not found")
    path = media.path
    file_size = os.path.getsize(path)
    ctype = _content_type(path)

    range_header = request.headers.get("range")
    if range_header is None:
        return FileResponse(path, media_type=ctype, headers={"Accept-Ranges": "bytes"})

    try:
        units, _, rng = range_header.partition("=")
        if units.strip() != "bytes":
            raise ValueError
        start_s, _, end_s = rng.partition("-")
        start = int(start_s) if start_s else 0
        end = int(end_s) if end_s else file_size - 1
    except ValueError:
        raise HTTPException(416, "invalid range")
    end = min(end, file_size - 1)
    if start > end:
        raise HTTPException(416, "range not satisfiable")
    length = end - start + 1

    def iterfile():
        with open(path, "rb") as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(1024 * 1024, remaining))
                if not chunk:
                    break
                remaining -= len(chunk)
                yield chunk

    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
    }
    return StreamingResponse(iterfile(), status_code=206, media_type=ctype, headers=headers)


@router.get("/media/{media_id}/frame")
def frame(media_id: str, t: float = Query(0.0), diff: bool = Query(False),
          frame_interval_s: float = Query(1.0)):
    media = storage.get_media(media_id)
    if not media:
        raise HTTPException(404, "media not found")
    if not media.has_video:
        raise HTTPException(400, "media has no video stream")
    try:
        if diff:
            img = video_mod.diff_heatmap_jpeg(
                media.path, t, Settings(frame_interval_s=frame_interval_s)
            )
        else:
            img = video_mod.frame_jpeg(media.path, t)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(404, f"could not render frame: {e}")
    return Response(content=img, media_type="image/jpeg")


@router.get("/media/{media_id}/spectrum")
def spectrum(media_id: str, t: float = Query(0.0),
             audio_window_ms: float = Query(250.0),
             baseline_percentile: float = Query(15.0)):
    media = storage.get_media(media_id)
    if not media:
        raise HTTPException(404, "media not found")
    if not media.has_audio:
        raise HTTPException(400, "media has no audio stream")
    settings = Settings(audio_window_ms=audio_window_ms, baseline_percentile=baseline_percentile)
    try:
        return audio_mod.spectrum_at(media.path, t, settings)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(500, f"spectrum failed: {e}")

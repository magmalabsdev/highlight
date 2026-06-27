"""In-memory registries for uploaded media and analysis jobs.

This is intentionally simple (single-process, ephemeral). Files live in a
working directory under the system temp dir for the life of the server.
"""
from __future__ import annotations

import tempfile
import threading
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from .analysis.types import Segment

WORK_DIR = Path(tempfile.gettempdir()) / "av-empty-analyzer"
WORK_DIR.mkdir(parents=True, exist_ok=True)


@dataclass
class Media:
    id: str
    name: str
    path: str
    duration: float
    has_video: bool
    has_audio: bool
    fps: float
    width: int
    height: int


@dataclass
class Job:
    id: str
    media_id: str
    kind: str
    status: str = "running"  # running | done | error
    progress: float = 0.0
    stage: str = "queued"
    error: Optional[str] = None
    segments: list[Segment] = field(default_factory=list)
    baseline_db: Optional[float] = None


_media: dict[str, Media] = {}
_jobs: dict[str, Job] = {}
_lock = threading.Lock()


def new_id() -> str:
    return uuid.uuid4().hex[:12]


def add_media(name: str, data: bytes, probe) -> Media:
    mid = new_id()
    suffix = Path(name).suffix
    path = WORK_DIR / f"{mid}{suffix}"
    path.write_bytes(data)
    m = Media(
        id=mid, name=name, path=str(path), duration=probe.duration,
        has_video=probe.has_video, has_audio=probe.has_audio,
        fps=probe.fps, width=probe.width, height=probe.height,
    )
    with _lock:
        _media[mid] = m
    return m


def get_media(mid: str) -> Optional[Media]:
    with _lock:
        return _media.get(mid)


def create_job(media_id: str, kind: str) -> Job:
    jid = new_id()
    job = Job(id=jid, media_id=media_id, kind=kind)
    with _lock:
        _jobs[jid] = job
    return job


def get_job(jid: str) -> Optional[Job]:
    with _lock:
        return _jobs.get(jid)

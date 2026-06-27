"""Thin ffprobe wrapper to learn what streams a media file contains."""
from __future__ import annotations

import json
import subprocess
from dataclasses import dataclass


@dataclass
class ProbeResult:
    duration: float
    has_video: bool
    has_audio: bool
    fps: float
    width: int
    height: int


def _parse_fps(rate: str) -> float:
    try:
        if "/" in rate:
            num, den = rate.split("/")
            den_f = float(den)
            return float(num) / den_f if den_f else 0.0
        return float(rate)
    except (ValueError, ZeroDivisionError):
        return 0.0


def probe(path: str) -> ProbeResult:
    cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json",
        "-show_format", "-show_streams", path,
    ]
    out = subprocess.run(cmd, capture_output=True, text=True, check=True)
    data = json.loads(out.stdout or "{}")

    duration = 0.0
    fmt = data.get("format", {})
    if fmt.get("duration"):
        duration = float(fmt["duration"])

    has_video = has_audio = False
    fps = 0.0
    width = height = 0
    for s in data.get("streams", []):
        codec_type = s.get("codec_type")
        if codec_type == "video":
            # Skip cover-art / attached pictures.
            if s.get("disposition", {}).get("attached_pic"):
                continue
            has_video = True
            fps = fps or _parse_fps(s.get("avg_frame_rate") or s.get("r_frame_rate") or "0")
            width = width or int(s.get("width", 0) or 0)
            height = height or int(s.get("height", 0) or 0)
        elif codec_type == "audio":
            has_audio = True
        if not duration and s.get("duration"):
            try:
                duration = float(s["duration"])
            except ValueError:
                pass

    return ProbeResult(
        duration=duration, has_video=has_video, has_audio=has_audio,
        fps=fps, width=width, height=height,
    )

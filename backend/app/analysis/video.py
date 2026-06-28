"""Video activity analysis.

Decodes ONLY keyframes (ffmpeg -skip_frame nokey) in a single streaming pass and
measures how much changes between consecutive sampled frames. A static scene is
"idle/empty"; lots of changed pixels is "active". Keyframe sampling is near-
instant even for hour-long videos; the configured ``frame_interval_s`` acts as a
minimum spacing. Also renders per-instant frame and diff-heatmap images for the
center panel via fast ffmpeg input seeking.
"""
from __future__ import annotations

import base64
import re
import subprocess
from typing import Callable, Optional

import cv2
import numpy as np

from .classify import classify, clamp01, confidence_from
from .types import Segment, Settings, TrackAnalysis

_W, _H = 320, 180          # downscale for diffing
_FRAME_BYTES = _W * _H     # gray = 1 byte/pixel
_PTS_RE = re.compile(rb"pts_time:([0-9]+\.?[0-9]*)")


def _decode_mask(s: Optional[str]) -> Optional[np.ndarray]:
    """Decode a base64 PNG exclusion mask into a (H, W) bool array where True =
    excluded. Painted pixels are identified by their alpha channel."""
    if not s:
        return None
    if "," in s:  # strip a data-URL prefix if present
        s = s.split(",", 1)[1]
    try:
        raw = base64.b64decode(s)
    except (ValueError, base64.binascii.Error):
        return None
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_UNCHANGED)
    if img is None:
        return None
    if img.ndim == 3 and img.shape[2] == 4:
        chan = img[:, :, 3]            # alpha = painted region
    elif img.ndim == 3:
        chan = img.max(axis=2)         # no alpha: any non-black pixel
    else:
        chan = img
    if chan.shape != (_H, _W):
        chan = cv2.resize(chan, (_W, _H), interpolation=cv2.INTER_NEAREST)
    excluded = chan > 127
    return excluded if excluded.any() else None


def analyze_video(
    path: str,
    settings: Settings,
    duration: Optional[float] = None,
    progress_cb: Optional[Callable[[float, str], None]] = None,
) -> TrackAnalysis:
    interval = settings.frame_interval_s
    dur = float(duration or 0.0)

    # Region mask (True = excluded). The changed-pixel fraction is measured over
    # only the remaining (included) pixels.
    excluded = _decode_mask(settings.exclude_mask)
    included = None if excluded is None else ~excluded
    inc_count = int(included.sum()) if included is not None else _FRAME_BYTES

    if progress_cb:
        progress_cb(0.1, "decoding keyframes")

    # Decode ONLY keyframes in one pass:
    #   -skip_frame nokey : decoder skips non-key frames
    #   -vsync 0          : pass through only the real (key) frames (no dup/fill)
    #   -loglevel info    : required so showinfo prints (it logs at info level)
    # showinfo (stderr) emits one pts_time per output frame, same order as the raw
    # frames on stdout. communicate() drains both pipes concurrently (no deadlock).
    cmd = [
        "ffmpeg", "-loglevel", "info", "-skip_frame", "nokey", "-i", path,
        "-an", "-vsync", "0", "-vf", f"scale={_W}:{_H},format=gray,showinfo",
        "-f", "rawvideo", "-",
    ]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    out, err = proc.communicate()

    nframes = len(out) // _FRAME_BYTES
    pts_times = [float(m) for m in _PTS_RE.findall(err)]
    t0 = pts_times[0] if pts_times else 0.0

    if progress_cb:
        progress_cb(0.5, "comparing frames")

    segments: list[Segment] = []
    prev: Optional[np.ndarray] = None
    prev_t = 0.0
    for i in range(nframes):
        frame = np.frombuffer(out, dtype=np.uint8, count=_FRAME_BYTES,
                              offset=i * _FRAME_BYTES).reshape(_H, _W)
        t = (pts_times[i] - t0) if i < len(pts_times) else (prev_t + interval)

        if prev is None:
            prev, prev_t = frame, t
            continue
        # Respect the minimum spacing (skip keyframes closer than the interval).
        if t - prev_t < interval:
            continue

        d = cv2.absdiff(frame, prev)
        dd = d > settings.pixel_threshold
        if included is None:
            changed_fraction = float(dd.mean())
        elif inc_count > 0:
            changed_fraction = float(np.count_nonzero(dd & included)) / inc_count
        else:  # whole frame excluded -> nothing to measure
            changed_fraction = 0.0
        score = clamp01(changed_fraction / settings.active_fraction_ref)
        conf = confidence_from(score, 1.0)
        segments.append(
            Segment(
                start=prev_t, end=t, score=score, confidence=conf,
                tag=classify(score, conf), changed_fraction=changed_fraction,
            )
        )
        prev, prev_t = frame, t
        if progress_cb and nframes:
            progress_cb(0.5 + 0.5 * (i / nframes), "comparing frames")

    if dur <= 0:
        dur = max((s.end for s in segments), default=prev_t)
    # Extend the final segment to the end of the media.
    if segments and segments[-1].end < dur:
        segments[-1].end = dur
    # Fallback: couldn't measure change (single/zero keyframes).
    if not segments:
        segments.append(
            Segment(start=0.0, end=max(dur, interval), score=0.0,
                    confidence=0.1, tag="uncertain", changed_fraction=0.0)
        )

    if progress_cb:
        progress_cb(1.0, "done")
    return TrackAnalysis(media_id=path, kind="video", duration=dur, segments=segments)


def _extract_gray(path: str, t: float) -> Optional[np.ndarray]:
    """One small grayscale frame at ``t`` via fast ffmpeg input seeking."""
    cmd = [
        "ffmpeg", "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", path,
        "-frames:v", "1", "-an", "-vf", f"scale={_W}:{_H},format=gray",
        "-f", "rawvideo", "-",
    ]
    out = subprocess.run(cmd, capture_output=True).stdout
    if len(out) < _FRAME_BYTES:
        return None
    return np.frombuffer(out[:_FRAME_BYTES], dtype=np.uint8).reshape(_H, _W)


def frame_jpeg(path: str, t: float, width: int = 480) -> bytes:
    """Full sampled frame at ``t`` as JPEG (fast ffmpeg input seek)."""
    cmd = [
        "ffmpeg", "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", path,
        "-frames:v", "1", "-an", "-vf", f"scale={width}:-2",
        "-f", "image2", "-c:v", "mjpeg", "-q:v", "4", "-",
    ]
    out = subprocess.run(cmd, capture_output=True).stdout
    if not out:
        raise RuntimeError("no frame")
    return out


def diff_heatmap_jpeg(path: str, t: float, settings: Settings, width: int = 480) -> bytes:
    """Color heatmap of what changed between the previous sample and ``t``."""
    prev_t = max(0.0, t - settings.frame_interval_s)
    a = _extract_gray(path, prev_t)
    b = _extract_gray(path, t)
    if a is None or b is None:
        raise RuntimeError("no frame")
    d = cv2.absdiff(b, a)
    heat = cv2.applyColorMap(d, cv2.COLORMAP_TURBO)
    if width > _W:
        heat = cv2.resize(heat, (width, int(_H * width / _W)), interpolation=cv2.INTER_NEAREST)
    ok, buf = cv2.imencode(".jpg", heat, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return buf.tobytes()

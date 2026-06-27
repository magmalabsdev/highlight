"""Audio activity analysis.

Estimates a background-noise floor for the whole file, then measures how far
each window deviates above it. Quiet windows near the floor are "idle/empty";
windows well above it are "active". Also exposes a per-instant spectrum view
(current vs. background-noise profile vs. their difference) for the center
panel.
"""
from __future__ import annotations

import subprocess
import threading
from typing import Callable, Optional

import librosa
import numpy as np

from .classify import classify, clamp01, confidence_from
from .types import Segment, Settings, TrackAnalysis

# Decode everything to mono float32 PCM at this rate via ffmpeg. Reliable across
# containers/codecs (incl. AAC inside mp4) and fast — avoids librosa's fragile
# audioread fallback. 22.05 kHz is plenty for activity/noise-floor analysis.
_TARGET_SR = 22050

# Small decoded-audio cache so timeline scrubbing doesn't re-decode every call.
_CACHE: dict[str, tuple[np.ndarray, int]] = {}
_CACHE_ORDER: list[str] = []
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 3  # ~300 MB per hour-long mono file; keep memory bounded

# Cached background-noise spectrum per (path, win, percentile). Computing it from
# the whole file on every scrub is O(duration) and unusable for long media, so we
# compute a bounded estimate once and reuse it.
_BASELINE_CACHE: dict[tuple, np.ndarray] = {}
_BASELINE_ORDER: list[tuple] = []
_BASELINE_MAX = 8
_BASELINE_SAMPLES = 2000  # max windows sampled across the file for the estimate

_EPS = 1e-10


def _load(path: str) -> tuple[np.ndarray, int]:
    with _CACHE_LOCK:
        if path in _CACHE:
            return _CACHE[path]
    cmd = [
        "ffmpeg", "-v", "quiet", "-i", path,
        "-ac", "1", "-ar", str(_TARGET_SR), "-f", "f32le", "-",
    ]
    proc = subprocess.run(cmd, capture_output=True)
    y = np.frombuffer(proc.stdout, dtype=np.float32).copy()
    sr = _TARGET_SR
    with _CACHE_LOCK:
        _CACHE[path] = (y, sr)
        _CACHE_ORDER.append(path)
        while len(_CACHE_ORDER) > _CACHE_MAX:
            old = _CACHE_ORDER.pop(0)
            _CACHE.pop(old, None)
    return y, sr


def analyze_audio(
    path: str,
    settings: Settings,
    progress_cb: Optional[Callable[[float, str], None]] = None,
) -> TrackAnalysis:
    y, sr = _load(path)
    if progress_cb:
        progress_cb(0.1, "decoded audio")

    win = max(1, int(sr * settings.audio_window_ms / 1000.0))
    duration = len(y) / sr if sr else 0.0

    # Per-window RMS -> dB.
    rms = librosa.feature.rms(y=y, frame_length=win, hop_length=win, center=False)[0]
    rms_db = 20.0 * np.log10(rms + _EPS)
    if progress_cb:
        progress_cb(0.5, "computed energy")

    # Robust noise floor = low percentile of the energy distribution.
    baseline_db = float(np.percentile(rms_db, settings.baseline_percentile))

    # Stability: how tight the quiet portion is relative to the active span.
    quiet = rms_db[rms_db <= np.percentile(rms_db, 30.0)]
    floor_std = float(np.std(quiet)) if quiet.size else 0.0
    stability = clamp01(1.0 - floor_std / max(settings.active_ref_db, 1e-6))

    segments: list[Segment] = []
    n = len(rms_db)
    for i in range(n):
        start = i * win / sr
        end = min(duration, (i + 1) * win / sr)
        dev = float(rms_db[i] - baseline_db)
        score = clamp01(dev / settings.active_ref_db)
        conf = confidence_from(score, stability)
        segments.append(
            Segment(
                start=start,
                end=end,
                score=score,
                confidence=conf,
                tag=classify(score, conf),
                rms_db=float(rms_db[i]),
                baseline_db=baseline_db,
                deviation_db=dev,
            )
        )
        if progress_cb and n and i % 50 == 0:
            progress_cb(0.5 + 0.5 * (i / n), "labeling windows")

    if progress_cb:
        progress_cb(1.0, "done")
    return TrackAnalysis(
        media_id=path,
        kind="audio",
        duration=duration,
        segments=segments,
        baseline_db=baseline_db,
    )


def _bin_down(mag: np.ndarray, bins: int) -> list[float]:
    """Aggregate a spectrum into ``bins`` averaged buckets for display."""
    if mag.size <= bins:
        return [float(v) for v in mag]
    idx = np.linspace(0, mag.size, bins + 1).astype(int)
    return [float(mag[idx[i] : max(idx[i] + 1, idx[i + 1])].mean()) for i in range(bins)]


def _baseline_spectrum(path: str, y: np.ndarray, win: int, percentile: float) -> np.ndarray:
    """Average magnitude spectrum of the quietest windows — the background-noise
    profile. Bounded to ``_BASELINE_SAMPLES`` windows so cost is independent of
    duration, and cached per (path, win, percentile)."""
    key = (path, win, round(percentile))
    with _CACHE_LOCK:
        cached = _BASELINE_CACHE.get(key)
    if cached is not None:
        return cached

    nbins = win // 2 + 1
    if y.size < win:
        base = np.zeros(nbins, dtype=np.float32)
    else:
        window_fn = np.hanning(win).astype(np.float32)
        n_possible = 1 + (y.size - win) // win
        count = int(min(_BASELINE_SAMPLES, n_possible))
        starts = np.linspace(0, y.size - win, count).astype(np.int64)
        cols = np.stack([y[s : s + win] for s in starts], axis=1) * window_fn[:, None]
        spec = np.abs(np.fft.rfft(cols, axis=0))  # (freq, count)
        energy = spec.sum(axis=0)
        thresh = np.percentile(energy, percentile + 15.0)
        mask = energy <= thresh
        base = (spec[:, mask].mean(axis=1) if mask.any() else spec.mean(axis=1)).astype(np.float32)

    with _CACHE_LOCK:
        _BASELINE_CACHE[key] = base
        _BASELINE_ORDER.append(key)
        while len(_BASELINE_ORDER) > _BASELINE_MAX:
            _BASELINE_CACHE.pop(_BASELINE_ORDER.pop(0), None)
    return base


def spectrum_at(
    path: str, t: float, settings: Settings, bins: int = 64
) -> dict:
    """Magnitude spectrum at time ``t`` vs. the background-noise profile and the
    difference. Returns display-ready binned arrays in dB."""
    y, sr = _load(path)
    win = max(256, int(sr * settings.audio_window_ms / 1000.0))
    window_fn = np.hanning(win).astype(np.float32)

    center = int(t * sr)
    half = win // 2
    lo = max(0, center - half)
    seg = y[lo : lo + win]
    if seg.size < win:
        seg = np.pad(seg, (0, win - seg.size))
    cur_mag = np.abs(np.fft.rfft(seg * window_fn))

    # Background profile (cached, bounded) — current window is the only per-call FFT.
    base_mag = _baseline_spectrum(path, y, win, settings.baseline_percentile)

    freqs = np.fft.rfftfreq(win, 1.0 / sr)

    def to_db(m: np.ndarray) -> np.ndarray:
        return 20.0 * np.log10(m + _EPS)

    cur_db = to_db(cur_mag)
    base_db = to_db(base_mag)
    diff_db = cur_db - base_db

    return {
        "freqs": _bin_down(freqs, bins),
        "current": _bin_down(cur_db, bins),
        "baseline": _bin_down(base_db, bins),
        "diff": _bin_down(diff_db, bins),
        "sr": sr,
    }

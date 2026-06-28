"""Sanity tests for the classifier and audio baseline/score logic."""
import os
import sys
import tempfile

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import base64  # noqa: E402

import cv2  # noqa: E402

from app.analysis.audio import analyze_audio  # noqa: E402
from app.analysis.classify import classify, confidence_from  # noqa: E402
from app.analysis.video import _decode_mask  # noqa: E402
from app.analysis.types import Settings  # noqa: E402


def test_classify_extremes_and_middle():
    assert classify(0.0, 1.0) == "idle"
    assert classify(1.0, 1.0) == "active"
    assert classify(0.5, 1.0) == "uncertain"
    # Low confidence collapses everything toward uncertain.
    assert classify(1.0, 0.05) == "uncertain"


def test_classify_graded():
    assert classify(0.75, 1.0) == "likely-active"
    assert classify(0.25, 1.0) == "likely-idle"
    assert classify(0.6, 1.0) == "possibly-active"
    assert classify(0.4, 1.0) == "possibly-idle"


def _mask_b64(excluded_left_half: bool, w=320, h=180, with_prefix=False) -> str:
    """Build an RGBA PNG mask: left half painted (alpha=255) if requested."""
    img = np.zeros((h, w, 4), dtype=np.uint8)
    if excluded_left_half:
        img[:, : w // 2] = (0, 0, 255, 255)  # red, opaque
    ok, buf = cv2.imencode(".png", img)
    b64 = base64.b64encode(buf.tobytes()).decode()
    return f"data:image/png;base64,{b64}" if with_prefix else b64


def test_decode_mask_basic():
    assert _decode_mask(None) is None
    assert _decode_mask("") is None
    # Fully transparent mask -> nothing excluded -> None.
    assert _decode_mask(_mask_b64(False)) is None

    m = _decode_mask(_mask_b64(True))
    assert m is not None and m.shape == (180, 320)
    assert m[:, :160].all()        # left half excluded
    assert not m[:, 160:].any()    # right half included


def test_decode_mask_strips_data_url_and_resizes():
    # data-URL prefix is tolerated, and a non-analysis-resolution mask is resized.
    small = _mask_b64(True, w=64, h=36, with_prefix=True)
    m = _decode_mask(small)
    assert m is not None and m.shape == (180, 320)
    assert m[:, :150].all() and not m[:, 170:].any()


def test_confidence_monotonic():
    # More decisive scores are more confident.
    assert confidence_from(1.0) > confidence_from(0.6)
    assert confidence_from(0.0) > confidence_from(0.4)


def test_audio_silent_vs_loud():
    sr = 22050
    t = np.linspace(0, 3, sr * 3, endpoint=False)
    quiet = 0.0005 * np.random.randn(sr * 3).astype(np.float32)  # near-silent floor
    loud = 0.3 * np.sin(2 * np.pi * 440 * t).astype(np.float32)
    y = np.concatenate([quiet, loud])

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
        sf.write(f.name, y, sr)
        path = f.name
    try:
        res = analyze_audio(path, Settings(audio_window_ms=250))
    finally:
        os.unlink(path)

    half = len(res.segments) // 2
    early = np.mean([s.score for s in res.segments[: half - 1]])
    late = np.mean([s.score for s in res.segments[half + 1 :]])
    assert late > early + 0.3  # loud half clearly more active
    assert any(s.tag in ("idle", "likely-idle", "possibly-idle") for s in res.segments[: half - 1])
    assert any(s.tag in ("active", "likely-active", "possibly-active") for s in res.segments[half + 1 :])

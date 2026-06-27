"""Sanity tests for the classifier and audio baseline/score logic."""
import os
import sys
import tempfile

import numpy as np
import soundfile as sf

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.analysis.audio import analyze_audio  # noqa: E402
from app.analysis.classify import classify, confidence_from  # noqa: E402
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

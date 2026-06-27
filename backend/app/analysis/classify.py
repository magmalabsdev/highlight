"""Shared score/confidence -> tag + color logic.

This is the single source of truth for the 7-level taxonomy. The frontend
mirrors the color mapping in ``frontend/src/timeline/colors.ts``; keep them in
sync.
"""
from __future__ import annotations

from .types import ActivityTag


def clamp01(x: float) -> float:
    return 0.0 if x < 0 else 1.0 if x > 1 else x


def classify(score: float, confidence: float) -> ActivityTag:
    """Map an activity ``score`` (0=idle .. 1=active) and ``confidence`` (0..1)
    to one of the 7 labels.

    ``score`` is recentered onto a signed -1..+1 axis (negative = idle-leaning,
    positive = active-leaning). How strongly we commit to a word is the product
    of how far from neutral we are and how confident the measurement is.
    """
    score = clamp01(score)
    confidence = clamp01(confidence)
    signed = (score - 0.5) * 2.0  # -1 idle .. +1 active
    strength = abs(signed) * confidence

    if strength < 0.15:
        return "uncertain"
    if signed > 0:
        if strength < 0.40:
            return "possibly-active"
        if strength < 0.70:
            return "likely-active"
        return "active"
    else:
        if strength < 0.40:
            return "possibly-idle"
        if strength < 0.70:
            return "likely-idle"
        return "idle"


def signed_activity(score: float) -> float:
    """-1 (idle) .. +1 (active), used by the timeline coloring."""
    return (clamp01(score) - 0.5) * 2.0


def confidence_from(score: float, stability: float = 1.0) -> float:
    """Shared confidence heuristic used by both audio and video.

    Confidence is how decisively the score sits away from the neutral midpoint
    (0.5), scaled by how stable/clean the measurement is. A static frame or a
    silent window is just as confidently *idle* as a busy one is *active*; only
    mid-range scores are genuinely uncertain.
    """
    decisiveness = abs(2.0 * clamp01(score) - 1.0)
    return clamp01((0.30 + 0.70 * decisiveness) * clamp01(stability))

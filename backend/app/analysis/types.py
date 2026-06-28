"""Shared data models for analysis.

These pydantic models are the single source of truth for what the frontend
receives. The activity taxonomy (7 levels) and the score/confidence model are
mirrored on the frontend in ``frontend/src/types.ts`` and the color logic in
``frontend/src/timeline/colors.ts``.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

# 7-level activity taxonomy, ordered idle -> active.
ActivityTag = Literal[
    "idle",
    "likely-idle",
    "possibly-idle",
    "uncertain",
    "possibly-active",
    "likely-active",
    "active",
]

TrackKind = Literal["video", "audio"]


class Settings(BaseModel):
    """Analysis tunables, all surfaced in the right-hand settings panel."""

    # --- video ---
    frame_interval_s: float = Field(
        1.0, gt=0, description="Seconds between sampled video frames."
    )
    pixel_threshold: int = Field(
        20, ge=0, le=255, description="Per-pixel grayscale delta to count as 'changed'."
    )
    active_fraction_ref: float = Field(
        0.10,
        gt=0,
        le=1,
        description="Fraction of changed pixels treated as fully active (score=1).",
    )

    # --- audio ---
    audio_window_ms: float = Field(
        250.0, gt=0, description="Window size for audio RMS / spectrum, in ms."
    )
    baseline_percentile: float = Field(
        15.0,
        ge=0,
        le=100,
        description="Low percentile of frame energy treated as the noise floor.",
    )
    active_ref_db: float = Field(
        15.0,
        gt=0,
        description="dB above the noise floor treated as fully active (score=1).",
    )

    # --- video region mask ---
    exclude_mask: Optional[str] = Field(
        None,
        description=(
            "Optional base64 PNG (RGBA) at the analysis resolution; painted pixels "
            "(alpha>127) are excluded from the frame-difference. Video only."
        ),
    )


class Segment(BaseModel):
    """One analyzed time slice of a track."""

    start: float
    end: float
    score: float = Field(..., ge=0, le=1, description="0 = idle/empty, 1 = active.")
    confidence: float = Field(..., ge=0, le=1)
    tag: ActivityTag
    # video-only detail
    changed_fraction: Optional[float] = None
    # audio-only detail
    rms_db: Optional[float] = None
    baseline_db: Optional[float] = None
    deviation_db: Optional[float] = None


class TrackAnalysis(BaseModel):
    media_id: str
    kind: TrackKind
    duration: float
    segments: list[Segment]
    # Useful summaries for the panels.
    baseline_db: Optional[float] = None

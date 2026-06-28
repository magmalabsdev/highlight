// Mirror of backend/app/analysis/types.py — keep in sync.

export type TrackKind = "video" | "audio";

export type ActivityTag =
  | "idle"
  | "likely-idle"
  | "possibly-idle"
  | "uncertain"
  | "possibly-active"
  | "likely-active"
  | "active";

export const TAG_LABEL: Record<ActivityTag, string> = {
  idle: "Idle",
  "likely-idle": "Likely idle",
  "possibly-idle": "Possibly idle",
  uncertain: "Uncertain",
  "possibly-active": "Possibly active",
  "likely-active": "Likely active",
  active: "Active",
};

export interface Segment {
  start: number;
  end: number;
  score: number;
  confidence: number;
  tag: ActivityTag;
  changed_fraction?: number | null;
  rms_db?: number | null;
  baseline_db?: number | null;
  deviation_db?: number | null;
}

export interface Settings {
  frame_interval_s: number;
  pixel_threshold: number;
  active_fraction_ref: number;
  audio_window_ms: number;
  baseline_percentile: number;
  active_ref_db: number;
  // base64 PNG (RGBA) region mask; painted pixels are excluded from analysis. Video only.
  exclude_mask?: string | null;
}

export const DEFAULT_SETTINGS: Settings = {
  frame_interval_s: 1.0,
  pixel_threshold: 20,
  active_fraction_ref: 0.1,
  audio_window_ms: 250,
  baseline_percentile: 15,
  active_ref_db: 15,
  exclude_mask: null,
};

export interface MediaInfo {
  media_id: string;
  name: string;
  duration: number;
  has_video: boolean;
  has_audio: boolean;
  fps: number;
  width: number;
  height: number;
}

export type TrackStatus = "idle" | "running" | "done" | "error";

export interface Track {
  id: string;
  mediaId: string;
  name: string;
  kind: TrackKind;
  duration: number;
  segments: Segment[];
  status: TrackStatus;
  progress: number;
  stage: string;
  baselineDb?: number | null;
  error?: string | null;
  // Each track carries its own analysis settings.
  settings: Settings;
}

export interface SpectrumData {
  freqs: number[];
  current: number[];
  baseline: number[];
  diff: number[];
  sr: number;
}

// Binary search — segments are sorted by start and this runs every playback frame
// over potentially 10k+ audio windows.
export function segmentAt(segments: Segment[], t: number): Segment | null {
  if (segments.length === 0) return null;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = segments[mid];
    if (t < s.start) hi = mid - 1;
    else if (t >= s.end) lo = mid + 1;
    else return s;
  }
  const last = segments[segments.length - 1];
  return t >= last.end ? last : null;
}

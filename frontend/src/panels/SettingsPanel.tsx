import { useStore } from "../store";
import type { Settings } from "../types";

// Only the numeric settings are slider-editable here (exclude_mask is a string).
type NumericSettingKey = {
  [K in keyof Settings]-?: Settings[K] extends number ? K : never;
}[keyof Settings];

interface FieldDef {
  key: NumericSettingKey;
  label: string;
  min: number;
  max: number;
  step: number;
  fmt: (v: number) => string;
}

const VIDEO_FIELDS: FieldDef[] = [
  { key: "frame_interval_s", label: "Frame sample interval", min: 0.25, max: 5, step: 0.25, fmt: (v) => `${v.toFixed(2)} s` },
  { key: "pixel_threshold", label: "Pixel change threshold", min: 5, max: 80, step: 1, fmt: (v) => `${v}` },
  { key: "active_fraction_ref", label: "Active reference (changed px)", min: 0.02, max: 0.4, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
];

const AUDIO_FIELDS: FieldDef[] = [
  { key: "audio_window_ms", label: "Audio window", min: 50, max: 1000, step: 10, fmt: (v) => `${v} ms` },
  { key: "baseline_percentile", label: "Noise-floor percentile", min: 2, max: 40, step: 1, fmt: (v) => `${v}th` },
  { key: "active_ref_db", label: "Active reference above floor", min: 5, max: 40, step: 1, fmt: (v) => `${v} dB` },
];

export default function SettingsPanel() {
  const track = useStore((s) => s.selectedTrack());
  const update = useStore((s) => s.updateTrackSettings);

  if (!track) {
    return (
      <div className="panel">
        <div className="panel-head">Analysis Settings</div>
        <div className="empty-hint">Select a track to edit its analysis settings.</div>
      </div>
    );
  }

  const fields = track.kind === "video" ? VIDEO_FIELDS : AUDIO_FIELDS;
  const sectionLabel =
    track.kind === "video" ? "Video — frame difference" : "Audio — noise floor";

  const render = (f: FieldDef) => (
    <div className="field" key={f.key}>
      <label>
        <span>{f.label}</span>
        <span className="val">{f.fmt(track.settings[f.key])}</span>
      </label>
      <input
        type="range"
        min={f.min}
        max={f.max}
        step={f.step}
        value={track.settings[f.key]}
        onChange={(e) =>
          update(track.id, { [f.key]: Number(e.target.value) } as Partial<Settings>)
        }
      />
    </div>
  );

  return (
    <div className="panel">
      <div className="panel-head">Analysis Settings</div>
      <div className="panel-body">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <span className={`kind-badge ${track.kind}`}>{track.kind}</span>
          <span className="track-name" title={track.name}>
            {track.name}
          </span>
        </div>
        <div className="section-label">{sectionLabel}</div>
        {fields.map(render)}
        <p className="muted" style={{ fontSize: 11, lineHeight: 1.5, marginTop: 16 }}>
          Settings are per-track. Changes apply on this track's next analysis run
          (use <strong>Analyze</strong> / <strong>Re-analyze</strong>). Higher
          references require more change before a region is called active.
        </p>
      </div>
    </div>
  );
}

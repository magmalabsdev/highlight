import { useEffect, useRef, useState } from "react";
import { fetchSpectrum } from "../api";
import { useDebounced } from "../hooks";
import type { Segment, SpectrumData, Track } from "../types";

const W = 560;
const SPEC_H = 150;
const DIFF_H = 70;

export default function AudioAnalysisView(props: {
  track: Track;
  t: number;
  seg: Segment | null;
}) {
  const { track, t, seg } = props;
  const settings = track.settings;
  const dt = useDebounced(Math.max(0, t), 150);
  const [spec, setSpec] = useState<SpectrumData | null>(null);
  const specRef = useRef<HTMLCanvasElement>(null);
  const diffRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSpectrum(track.mediaId, dt, settings)
      .then((d) => !cancelled && setSpec(d))
      .catch(() => !cancelled && setSpec(null));
    return () => {
      cancelled = true;
    };
  }, [track.mediaId, dt, settings]);

  useEffect(() => {
    if (spec) {
      drawSpectrum(specRef.current, spec);
      drawDiff(diffRef.current, spec);
    }
  }, [spec]);

  return (
    <div>
      <div className="section-label">Current spectrum vs. background noise profile</div>
      <canvas
        ref={specRef}
        className="spectrum-canvas"
        width={W}
        height={SPEC_H}
        style={{ width: "100%", border: "1px solid var(--border)", borderRadius: 6, background: "#0e0f12" }}
      />
      <div style={{ display: "flex", gap: 16, margin: "6px 0 14px", fontSize: 11 }}>
        <Legend color="#4a9eff" label="Current" />
        <Legend color="#6b7280" label="Noise profile (baseline)" />
      </div>

      <div className="section-label">Difference from baseline (per band)</div>
      <canvas
        ref={diffRef}
        className="spectrum-canvas"
        width={W}
        height={DIFF_H}
        style={{ width: "100%", border: "1px solid var(--border)", borderRadius: 6, background: "#0e0f12" }}
      />

      {seg ? (
        <div className="metric-grid">
          <Metric k="Level (RMS)" v={`${(seg.rms_db ?? 0).toFixed(1)} dB`} />
          <Metric k="Noise floor" v={`${(seg.baseline_db ?? track.baselineDb ?? 0).toFixed(1)} dB`} />
          <Metric k="Above floor" v={`${(seg.deviation_db ?? 0).toFixed(1)} dB`} />
          <Metric k="Activity score" v={seg.score.toFixed(2)} />
        </div>
      ) : (
        <p className="muted" style={{ marginTop: 12 }}>
          Run analysis to label activity for this track.
        </p>
      )}
    </div>
  );
}

function dbToY(db: number, h: number): number {
  const clamped = Math.max(-90, Math.min(0, db));
  return h * (1 - (clamped + 90) / 90);
}

function drawSpectrum(canvas: HTMLCanvasElement | null, spec: SpectrumData) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const n = spec.current.length;
  ctx.clearRect(0, 0, W, SPEC_H);

  // grid
  ctx.strokeStyle = "#22262e";
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = (SPEC_H / 4) * i;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  const step = W / n;
  // baseline filled area
  ctx.fillStyle = "rgba(107,114,128,0.45)";
  ctx.beginPath();
  ctx.moveTo(0, SPEC_H);
  spec.baseline.forEach((db, i) => ctx.lineTo(i * step, dbToY(db, SPEC_H)));
  ctx.lineTo(W, SPEC_H);
  ctx.closePath();
  ctx.fill();

  // current line
  ctx.strokeStyle = "#4a9eff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  spec.current.forEach((db, i) => {
    const x = i * step;
    const y = dbToY(db, SPEC_H);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function drawDiff(canvas: HTMLCanvasElement | null, spec: SpectrumData) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const n = spec.diff.length;
  ctx.clearRect(0, 0, W, DIFF_H);
  const mid = DIFF_H / 2;
  ctx.strokeStyle = "#3a3f48";
  ctx.beginPath();
  ctx.moveTo(0, mid);
  ctx.lineTo(W, mid);
  ctx.stroke();

  const step = W / n;
  const RANGE = 30;
  spec.diff.forEach((d, i) => {
    const v = Math.max(-RANGE, Math.min(RANGE, d));
    const y = mid - (v / RANGE) * (mid - 2);
    ctx.fillStyle = v >= 0 ? "rgba(229,62,62,0.85)" : "rgba(43,108,176,0.85)";
    const top = Math.min(mid, y);
    ctx.fillRect(i * step + 0.5, top, Math.max(1, step - 1), Math.abs(mid - y));
  });
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 12, height: 12, background: color, borderRadius: 2, display: "inline-block" }} />
      <span className="muted">{label}</span>
    </span>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div className="metric">
      <div className="k">{k}</div>
      <div className="v">{v}</div>
    </div>
  );
}

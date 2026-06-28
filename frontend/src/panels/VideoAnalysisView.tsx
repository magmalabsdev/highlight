import { useState } from "react";
import { frameUrl } from "../api";
import { useDebounced } from "../hooks";
import type { Segment, Track } from "../types";
import MaskEditor from "./MaskEditor";

export default function VideoAnalysisView(props: {
  track: Track;
  t: number;
  seg: Segment | null;
}) {
  const { track, t, seg } = props;
  const interval = track.settings.frame_interval_s;
  const dt = useDebounced(Math.max(0, t), 150);
  const prevT = Math.max(0, dt - interval);
  const mask = track.settings.exclude_mask;
  const [excludedPct, setExcludedPct] = useState(0);

  return (
    <div>
      <MaskEditor track={track} frameT={dt} onExcludedChange={setExcludedPct} />

      <div className="frames" style={{ marginTop: 10 }}>
        <figure>
          <img src={frameUrl(track.mediaId, prevT, false, interval)} alt="previous frame" />
          <figcaption>Previous sample · {prevT.toFixed(2)}s</figcaption>
        </figure>
        <figure>
          <div className="img-wrap">
            <img src={frameUrl(track.mediaId, dt, true, interval)} alt="difference heatmap" />
            {mask && <img className="mask-overlay" src={mask} alt="excluded regions" />}
          </div>
          <figcaption>What changed (excluded regions dimmed red) · warm = more change</figcaption>
        </figure>
      </div>

      {seg ? (
        <div className="metric-grid">
          <Metric k="Changed pixels" v={`${((seg.changed_fraction ?? 0) * 100).toFixed(1)}%`} />
          <Metric k="Excluded area" v={`${excludedPct}%`} />
          <Metric k="Activity score" v={seg.score.toFixed(2)} />
          <Metric k="Confidence" v={`${Math.round(seg.confidence * 100)}%`} />
        </div>
      ) : (
        <p className="muted" style={{ marginTop: 12 }}>
          Run analysis to label activity for this track.
        </p>
      )}
    </div>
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

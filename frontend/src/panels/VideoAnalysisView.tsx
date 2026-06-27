import { frameUrl } from "../api";
import { useDebounced } from "../hooks";
import type { Segment, Track } from "../types";

export default function VideoAnalysisView(props: {
  track: Track;
  t: number;
  seg: Segment | null;
}) {
  const { track, t, seg } = props;
  const interval = track.settings.frame_interval_s;
  const dt = useDebounced(Math.max(0, t), 150);
  const prevT = Math.max(0, dt - interval);

  return (
    <div>
      <div className="frames">
        <figure>
          <img src={frameUrl(track.mediaId, prevT, false, interval)} alt="previous frame" />
          <figcaption>Previous sample · {prevT.toFixed(2)}s</figcaption>
        </figure>
        <figure>
          <img src={frameUrl(track.mediaId, dt, false, interval)} alt="current frame" />
          <figcaption>Current frame · {dt.toFixed(2)}s</figcaption>
        </figure>
      </div>
      <figure style={{ margin: "10px 0 0" }}>
        <img src={frameUrl(track.mediaId, dt, true, interval)} alt="difference heatmap" />
        <figcaption>
          What changed between {prevT.toFixed(2)}s and {dt.toFixed(2)}s (warm = more change)
        </figcaption>
      </figure>

      {seg ? (
        <div className="metric-grid">
          <Metric k="Changed pixels" v={`${((seg.changed_fraction ?? 0) * 100).toFixed(1)}%`} />
          <Metric k="Activity score" v={seg.score.toFixed(2)} />
          <Metric k="Confidence" v={`${Math.round(seg.confidence * 100)}%`} />
          <Metric k="Segment" v={`${seg.start.toFixed(1)}–${seg.end.toFixed(1)}s`} />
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

import { useState } from "react";
import { useStore } from "../store";
import type { Track } from "../types";

export default function ImportsPanel() {
  const tracks = useStore((s) => s.tracks);
  const selectedId = useStore((s) => s.selectedTrackId);
  const selectTrack = useStore((s) => s.selectTrack);
  const removeTrack = useStore((s) => s.removeTrack);
  const importFile = useStore((s) => s.importFile);
  const analyzeTrack = useStore((s) => s.analyzeTrack);
  const error = useStore((s) => s.error);
  const [drag, setDrag] = useState(false);

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDrag(false);
    for (const f of Array.from(e.dataTransfer.files)) await importFile(f);
  };

  return (
    <div className="panel">
      <div className="panel-head">Imports</div>
      <div className="panel-body">
        <div
          className={`import-drop${drag ? " drag" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
        >
          Drop audio / video here
        </div>
        {error && <div style={{ color: "var(--active)", marginBottom: 10 }}>{error}</div>}
        {tracks.length === 0 && <div className="muted">No tracks imported yet.</div>}
        {tracks.map((t) => (
          <TrackItem
            key={t.id}
            track={t}
            selected={t.id === selectedId}
            onSelect={() => selectTrack(t.id)}
            onAnalyze={() => analyzeTrack(t.id)}
            onRemove={() => removeTrack(t.id)}
          />
        ))}
      </div>
    </div>
  );
}

function TrackItem(props: {
  track: Track;
  selected: boolean;
  onSelect: () => void;
  onAnalyze: () => void;
  onRemove: () => void;
}) {
  const { track: t } = props;
  return (
    <div className={`track-item${props.selected ? " selected" : ""}`} onClick={props.onSelect}>
      <div className="row">
        <span className={`kind-badge ${t.kind}`}>{t.kind}</span>
        <span className="track-name" title={t.name}>
          {t.name}
        </span>
        <button
          style={{ padding: "2px 7px" }}
          onClick={(e) => {
            e.stopPropagation();
            props.onRemove();
          }}
        >
          ✕
        </button>
      </div>
      <div className="row muted" style={{ marginTop: 4, fontSize: 11 }}>
        <span>{t.duration.toFixed(1)}s</span>
        <span style={{ marginLeft: "auto" }}>
          {t.status === "done"
            ? `${t.segments.length} segments`
            : t.status === "error"
            ? `error: ${t.error}`
            : t.status === "running"
            ? t.stage
            : "not analyzed"}
        </span>
      </div>
      {t.status === "running" && (
        <div className="progress">
          <div style={{ width: `${Math.round(t.progress * 100)}%` }} />
        </div>
      )}
      <button
        style={{ marginTop: 8, width: "100%" }}
        disabled={t.status === "running"}
        onClick={(e) => {
          e.stopPropagation();
          props.onAnalyze();
        }}
      >
        {t.status === "done" ? "Re-analyze" : "Analyze"}
      </button>
    </div>
  );
}

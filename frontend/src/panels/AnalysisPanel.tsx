import { useStore } from "../store";
import { activityColor } from "../timeline/colors";
import { segmentAt, TAG_LABEL } from "../types";
import AudioAnalysisView from "./AudioAnalysisView";
import VideoAnalysisView from "./VideoAnalysisView";

export default function AnalysisPanel() {
  const selected = useStore((s) => s.selectedTrack());
  const playhead = useStore((s) => s.playhead);

  if (!selected) {
    return (
      <div className="panel">
        <div className="panel-head">Stream Analysis</div>
        <div className="empty-hint">Import a file and select a track to inspect it here.</div>
      </div>
    );
  }

  const seg = segmentAt(selected.segments, playhead);
  const tagColor = seg ? activityColor(seg.score, seg.confidence) : "#444";

  return (
    <div className="panel">
      <div className="panel-head">
        Stream Analysis — {selected.kind} · {selected.name}
      </div>
      <div className="analysis">
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
          <span className="tag-pill" style={{ background: tagColor }}>
            {seg ? TAG_LABEL[seg.tag] : "Not analyzed"}
          </span>
          {seg && (
            <div style={{ flex: 1 }}>
              <div className="muted" style={{ fontSize: 11, marginBottom: 4 }}>
                Confidence {Math.round(seg.confidence * 100)}%
              </div>
              <div className="conf-bar">
                <div style={{ width: `${Math.round(seg.confidence * 100)}%` }} />
              </div>
            </div>
          )}
        </div>

        {selected.kind === "video" ? (
          <VideoAnalysisView track={selected} t={playhead} seg={seg} />
        ) : (
          <AudioAnalysisView track={selected} t={playhead} seg={seg} />
        )}
      </div>
    </div>
  );
}

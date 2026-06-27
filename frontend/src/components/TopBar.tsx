import { useRef } from "react";
import { useStore } from "../store";
import { timecode } from "../util";

export default function TopBar() {
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = useStore((s) => s.importFile);
  const importing = useStore((s) => s.importing);
  const analyzeAll = useStore((s) => s.analyzeAll);
  const tracks = useStore((s) => s.tracks);
  const playing = useStore((s) => s.playing);
  const setPlaying = useStore((s) => s.setPlaying);
  const playhead = useStore((s) => s.playhead);

  const running = tracks.some((t) => t.status === "running");
  const hasTracks = tracks.length > 0;

  const onPick = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) await importFile(f);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <div className="topbar">
      <strong style={{ letterSpacing: "0.02em" }}>◐ Empty-Region Analyzer</strong>
      <button onClick={() => fileRef.current?.click()} disabled={importing}>
        {importing ? "Importing…" : "Import"}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        style={{ display: "none" }}
        onChange={(e) => onPick(e.target.files)}
      />
      <button className="primary" onClick={() => analyzeAll()} disabled={!hasTracks || running}>
        {running ? "Analyzing…" : "Run Analysis"}
      </button>
      <button onClick={() => setPlaying(!playing)} disabled={!hasTracks}>
        {playing ? "❚❚ Pause" : "▶ Play"}
      </button>

      <div className="spacer" />
      <span className="timecode">{timecode(playhead)}</span>
    </div>
  );
}

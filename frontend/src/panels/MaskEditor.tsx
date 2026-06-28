import { useEffect, useRef, useState } from "react";
import { frameUrl } from "../api";
import { useStore } from "../store";
import type { Track } from "../types";

const MW = 320;
const MH = 180; // mask authored at the analysis resolution

export default function MaskEditor(props: {
  track: Track;
  frameT: number;
  onExcludedChange?: (pct: number) => void;
}) {
  const { track, frameT, onExcludedChange } = props;
  const interval = track.settings.frame_interval_s;
  const update = useStore((s) => s.updateTrackSettings);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const [mode, setMode] = useState<"paint" | "erase">("paint");
  const [brush, setBrush] = useState(20);
  const [excludedPct, setExcludedPct] = useState(0);

  const ctx = () => canvasRef.current?.getContext("2d") ?? null;

  const computePct = () => {
    const c = canvasRef.current;
    const g = ctx();
    if (!c || !g) return;
    const data = g.getImageData(0, 0, MW, MH).data;
    let painted = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 127) painted++;
    const pct = Math.round((painted / (MW * MH)) * 100);
    setExcludedPct(pct);
    onExcludedChange?.(pct);
  };

  // (Re)load the stored mask whenever the selected track changes.
  useEffect(() => {
    const g = ctx();
    if (!g) return;
    g.clearRect(0, 0, MW, MH);
    const mask = track.settings.exclude_mask;
    if (mask) {
      const img = new Image();
      img.onload = () => {
        g.clearRect(0, 0, MW, MH);
        g.drawImage(img, 0, 0, MW, MH);
        computePct();
      };
      img.src = mask;
    } else {
      computePct();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track.id]);

  const toCanvas = (clientX: number, clientY: number) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((clientX - r.left) / r.width) * MW, y: ((clientY - r.top) / r.height) * MH };
  };

  const stamp = (x: number, y: number) => {
    const g = ctx();
    if (!g) return;
    g.globalCompositeOperation = mode === "erase" ? "destination-out" : "source-over";
    g.fillStyle = "rgba(229,62,62,1)";
    g.strokeStyle = "rgba(229,62,62,1)";
    g.lineWidth = brush;
    g.lineCap = "round";
    const last = lastRef.current;
    if (last) {
      g.beginPath();
      g.moveTo(last.x, last.y);
      g.lineTo(x, y);
      g.stroke();
    }
    g.beginPath();
    g.arc(x, y, brush / 2, 0, Math.PI * 2);
    g.fill();
    lastRef.current = { x, y };
  };

  const commit = () => {
    const c = canvasRef.current;
    const g = ctx();
    if (!c || !g) return;
    computePct();
    const data = g.getImageData(0, 0, MW, MH).data;
    let any = false;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) {
        any = true;
        break;
      }
    }
    update(track.id, { exclude_mask: any ? c.toDataURL("image/png") : null });
  };

  // Drag handling on window so strokes continue outside the canvas.
  useEffect(() => {
    const move = (e: MouseEvent) => {
      if (!drawingRef.current) return;
      const { x, y } = toCanvas(e.clientX, e.clientY);
      stamp(x, y);
    };
    const up = () => {
      if (!drawingRef.current) return;
      drawingRef.current = false;
      lastRef.current = null;
      commit();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  });

  const clear = () => {
    const g = ctx();
    if (!g) return;
    g.clearRect(0, 0, MW, MH);
    setExcludedPct(0);
    onExcludedChange?.(0);
    update(track.id, { exclude_mask: null });
  };

  return (
    <div className="mask-editor">
      <div className="mask-toolbar">
        <span className="muted" style={{ fontWeight: 600 }}>Exclude region</span>
        <button className={mode === "paint" ? "active" : ""} onClick={() => setMode("paint")}>
          ✎ Paint
        </button>
        <button className={mode === "erase" ? "active" : ""} onClick={() => setMode("erase")}>
          Erase
        </button>
        <input
          type="range"
          min={6}
          max={56}
          value={brush}
          title="Brush size"
          onChange={(e) => setBrush(Number(e.target.value))}
          style={{ width: 70 }}
        />
        <button onClick={clear}>Clear</button>
        <span className="muted" style={{ marginLeft: "auto" }}>Excluded {excludedPct}%</span>
      </div>
      <div className="mask-stage">
        <img
          src={frameUrl(track.mediaId, Math.max(0, frameT), false, interval)}
          alt="current frame"
          draggable={false}
        />
        <canvas
          ref={canvasRef}
          width={MW}
          height={MH}
          className="mask-canvas"
          onMouseDown={(e) => {
            e.preventDefault();
            drawingRef.current = true;
            lastRef.current = null;
            const { x, y } = toCanvas(e.clientX, e.clientY);
            stamp(x, y);
          }}
        />
      </div>
      <div className="muted figcap">
        Current frame · {Math.max(0, frameT).toFixed(2)}s — paint over regions to exclude them
        from analysis (the changed-pixel % uses only the remaining area).
      </div>
    </div>
  );
}

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store";
import type { ActivityTag, Segment, Track } from "../types";
import { activityColor } from "./colors";

const RULER_H = 22;
const ROW_H = 56;
const ROW_GAP = 4;

interface Block {
  start: number;
  end: number;
  tag: ActivityTag;
  score: number;
  confidence: number;
}

/** Coalesce adjacent segments that share an activity tag into one block.
 *  Color uses the duration-weighted average score/confidence. Display-only. */
function mergeSegments(segs: Segment[]): Block[] {
  const blocks: Block[] = [];
  for (const s of segs) {
    const last = blocks[blocks.length - 1];
    if (last && last.tag === s.tag) {
      const wl = last.end - last.start;
      const ws = s.end - s.start;
      const tot = wl + ws || 1;
      last.score = (last.score * wl + s.score * ws) / tot;
      last.confidence = (last.confidence * wl + s.confidence * ws) / tot;
      last.end = s.end;
    } else {
      blocks.push({ start: s.start, end: s.end, tag: s.tag, score: s.score, confidence: s.confidence });
    }
  }
  return blocks;
}

function niceStep(targetSec: number): number {
  const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  for (const s of steps) if (s >= targetSec) return s;
  return 900;
}

function mmss(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function Timeline() {
  const tracks = useStore((s) => s.tracks);
  const selectedId = useStore((s) => s.selectedTrackId);
  const selectTrack = useStore((s) => s.selectTrack);
  const playhead = useStore((s) => s.playhead);
  const setPlayhead = useStore((s) => s.setPlayhead);
  const pxPerSec = useStore((s) => s.pxPerSec);
  const setZoom = useStore((s) => s.setZoom);
  const duration = useStore((s) => s.duration());

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollLeftRef = useRef(0);
  const drawRef = useRef<() => void>(() => {});
  const draggingRef = useRef(false);
  const didFitRef = useRef(false);
  const [viewW, setViewW] = useState(800);

  // Merged blocks per track — only recomputed when segment data changes.
  const mergedBlocks = useMemo(
    () => tracks.map((t) => (t.segments.length ? mergeSegments(t.segments) : null)),
    [tracks]
  );

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewW(el.clientWidth));
    ro.observe(el);
    setViewW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Auto-fit the whole timeline into view the first time media is loaded.
  useEffect(() => {
    if (!didFitRef.current && duration > 0 && viewW > 0) {
      setZoom((viewW - 40) / duration);
      didFitRef.current = true;
    }
  }, [duration, viewW, setZoom]);

  const contentW = Math.max(viewW, Math.ceil(duration * pxPerSec) + 40);
  const contentH = RULER_H + tracks.length * (ROW_H + ROW_GAP) + 8;

  // The canvas backing store is only viewport-sized; we draw the visible slice
  // offset by scrollLeft. This keeps the canvas well under browser size limits
  // no matter how long the media is.
  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = viewW;
    const ch = contentH;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    canvas.style.width = `${cw}px`;
    canvas.style.height = `${ch}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const scroll = scrollLeftRef.current;

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = "#1c1f24";
    ctx.fillRect(0, 0, cw, ch);

    // Ruler
    ctx.fillStyle = "#23272e";
    ctx.fillRect(0, 0, cw, RULER_H);
    const step = niceStep(80 / pxPerSec);
    ctx.font = "10px 'SF Mono', Menlo, monospace";
    ctx.textBaseline = "middle";
    const firstTick = Math.max(0, Math.floor(scroll / pxPerSec / step) * step);
    for (let t = firstTick; t <= duration + step; t += step) {
      const x = t * pxPerSec - scroll;
      if (x < -1) continue;
      if (x > cw) break;
      ctx.strokeStyle = "#333842";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ch);
      ctx.stroke();
      ctx.fillStyle = "#8b929c";
      ctx.fillText(mmss(t), x + 4, RULER_H / 2);
    }

    // Track rows
    tracks.forEach((track, i) => {
      const y = RULER_H + i * (ROW_H + ROW_GAP);
      drawRow(ctx, track, mergedBlocks[i], y, pxPerSec, scroll, cw, track.id === selectedId);
    });

    // Playhead
    const px = playhead * pxPerSec - scroll;
    if (px >= 0 && px <= cw) {
      ctx.strokeStyle = "#ff3b30";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, ch);
      ctx.stroke();
      ctx.fillStyle = "#ff3b30";
      ctx.beginPath();
      ctx.moveTo(px - 5, 0);
      ctx.lineTo(px + 5, 0);
      ctx.lineTo(px, 7);
      ctx.closePath();
      ctx.fill();
    }
  };
  drawRef.current = draw;

  useEffect(() => {
    draw();
  });

  const handlePointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left + scrollLeftRef.current;
    const y = clientY - rect.top;
    setPlayhead(Math.max(0, x / pxPerSec));
    if (y > RULER_H) {
      const idx = Math.floor((y - RULER_H) / (ROW_H + ROW_GAP));
      if (idx >= 0 && idx < tracks.length) selectTrack(tracks[idx].id);
    }
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (draggingRef.current) handlePointer(e.clientX, e.clientY);
    };
    const onUp = () => (draggingRef.current = false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  });

  return (
    <>
      <div className="timeline-toolbar">
        <span className="muted" style={{ fontWeight: 600 }}>TIMELINE</span>
        <button onClick={() => setZoom(pxPerSec / 1.5)}>−</button>
        <button onClick={() => setZoom(pxPerSec * 1.5)}>+</button>
        <button onClick={() => duration > 0 && setZoom((viewW - 40) / duration)}>Fit</button>
        <span className="muted">{pxPerSec.toFixed(1)} px/s</span>
        <div className="legend">
          <span>idle</span>
          <span className="swatch" />
          <span>active</span>
        </div>
      </div>
      <div
        className="timeline-scroll"
        ref={wrapRef}
        onScroll={(e) => {
          scrollLeftRef.current = e.currentTarget.scrollLeft;
          requestAnimationFrame(() => drawRef.current());
        }}
      >
        <div style={{ position: "relative", width: contentW, height: contentH }}>
          <canvas
            ref={canvasRef}
            className="timeline-canvas"
            style={{ position: "sticky", left: 0, top: 0 }}
            onMouseDown={(e) => {
              draggingRef.current = true;
              handlePointer(e.clientX, e.clientY);
            }}
          />
          {tracks.length === 0 && (
            <div className="empty-hint" style={{ position: "absolute", inset: 0 }}>
              Import media to populate the timeline.
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function drawRow(
  ctx: CanvasRenderingContext2D,
  track: Track,
  blocks: Block[] | null,
  y: number,
  pxPerSec: number,
  scroll: number,
  viewW: number,
  selected: boolean
) {
  const top = y;
  ctx.fillStyle = selected ? "#262b33" : "#1a1d22";
  ctx.fillRect(0, top, viewW, ROW_H);

  if (!blocks) {
    // unanalyzed placeholder bar across the duration, clamped to the viewport
    const left = Math.max(0, -scroll);
    const right = Math.min(viewW, track.duration * pxPerSec - scroll);
    if (right > left) {
      ctx.fillStyle = "#2a2e36";
      ctx.fillRect(left, top + 6, right - left, ROW_H - 12);
    }
  } else {
    for (const b of blocks) {
      const x = b.start * pxPerSec - scroll;
      const w = (b.end - b.start) * pxPerSec;
      if (x + w < 0 || x > viewW) continue; // cull offscreen
      // clamp very wide blocks to the viewport for cheap, crisp fills
      const left = Math.max(-1, x);
      const right = Math.min(viewW + 1, x + w);
      ctx.fillStyle = activityColor(b.score, b.confidence);
      ctx.fillRect(left, top + 6, Math.max(1, right - left), ROW_H - 12);
    }
  }

  if (selected) {
    ctx.strokeStyle = "#4a9eff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.5, top + 0.5, viewW - 1, ROW_H - 1);
  }

  // Sticky label pinned to the viewport's left edge.
  const label = `${track.kind.toUpperCase()} · ${track.name}`;
  ctx.font = "11px -apple-system, sans-serif";
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = "rgba(10,11,14,0.72)";
  ctx.fillRect(4, top + 6, tw + 12, 16);
  ctx.fillStyle = "#d7dbe0";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 10, top + 14);
}

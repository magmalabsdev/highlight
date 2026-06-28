import type { MediaInfo, Segment, Settings, SpectrumData, TrackKind } from "./types";

/**
 * Absolute base URL for the backend API.
 *
 * In local dev this is left empty so requests go to `/api/...` and the Vite
 * dev-server proxy forwards them to the FastAPI server (see vite.config.ts).
 * In a deployed build (e.g. the Vercel static frontend) set `VITE_API_BASE` to
 * the backend's public origin, e.g. `https://av-analyzer-api.onrender.com`.
 */
const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");

/** Build a fully-qualified API URL from a `/api/...` path. */
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function uploadFile(file: File): Promise<MediaInfo> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(apiUrl("/api/uploads"), { method: "POST", body: form });
  if (!res.ok) throw new Error(`upload failed: ${res.status}`);
  return res.json();
}

export function streamUrl(mediaId: string): string {
  return apiUrl(`/api/media/${mediaId}/stream`);
}

export function frameUrl(
  mediaId: string,
  t: number,
  diff: boolean,
  frameIntervalS: number
): string {
  const p = new URLSearchParams({
    t: t.toFixed(3),
    diff: diff ? "true" : "false",
    frame_interval_s: String(frameIntervalS),
  });
  return apiUrl(`/api/media/${mediaId}/frame?${p}`);
}

export async function fetchSpectrum(
  mediaId: string,
  t: number,
  settings: Settings
): Promise<SpectrumData> {
  const p = new URLSearchParams({
    t: t.toFixed(3),
    audio_window_ms: String(settings.audio_window_ms),
    baseline_percentile: String(settings.baseline_percentile),
  });
  const res = await fetch(apiUrl(`/api/media/${mediaId}/spectrum?${p}`));
  if (!res.ok) throw new Error(`spectrum failed: ${res.status}`);
  return res.json();
}

export async function startAnalyze(
  mediaId: string,
  kind: TrackKind,
  settings: Settings
): Promise<string> {
  const res = await fetch(apiUrl("/api/analyze"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ media_id: mediaId, kind, settings }),
  });
  if (!res.ok) throw new Error(`analyze failed: ${res.status}`);
  const data = await res.json();
  return data.job_id as string;
}

export interface JobUpdate {
  status: "running" | "done" | "error";
  progress: number;
  stage: string;
  error: string | null;
  baseline_db: number | null;
  segments: Segment[];
}

/** Subscribe to job progress via SSE. Returns an unsubscribe function. */
export function subscribeJob(
  jobId: string,
  onUpdate: (u: JobUpdate) => void
): () => void {
  const es = new EventSource(apiUrl(`/api/jobs/${jobId}/events`));
  es.onmessage = (ev) => {
    const u = JSON.parse(ev.data) as JobUpdate;
    onUpdate(u);
    if (u.status === "done" || u.status === "error") es.close();
  };
  es.onerror = () => es.close();
  return () => es.close();
}

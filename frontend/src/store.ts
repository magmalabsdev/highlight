import { create } from "zustand";
import {
  startAnalyze,
  subscribeJob,
  uploadFile,
} from "./api";
import {
  DEFAULT_SETTINGS,
  type MediaInfo,
  type Settings,
  type Track,
} from "./types";

let trackCounter = 0;
function nextTrackId(): string {
  return `t${++trackCounter}`;
}

interface AppState {
  media: Record<string, MediaInfo>;
  tracks: Track[];
  selectedTrackId: string | null;
  playhead: number;
  playing: boolean;
  importing: boolean;
  error: string | null;
  pxPerSec: number;

  duration(): number;
  selectedTrack(): Track | undefined;
  setZoom(pxPerSec: number): void;

  importFile(file: File): Promise<void>;
  removeTrack(id: string): void;
  selectTrack(id: string): void;
  setPlayhead(t: number): void;
  setPlaying(p: boolean): void;
  updateTrackSettings(trackId: string, patch: Partial<Settings>): void;
  analyzeTrack(id: string): Promise<void>;
  analyzeAll(): Promise<void>;
}

export const useStore = create<AppState>((set, get) => ({
  media: {},
  tracks: [],
  selectedTrackId: null,
  playhead: 0,
  playing: false,
  importing: false,
  error: null,
  pxPerSec: 40,

  duration() {
    return get().tracks.reduce((m, t) => Math.max(m, t.duration), 0);
  },
  selectedTrack() {
    const { tracks, selectedTrackId } = get();
    return tracks.find((t) => t.id === selectedTrackId);
  },
  setZoom(pxPerSec) {
    set({ pxPerSec: Math.max(5, Math.min(400, pxPerSec)) });
  },

  async importFile(file) {
    set({ importing: true, error: null });
    try {
      const info = await uploadFile(file);
      const newTracks: Track[] = [];
      if (info.has_video) {
        newTracks.push(makeTrack(info, "video"));
      }
      if (info.has_audio) {
        newTracks.push(makeTrack(info, "audio"));
      }
      if (newTracks.length === 0) {
        throw new Error("file has no video or audio streams");
      }
      set((s) => ({
        media: { ...s.media, [info.media_id]: info },
        tracks: [...s.tracks, ...newTracks],
        selectedTrackId: s.selectedTrackId ?? newTracks[0].id,
      }));
    } catch (e) {
      set({ error: (e as Error).message });
    } finally {
      set({ importing: false });
    }
  },

  removeTrack(id) {
    set((s) => {
      const tracks = s.tracks.filter((t) => t.id !== id);
      return {
        tracks,
        selectedTrackId:
          s.selectedTrackId === id ? tracks[0]?.id ?? null : s.selectedTrackId,
      };
    });
  },

  selectTrack(id) {
    set({ selectedTrackId: id });
  },

  setPlayhead(t) {
    set({ playhead: Math.max(0, t) });
  },

  setPlaying(p) {
    set({ playing: p });
  },

  updateTrackSettings(trackId, patch) {
    patchTrack(set, trackId, undefined, patch);
  },

  async analyzeTrack(id) {
    const track = get().tracks.find((t) => t.id === id);
    if (!track) return;
    patchTrack(set, id, { status: "running", progress: 0, stage: "queued", segments: [], error: null });
    try {
      const jobId = await startAnalyze(track.mediaId, track.kind, track.settings);
      subscribeJob(jobId, (u) => {
        if (u.status === "error") {
          patchTrack(set, id, { status: "error", error: u.error, stage: "error" });
        } else if (u.status === "done") {
          patchTrack(set, id, {
            status: "done",
            progress: 1,
            stage: "done",
            segments: u.segments,
            baselineDb: u.baseline_db,
          });
        } else {
          patchTrack(set, id, { status: "running", progress: u.progress, stage: u.stage });
        }
      });
    } catch (e) {
      patchTrack(set, id, { status: "error", error: (e as Error).message });
    }
  },

  async analyzeAll() {
    const ids = get().tracks.map((t) => t.id);
    await Promise.all(ids.map((id) => get().analyzeTrack(id)));
  },
}));

function makeTrack(info: MediaInfo, kind: "video" | "audio"): Track {
  return {
    id: nextTrackId(),
    mediaId: info.media_id,
    name: info.name,
    kind,
    duration: info.duration,
    segments: [],
    status: "idle",
    progress: 0,
    stage: "",
    baselineDb: null,
    error: null,
    settings: { ...DEFAULT_SETTINGS },
  };
}

type SetFn = (fn: (s: AppState) => Partial<AppState>) => void;

function patchTrack(
  set: SetFn,
  id: string,
  patch?: Partial<Track>,
  settingsPatch?: Partial<Settings>
) {
  set((s) => ({
    tracks: s.tracks.map((t) =>
      t.id === id
        ? {
            ...t,
            ...(patch ?? {}),
            ...(settingsPatch ? { settings: { ...t.settings, ...settingsPatch } } : {}),
          }
        : t
    ),
  }));
}

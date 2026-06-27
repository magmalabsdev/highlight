# Audio/Video Empty-Region Analyzer

Ingest one or more audio/video streams and mark the regions that are likely
**empty (idle)**. Every track is sliced into segments and graded on a 7-level
scale — `idle → likely-idle → possibly-idle → uncertain → possibly-active →
likely-active → active` — each with a confidence, and painted on a
video-editor-style timeline (solid **blue = idle**, white = uncertain, solid
**red = active**).

- **Video** is analyzed by sampling frames at a configurable interval (not every
  frame) and measuring how much changes between consecutive samples.
- **Audio** is analyzed by estimating a background **noise floor** for the whole
  file and measuring how far each window deviates above it.
- A video file that contains audio produces **two tracks** (video + audio).

## Layout

- **Top** — Import, Run Analysis, Play/Pause, timecode.
- **Left** — imports / track list with per-track analysis status.
- **Center** — analysis of the *selected track at the playhead*: video frame +
  diff heatmap, or audio spectrum vs. noise profile vs. difference.
- **Right** — **per-track** analysis settings for the selected track (sampling
  interval, window, thresholds); each track is configured and analyzed independently.
- **Bottom** — multi-track timeline with playhead, selection, zoom, and colored
  activity segments.

## Stack

- **Backend** — FastAPI + ffmpeg + OpenCV + librosa + NumPy (analysis runs
  server-side).
- **Frontend** — React + TypeScript + Vite (dark pro-editor UI), Zustand state.

## Run

Requires: Python 3.11+, Node 18+, and `ffmpeg`/`ffprobe` on PATH.

```bash
# 1. Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --port 8000 --reload

# 2. Frontend (separate terminal)
cd frontend
npm install
npm run dev          # http://localhost:5173  (proxies /api -> :8000)
```

Or use `./run.sh` to start both.

## Try it

```bash
backend/scripts/make_sample.sh        # writes backend/scripts/sample.mp4
```

The sample alternates static+silence (idle) with motion+tone (active) every 6s —
import it, click **Run Analysis**, and the timeline should fill blue/red
accordingly.

## Tests

```bash
cd backend && python -m pytest
```

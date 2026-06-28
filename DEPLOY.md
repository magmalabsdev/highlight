# Deployment

This app is **two pieces** with very different hosting needs:

| Piece | What it is | Where it goes |
| --- | --- | --- |
| `frontend/` | Static React/Vite SPA | **Vercel** |
| `backend/` | FastAPI + ffmpeg + OpenCV/librosa, long-running analysis jobs, in-memory state, SSE | **A container host** (Render / Railway / Fly.io) |

> **Why the backend is not on Vercel.** Vercel's Python runtime is serverless:
> functions are ephemeral, size-capped (~250 MB), have short timeouts, and don't
> share memory or a persistent filesystem between requests. This backend breaks
> every one of those: it shells out to `ffmpeg`/`ffprobe`, bundles heavy native
> wheels (opencv, librosa, numba, scipy), runs analysis on **background threads**
> while holding job/media state **in memory**, streams progress over a
> **long-lived SSE** connection, and writes uploaded media to a working dir. So
> the backend runs as a normal always-on container, and Vercel serves the
> frontend and points at that container via `VITE_API_BASE`.

The frontend already supports this split: all API calls go through `apiUrl()` in
[frontend/src/api.ts](frontend/src/api.ts), which prefixes every `/api/...` path
with `VITE_API_BASE`. Empty (local dev) → relative paths proxied by Vite to
`:8000`. Set to an absolute origin (prod) → calls hit the deployed backend.

---

## Part 1 — Deploy the backend (do this first)

You need the backend's public URL before configuring Vercel.

A [Dockerfile](backend/Dockerfile) is included (Python 3.12 + ffmpeg). Any
container host works; Render is shown here.

### Render

1. Push this repo to GitHub.
2. Render Dashboard → **New → Web Service** → connect the repo.
3. Settings:
   - **Root Directory:** `backend`
   - **Runtime:** Docker (it will detect `backend/Dockerfile`)
   - **Instance type:** at least 1 GB RAM (opencv/librosa/numba are memory-hungry)
4. Create the service. Render builds the image and gives you a URL like
   `https://av-analyzer-api.onrender.com`.
5. Verify: `https://<your-backend>/api/health` returns `{"ok": true}`.

> **Railway / Fly.io:** same idea — point the platform at `backend/Dockerfile`.
> The container reads `$PORT` from the environment (these hosts inject it).

> **State is in-memory & ephemeral.** Uploaded media and jobs live in process
> memory + the container's temp dir. A restart or a second instance loses them,
> so run a **single instance** and treat uploads as disposable. Making this
> durable (object storage + a job queue/DB) is a larger change, out of scope here.

---

## Part 2 — Deploy the frontend to Vercel

Config lives in [frontend/vercel.json](frontend/vercel.json) (Vite preset, SPA
rewrite fallback).

### Option A — Vercel Dashboard

1. Vercel → **Add New → Project** → import the GitHub repo.
2. **Root Directory:** `frontend` (click Edit and select it).
3. Framework Preset: **Vite** (auto-detected). Build `npm run build`, output `dist`.
4. **Environment Variables** → add:
   - `VITE_API_BASE` = `https://<your-backend>`  (Part 1's URL, **no trailing slash**)
   - Apply to Production, Preview, and Development.
5. **Deploy.**

### Option B — Vercel CLI

```bash
npm i -g vercel
cd frontend
vercel link                                   # create/link the project
vercel env add VITE_API_BASE production        # paste https://<your-backend>
vercel --prod
```

> `VITE_API_BASE` is baked in at **build time**. If you change it, **redeploy**
> the frontend.

---

## Part 3 — Wire them together

1. Open the Vercel URL; confirm the UI loads.
2. Network tab: API requests should hit `https://<your-backend>/api/...`, not the
   Vercel domain.
3. Import a sample (`backend/scripts/make_sample.sh`) → **Run Analysis** → the
   timeline should fill blue/red.

**CORS** already allows all origins ([backend/app/main.py](backend/app/main.py)
`allow_origins=["*"]`), so the cross-origin Vercel→backend calls and SSE work out
of the box. To lock it down, replace `["*"]` with your exact Vercel origin(s).

---

## Local development (unchanged)

```bash
./run.sh          # backend :8000 + frontend :5173 (Vite proxies /api -> :8000)
```

Leave `VITE_API_BASE` unset locally so the dev proxy is used.

---

## Summary checklist

- [ ] Backend deployed as a Docker container (Render/Railway/Fly), single instance, ≥1 GB RAM
- [ ] `GET /api/health` returns `{"ok": true}`
- [ ] Vercel project Root Directory = `frontend`
- [ ] `VITE_API_BASE` set to the backend URL (no trailing slash), then redeployed
- [ ] End-to-end: upload + Run Analysis paints the timeline

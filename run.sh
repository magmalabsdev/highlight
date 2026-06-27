#!/usr/bin/env bash
# Start backend (uvicorn :8000) and frontend (vite :5173) together.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

cleanup() { kill 0 2>/dev/null || true; }
trap cleanup EXIT INT TERM

(
  cd "$ROOT/backend"
  [ -d .venv ] && source .venv/bin/activate
  exec uvicorn app.main:app --port 8000
) &

(
  cd "$ROOT/frontend"
  exec npm run dev
) &

wait

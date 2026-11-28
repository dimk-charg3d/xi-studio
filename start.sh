#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

cleanup() {
  kill 0 2>/dev/null || true
}
trap cleanup EXIT

(cd "$ROOT_DIR/backend" && uvicorn app.main:app --reload --host 127.0.0.1 --port 8000) &
(cd "$ROOT_DIR/frontend" && npm run dev -- --host 127.0.0.1 --port 5173) &

echo "XI Studio running: http://127.0.0.1:5173 (API: http://127.0.0.1:8000)"
wait

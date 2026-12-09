#!/usr/bin/env bash
# Backend (auto-reload on Python and content JSON changes) + Vite dev server.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# .env fills in settings; anything already set in the shell wins, as in `grimoire`.
if [[ -f "$ROOT/.env" ]]; then
  while IFS='=' read -r key value; do
    [[ "$key" =~ ^[A-Z_][A-Z0-9_]*$ ]] || continue
    [[ -n "${!key+set}" ]] && continue
    value="${value%\"}"
    value="${value#\"}"
    export "$key=$value"
  done < "$ROOT/.env"
fi

PORT="${GRIMOIRE_PORT:-8010}"

trap 'kill 0' EXIT

(
  cd "$ROOT/backend"
  uv run uvicorn grimoire.main:app --host "${GRIMOIRE_HOST:-0.0.0.0}" --port "$PORT" \
    --reload --reload-dir src --reload-dir "$ROOT/content" --reload-include '*.json'
) &

(cd "$ROOT/frontend" && bun run dev) &

wait

#!/usr/bin/env bash
set -euo pipefail

# Resolve project root regardless of where Finder launches this .command script
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

LOCK_FILE="$SCRIPT_DIR/.dev-server.lock"
LOG_FILE="$SCRIPT_DIR/.dev-server.log"
CHECK_ONLY="${1:-}"

find_project_vite_pid() {
  pgrep -f "$SCRIPT_DIR/frontend/node_modules/.bin/vite" 2>/dev/null | head -n 1 || true
}

find_port_for_pid() {
  local pid="$1"
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  lsof -nP -a -p "$pid" -iTCP -sTCP:LISTEN 2>/dev/null \
    | sed -n 's/.*:\([0-9][0-9]*\) (LISTEN).*/\1/p' \
    | head -n 1 || true
}

read_lock_and_verify() {
  if [[ ! -f "$LOCK_FILE" ]]; then
    return 1
  fi
  local lock_pid=""
  local lock_vite_pid=""
  local lock_port=""
  # shellcheck disable=SC1090
  source "$LOCK_FILE" 2>/dev/null || return 1
  lock_pid="${PID:-}"
  lock_vite_pid="${VITE_PID:-}"
  lock_port="${PORT:-}"

  local active_vite=""
  if [[ -n "$lock_vite_pid" ]] && kill -0 "$lock_vite_pid" 2>/dev/null; then
    active_vite="$lock_vite_pid"
  elif [[ -n "$lock_pid" ]] && kill -0 "$lock_pid" 2>/dev/null; then
    active_vite="$(find_project_vite_pid)"
  fi

  if [[ -n "$active_vite" ]]; then
    local live_port
    live_port="$(find_port_for_pid "$active_vite")"
    if [[ -n "$live_port" ]]; then
      DETECTED_PID="$active_vite"
      DETECTED_PORT="$live_port"
      return 0
    fi
  fi

  if [[ -n "$lock_pid" ]] && kill -0 "$lock_pid" 2>/dev/null && [[ -n "$lock_port" ]]; then
    if lsof -nP -iTCP:"$lock_port" -sTCP:LISTEN >/dev/null 2>&1; then
      DETECTED_PID="$lock_pid"
      DETECTED_PORT="$lock_port"
      return 0
    fi
  fi

  return 1
}

write_lock_file() {
  local root_pid="$1"
  local vite_pid="$2"
  local port="$3"
  cat > "$LOCK_FILE" <<EOF
PID=$root_pid
VITE_PID=$vite_pid
PORT=$port
URL=http://localhost:$port
EOF
}

open_url() {
  local url="$1"
  if [[ "$CHECK_ONLY" == "--check" ]]; then
    echo "CHECK_OK URL=$url"
  else
    open "$url"
  fi
}

DETECTED_PID=""
DETECTED_PORT=""

# 1. Check lock file first, then fall back to exact project Vite process detection
if read_lock_and_verify; then
  TARGET_URL="http://localhost:$DETECTED_PORT"
  echo "ASTRAEUS dev server is already running (PID $DETECTED_PID) at $TARGET_URL"
  open_url "$TARGET_URL"
  exit 0
fi

EXISTING_VITE_PID="$(find_project_vite_pid)"
if [[ -n "$EXISTING_VITE_PID" ]]; then
  EXISTING_PORT="$(find_port_for_pid "$EXISTING_VITE_PID")"
  if [[ -n "$EXISTING_PORT" ]]; then
    write_lock_file "$EXISTING_VITE_PID" "$EXISTING_VITE_PID" "$EXISTING_PORT"
    TARGET_URL="http://localhost:$EXISTING_PORT"
    echo "Detected running ASTRAEUS dev server (PID $EXISTING_VITE_PID) at $TARGET_URL"
    open_url "$TARGET_URL"
    exit 0
  fi
fi

if [[ "$CHECK_ONLY" == "--check" ]]; then
  echo "CHECK_NOT_RUNNING"
  exit 0
fi

# 2. Not running -> launch `npm run dev`, wait for assigned port, write lock, and open browser
echo "Starting ASTRAEUS dev servers (npm run dev)..."
rm -f "$LOCK_FILE"
nohup npm run dev > "$LOG_FILE" 2>&1 &
ROOT_PID=$!

ASSIGNED_PORT=""
VITE_PID=""
for _ in $(seq 1 90); do
  if ! kill -0 "$ROOT_PID" 2>/dev/null; then
    echo "Error: npm run dev exited unexpectedly. Check $LOG_FILE:"
    tail -n 30 "$LOG_FILE" || true
    exit 1
  fi

  VITE_PID="$(find_project_vite_pid)"
  if [[ -n "$VITE_PID" ]]; then
    ASSIGNED_PORT="$(find_port_for_pid "$VITE_PID")"
  fi

  if [[ -z "$ASSIGNED_PORT" ]] && [[ -f "$LOG_FILE" ]]; then
    local esc
    esc=$'\033'
    ASSIGNED_PORT="$(
      LC_ALL=C sed -E "s/${esc}\\[[0-9;]*[mK]//g" "$LOG_FILE" 2>/dev/null \
        | sed -n 's/.*Local:[[:space:]]*http:\/\/localhost:\([0-9][0-9]*\).*/\1/p' \
        | head -n 1 || true
    )"
  fi

  if [[ -n "$ASSIGNED_PORT" ]]; then
    break
  fi
  sleep 0.5
done

if [[ -z "$ASSIGNED_PORT" ]]; then
  echo "Timed out waiting for ASTRAEUS dev server port. Check $LOG_FILE"
  exit 1
fi

write_lock_file "$ROOT_PID" "${VITE_PID:-$ROOT_PID}" "$ASSIGNED_PORT"
TARGET_URL="http://localhost:$ASSIGNED_PORT"
echo "ASTRAEUS is live at $TARGET_URL (PID $ROOT_PID)"
open_url "$TARGET_URL"

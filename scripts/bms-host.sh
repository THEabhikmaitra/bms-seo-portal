#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# BMS SEO Portal - All-in-One macOS / Linux Host Controller
set -euo pipefail

ACTION="${1:-open}"
APP_PORT="${PORT:-3000}"
HTTPS_PORT="${BMS_HTTPS_PORT:-3443}"
PG_PORT="${POSTGRES_PORT:-5432}"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BMS_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
LOG_DIR="${BMS_ROOT}/logs"
STOPPED_FLAG="${BMS_ROOT}/.host-stopped"
UPDATING_FLAG="${BMS_ROOT}/.bms-updating"
WEB_PID_FILE="${LOG_DIR}/bms-server.pid"
HTTPS_PID_FILE="${LOG_DIR}/bms-https.pid"

mkdir -p "$LOG_DIR"

log_msg() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" >> "${LOG_DIR}/host-controller.log"
}

is_port_open() {
  node -e "const s=require('net').connect($1,'127.0.0.1');s.on('connect',()=>{s.destroy();process.exit(0)});s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),500)" >/dev/null 2>&1
}

is_health_ok() {
  node -e "fetch('http://127.0.0.1:${APP_PORT}/api/health').then(r=>r.json()).then(d=>process.exit(d.status==='ok'?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1
}

get_lan_ip() {
  if [ "$(uname -s)" = "Darwin" ]; then
    ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || ifconfig | awk '/inet / && $2 != "127.0.0.1" && $2 !~ /^169\.254\./ {print $2; exit}' || echo "127.0.0.1"
  else
    hostname -I 2>/dev/null | awk '{print $1}' || echo "127.0.0.1"
  fi
}

ensure_postgres() {
  if is_port_open "$PG_PORT"; then
    return 0
  fi
  if command -v brew >/dev/null 2>&1; then
    brew services start postgresql@17 >/dev/null 2>&1 || brew services start postgresql >/dev/null 2>&1 || true
  fi
  if ! is_port_open "$PG_PORT" && command -v docker >/dev/null 2>&1; then
    (cd "$BMS_ROOT" && docker compose up -d postgres >/dev/null 2>&1) || true
  fi
  for _ in $(seq 1 25); do
    if is_port_open "$PG_PORT"; then
      log_msg "PostgreSQL ready on :${PG_PORT}."
      return 0
    fi
    sleep 0.5
  done
  log_msg "PostgreSQL not listening on :${PG_PORT}."
  return 0
}

ensure_next() {
  if is_health_ok; then
    return 0
  fi
  cd "$BMS_ROOT"
  if [ -f "${BMS_ROOT}/scripts/prestart.mjs" ]; then
    node "${BMS_ROOT}/scripts/prestart.mjs" >> "${LOG_DIR}/server.log" 2>&1 || true
  fi
  export NODE_ENV=production
  export PORT="$APP_PORT"
  export HOSTNAME="0.0.0.0"
  nohup node "${BMS_ROOT}/node_modules/next/dist/bin/next" start -H 0.0.0.0 -p "$APP_PORT" \
    >> "${LOG_DIR}/server.log" 2>> "${LOG_DIR}/server.err.log" &
  echo $! > "$WEB_PID_FILE"

  for _ in $(seq 1 40); do
    if is_health_ok; then
      log_msg "BMS Next.js online on 0.0.0.0:${APP_PORT}."
      return 0
    fi
    sleep 0.5
  done
  log_msg "Timed out waiting for /api/health."
  return 1
}

ensure_https_proxy() {
  if is_port_open "$HTTPS_PORT"; then
    return 0
  fi
  if [ ! -f "${BMS_ROOT}/.bms-certs/bms-server.pfx" ] && [ -f "${BMS_ROOT}/scripts/setup-lan-https.sh" ]; then
    bash "${BMS_ROOT}/scripts/setup-lan-https.sh" >> "${LOG_DIR}/https-proxy.log" 2>&1 || true
  fi
  if [ ! -f "${BMS_ROOT}/.bms-certs/bms-server.pfx" ]; then
    return 0
  fi
  cd "$BMS_ROOT"
  export PORT="$APP_PORT"
  export BMS_HTTPS_PORT="$HTTPS_PORT"
  nohup node "${BMS_ROOT}/scripts/https-proxy.mjs" >> "${LOG_DIR}/https-proxy.log" 2>> "${LOG_DIR}/https-proxy.err.log" &
  echo $! > "$HTTPS_PID_FILE"
  sleep 1
}

start_all() {
  rm -f "$STOPPED_FLAG"
  ensure_postgres
  ensure_next
  ensure_https_proxy
}

stop_all() {
  date -u +%Y-%m-%dT%H:%M:%SZ > "$STOPPED_FLAG"
  for pf in "$WEB_PID_FILE" "$HTTPS_PID_FILE"; do
    if [ -f "$pf" ]; then
      PID_VAL="$(cat "$pf" 2>/dev/null || true)"
      if [ -n "$PID_VAL" ]; then
        kill "$PID_VAL" >/dev/null 2>&1 || true
      fi
      rm -f "$pf"
    fi
  done
  if command -v lsof >/dev/null 2>&1; then
    for p in "$APP_PORT" "$HTTPS_PORT"; do
      for pid in $(lsof -tiTCP:"$p" -sTCP:LISTEN 2>/dev/null || true); do
        kill "$pid" >/dev/null 2>&1 || true
      done
    done
  fi
}

open_app() {
  start_all
  local TARGET_URL="http://localhost:${APP_PORT}"
  if [ "$(uname -s)" = "Darwin" ]; then
    if [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]; then
      nohup "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --app="$TARGET_URL" >/dev/null 2>&1 &
    elif [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
      nohup "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" --app="$TARGET_URL" >/dev/null 2>&1 &
    else
      open "$TARGET_URL"
    fi
  else
    xdg-open "$TARGET_URL" >/dev/null 2>&1 || true
  fi
}

case "$ACTION" in
  start) start_all ;;
  stop) stop_all ;;
  restart)
    stop_all
    sleep 1
    start_all
    ;;
  open) open_app ;;
  boot)
    rm -f "$STOPPED_FLAG"
    start_all
    while true; do
      sleep 25
      if [ -f "$STOPPED_FLAG" ] || [ -f "$UPDATING_FLAG" ]; then
        continue
      fi
      is_port_open "$PG_PORT" || ensure_postgres
      is_health_ok || ensure_next
      is_port_open "$HTTPS_PORT" || ensure_https_proxy
    done
    ;;
  status)
    LAN_IP="$(get_lan_ip)"
    PG_UP="$(is_port_open "$PG_PORT" && echo true || echo false)"
    WEB_UP="$(is_health_ok && echo true || echo false)"
    TLS_UP="$(is_port_open "$HTTPS_PORT" && echo true || echo false)"
    printf '{"pgRunning":%s,"webRunning":%s,"httpsRunning":%s,"httpUrl":"http://%s:%s","httpsUrl":"https://bms.local:%s"}\n' \
      "$PG_UP" "$WEB_UP" "$TLS_UP" "$LAN_IP" "$APP_PORT" "$HTTPS_PORT"
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status|open|boot}" >&2
    exit 1
    ;;
esac

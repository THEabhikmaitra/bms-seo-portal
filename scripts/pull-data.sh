#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Pull complete own-server JSON snapshot (links, projects, users, targets, domains)
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:3000}"
ADMIN_USER="${2:-}"
ADMIN_PASS="${3:-}"
OUT_FILE="${4:-backups/bms-data-$(date +%F_%H-%M-%S).json}"

if [ -z "$ADMIN_USER" ] || [ -z "$ADMIN_PASS" ]; then
  echo "Usage: $0 [BASE_URL] <ADMIN_USER> <ADMIN_PASS> [OUT_FILE]" >&2
  exit 1
fi

mkdir -p "$(dirname "$OUT_FILE")"
COOKIE_JAR=$(mktemp)
trap 'rm -f "$COOKIE_JAR"' EXIT

LOGIN_JSON=$(curl -fsS -c "$COOKIE_JAR" -X POST "${BASE_URL}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"username\":\"${ADMIN_USER}\",\"password\":\"${ADMIN_PASS}\",\"gps\":{\"latitude\":null,\"longitude\":null,\"accuracy\":null,\"gpsSource\":\"http_lan_fallback\"}}")

if echo "$LOGIN_JSON" | grep -q '"requires2fa":true'; then
  echo "2FA enabled on Admin account. Download directly from Admin Panel -> Security & 2FA." >&2
  exit 1
fi

curl -fsS -b "$COOKIE_JAR" "${BASE_URL}/api/admin/backup?download=1" -o "$OUT_FILE"
echo "Pulled BMS data snapshot -> ${OUT_FILE}"

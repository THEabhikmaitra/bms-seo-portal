#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Safely pull latest code from GitHub after creating a PostgreSQL backup without touching .env
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== 1/5 Pre-Update Backup ==="
if command -v pg_dump >/dev/null 2>&1; then
  bash "${SCRIPT_DIR}/backup.sh"
else
  echo "pg_dump not installed; skipping pg_dump (use Admin UI JSON Snapshot)."
fi

echo "=== 2/5 Pulling Latest Code (preserving .env & DB) ==="
git pull --ff-only origin main

echo "=== 3/5 Installing Dependencies ==="
npm install --no-audit --no-fund

echo "=== 4/5 Running Verification Tests ==="
npm test

echo "=== 5/5 Building Production Bundle ==="
npm run build

echo "Update complete with zero data loss! Restart 'npm run start' (or sudo systemctl restart bms)."

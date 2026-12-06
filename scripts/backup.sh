#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# BMS SEO Portal — PostgreSQL Backup Script (Linux / macOS)
set -euo pipefail

OUT_DIR="${1:-backups}"
KEEP_DAYS="${2:-14}"

if [ ! -f .env ]; then
  echo "Error: .env not found. Run from BMS root." >&2
  exit 1
fi

DB_URL=$(grep -E '^DATABASE_URL=' .env | head -n1 | cut -d'=' -f2- | tr -d '"' | tr -d '\r')
if [ -z "$DB_URL" ]; then
  echo "Error: DATABASE_URL missing in .env." >&2
  exit 1
fi

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "Error: pg_dump not installed. Use Admin UI -> Download JSON Backup instead." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
STAMP=$(date +%F_%H-%M-%S)
OUT_FILE="${OUT_DIR}/bms_db_${STAMP}.dump"

echo "Creating PostgreSQL backup: ${OUT_FILE}"
pg_dump --dbname="$DB_URL" -F c -f "$OUT_FILE"

if [ "$KEEP_DAYS" -gt 0 ]; then
  find "$OUT_DIR" -name 'bms_db_*.dump' -type f -mtime +"$KEEP_DAYS" -delete
fi

echo "Backup finished: ${OUT_FILE}"

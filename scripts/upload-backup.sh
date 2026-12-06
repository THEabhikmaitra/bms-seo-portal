#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Abhik Maitra (https://theabhikmaitra.com)
# Creates a PostgreSQL .dump backup, optionally AES-256-GCM encrypts it, and uploads to NAS / USB / S3 / R2 / rclone remote.
set -euo pipefail

TARGET="${1:-}"
DESTINATION="${2:-}"
INPUT_FILE="${3:-}"
ENCRYPT_FLAG="${4:-}"

if [ -z "$TARGET" ] || [ -z "$DESTINATION" ]; then
  echo "Usage: $0 <nas|s3|rclone> <DESTINATION> [INPUT_FILE] [--encrypt]" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ -z "$INPUT_FILE" ] || [ "$INPUT_FILE" = "--encrypt" ]; then
  if [ "$INPUT_FILE" = "--encrypt" ]; then
    ENCRYPT_FLAG="--encrypt"
  fi
  bash "${SCRIPT_DIR}/backup.sh"
  INPUT_FILE=$(ls -1t backups/bms_db_*.dump | head -n1)
fi

UPLOAD_PATH="$INPUT_FILE"
if [ "$ENCRYPT_FLAG" = "--encrypt" ]; then
  if [ -z "${BACKUP_PASSPHRASE:-}" ]; then
    echo "Error: set BACKUP_PASSPHRASE env var when using --encrypt." >&2
    exit 1
  fi
  UPLOAD_PATH="${INPUT_FILE}.enc"
  node -e '
    const fs = require("fs");
    const crypto = require("crypto");
    const [inPath, outPath] = process.argv.slice(1);
    const key = crypto.createHash("sha256").update(process.env.BACKUP_PASSPHRASE).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const plain = fs.readFileSync(inPath);
    const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    fs.writeFileSync(outPath, Buffer.concat([Buffer.from("BMSENC1"), iv, tag, ct]));
  ' "$INPUT_FILE" "$UPLOAD_PATH"
  echo "Encrypted backup -> ${UPLOAD_PATH}"
fi

case "$TARGET" in
  nas)
    mkdir -p "$DESTINATION"
    cp "$UPLOAD_PATH" "$DESTINATION/"
    echo "Copied backup -> ${DESTINATION}"
    ;;
  s3)
    if [ -n "${S3_ENDPOINT_URL:-}" ]; then
      aws s3 cp "$UPLOAD_PATH" "$DESTINATION" --endpoint-url "$S3_ENDPOINT_URL"
    else
      aws s3 cp "$UPLOAD_PATH" "$DESTINATION"
    fi
    echo "Uploaded to S3/R2 -> ${DESTINATION}"
    ;;
  rclone)
    rclone copy "$UPLOAD_PATH" "$DESTINATION"
    echo "Uploaded via rclone -> ${DESTINATION}"
    ;;
  *)
    echo "Unsupported target: $TARGET (use nas, s3, or rclone)" >&2
    exit 1
    ;;
esac

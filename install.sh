#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Abhik Maitra (https://theabhikmaitra.com)
set -euo pipefail

echo "=== BMS SEO Portal - Linux/macOS First-Time Installer ==="

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required." >&2
  exit 1
fi

if [ ! -f .env ]; then
  cp .env.example .env
  SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  if sed --version >/dev/null 2>&1; then
    sed -i "s|^JWT_SECRET=.*|JWT_SECRET=${SECRET}|" .env
  else
    sed -i '' "s|^JWT_SECRET=.*|JWT_SECRET=${SECRET}|" .env
  fi
  echo "Created .env with generated JWT_SECRET."
fi

if command -v docker >/dev/null 2>&1; then
  echo "Starting PostgreSQL 17 via Docker Compose..."
  docker compose up -d
else
  echo "Docker not found. Ensure local PostgreSQL 17 is running (or configure it in /setup)."
fi

npm install
npm run build

echo ""
echo "Ready! Starting server on http://localhost:3000"
echo "Open http://localhost:3000/setup in your browser to complete First-Time Setup."
npm run start

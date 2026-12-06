#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Safely pull latest code from GitHub without overwriting .env or PostgreSQL data
set -euo pipefail

echo "=== Updating BMS SEO Portal (preserving .env & PostgreSQL) ==="
git pull --ff-only origin main
npm install
npm test
npm run build
echo "Update ready. Restart your 'npm run start' server (or sudo systemctl restart bms)."

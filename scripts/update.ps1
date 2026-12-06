# SPDX-License-Identifier: MIT
# Safely pull latest code from GitHub without overwriting .env or PostgreSQL data
$ErrorActionPreference = "Stop"

Write-Host "=== Updating BMS SEO Portal (preserving .env & PostgreSQL) ===" -ForegroundColor Cyan
git pull --ff-only origin main
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm.cmd install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm.cmd test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm.cmd run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Update ready. Restart your 'npm.cmd run start' server." -ForegroundColor Green

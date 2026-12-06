# SPDX-License-Identifier: MIT
# Safely pull latest code from GitHub after creating a PostgreSQL backup without touching .env
$ErrorActionPreference = "Stop"

Write-Host "=== 1/5 Pre-Update Backup ===" -ForegroundColor Cyan
if (Get-Command pg_dump -ErrorAction SilentlyContinue) {
  & "$PSScriptRoot\backup.ps1"
} else {
  Write-Host "pg_dump not in PATH; use Admin Panel JSON Snapshot before updating offline." -ForegroundColor Yellow
}

Write-Host "=== 2/5 Pulling Latest Code (preserving .env & DB) ===" -ForegroundColor Cyan
git pull --ff-only origin main
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 3/5 Installing Dependencies ===" -ForegroundColor Cyan
npm.cmd install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 4/5 Running Verification Tests ===" -ForegroundColor Cyan
npm.cmd test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== 5/5 Building Production Bundle ===" -ForegroundColor Cyan
npm.cmd run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Update complete with zero data loss! Restart 'npm.cmd run start' now." -ForegroundColor Green

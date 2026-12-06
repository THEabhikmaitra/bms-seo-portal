# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Abhik Maitra (https://theabhikmaitra.com)
$ErrorActionPreference = "Stop"

Write-Host "=== BMS SEO Portal - Windows First-Time Installer ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Error "Node.js 20+ is required. Install from https://nodejs.org/"
}

if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  $secret = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  $content = (Get-Content ".env" -Raw) -replace "JWT_SECRET=.*", "JWT_SECRET=$secret"
  [System.IO.File]::WriteAllText((Join-Path (Get-Location) ".env"), $content, [System.Text.UTF8Encoding]::new($false))
  Write-Host "Created .env with generated JWT_SECRET." -ForegroundColor Green
}

if (Get-Command docker -ErrorAction SilentlyContinue) {
  Write-Host "Starting PostgreSQL 17 via Docker Compose..." -ForegroundColor Yellow
  docker compose up -d
} else {
  Write-Host "Docker not found. Ensure local PostgreSQL 17 is running (or configure it in /setup)." -ForegroundColor Yellow
}

Write-Host "Installing dependencies..." -ForegroundColor Cyan
npm.cmd install

Write-Host "Building Next.js production bundle..." -ForegroundColor Cyan
npm.cmd run build

Write-Host ""
Write-Host "Ready! Starting server on http://localhost:3000" -ForegroundColor Green
Write-Host "Open http://localhost:3000/setup in your browser to complete First-Time Setup." -ForegroundColor Cyan
Write-Host "Tip: Run .\BMS-Setup.cmd once for Boot Auto-Start, System Tray, Firewall TCP 3000 & Desktop App." -ForegroundColor Yellow
npm.cmd run start

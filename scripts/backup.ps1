# SPDX-License-Identifier: MIT
# BMS SEO Portal - PostgreSQL Backup Script (Windows PowerShell)
param(
  [string]$OutDir = "backups",
  [int]$KeepDays = 14
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path ".env")) {
  Write-Error ".env not found in current folder. Run from BMS root."
}

$dbLine = (Select-String -Path ".env" -Pattern "^DATABASE_URL=" | Select-Object -First 1).Line
if (-not $dbLine) {
  Write-Error "DATABASE_URL missing from .env."
}
$dbUrl = ($dbLine -replace "^DATABASE_URL=", "").Trim().Trim('"')

if (-not (Get-Command pg_dump -ErrorAction SilentlyContinue)) {
  Write-Error "pg_dump CLI not found in PATH. Install PostgreSQL 17 client tools or use Admin UI JSON Backup."
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
$outFile = Join-Path $OutDir "bms_db_$stamp.dump"

Write-Host "Creating PostgreSQL custom-format backup: $outFile" -ForegroundColor Cyan
pg_dump --dbname="$dbUrl" -F c -f "$outFile"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if ($KeepDays -gt 0) {
  $cutoff = (Get-Date).AddDays(-$KeepDays)
  Get-ChildItem -Path $OutDir -Filter "bms_db_*.dump" |
    Where-Object { $_.LastWriteTime -lt $cutoff } |
    Remove-Item -Force
}

Write-Host "Backup completed cleanly ($((Get-Item $outFile).Length) bytes)." -ForegroundColor Green

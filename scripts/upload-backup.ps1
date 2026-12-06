# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Abhik Maitra (https://theabhikmaitra.com)
# Creates a PostgreSQL .dump backup, optionally AES-256-GCM encrypts it, and uploads to NAS / USB / S3 / R2 / rclone remote.
param(
  [ValidateSet("nas", "s3", "rclone")]
  [Parameter(Mandatory = $true)][string]$Target,
  [Parameter(Mandatory = $true)][string]$Destination,
  [string]$InputFile = "",
  [string]$EndpointUrl = "",
  [switch]$Encrypt,
  [string]$PassphraseEnvVar = "BACKUP_PASSPHRASE"
)

$ErrorActionPreference = "Stop"

if (-not $InputFile) {
  & "$PSScriptRoot\backup.ps1"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  $latest = Get-ChildItem -Path "backups" -Filter "bms_db_*.dump" | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $latest) { Write-Error "No backup file found in backups/"; }
  $InputFile = $latest.FullName
}

if (-not (Test-Path $InputFile)) {
  Write-Error "Backup file not found: $InputFile"
}

$uploadPath = $InputFile
if ($Encrypt) {
  $pass = [Environment]::GetEnvironmentVariable($PassphraseEnvVar)
  if (-not $pass) {
    Write-Error "Encryption requested (-Encrypt), but environment variable '$PassphraseEnvVar' is empty."
  }
  $uploadPath = "$InputFile.enc"
  node -e '
    const fs = require("fs");
    const crypto = require("crypto");
    const [inPath, outPath, envName] = process.argv.slice(1);
    const key = crypto.createHash("sha256").update(process.env[envName]).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const plain = fs.readFileSync(inPath);
    const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
    const tag = cipher.getAuthTag();
    fs.writeFileSync(outPath, Buffer.concat([Buffer.from("BMSENC1"), iv, tag, ct]));
  ' "$InputFile" "$uploadPath" "$PassphraseEnvVar"
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Encrypted backup -> $uploadPath" -ForegroundColor Cyan
}

switch ($Target) {
  "nas" {
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    Copy-Item -Path $uploadPath -Destination $Destination -Force
    Write-Host "Copied backup -> $Destination" -ForegroundColor Green
  }
  "s3" {
    if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
      Write-Error "AWS CLI ('aws') not found. Install AWS CLI v2 for S3/R2/B2 uploads."
    }
    if ($EndpointUrl) {
      aws s3 cp "$uploadPath" "$Destination" --endpoint-url "$EndpointUrl"
    } else {
      aws s3 cp "$uploadPath" "$Destination"
    }
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host "Uploaded to S3/R2 -> $Destination" -ForegroundColor Green
  }
  "rclone" {
    if (-not (Get-Command rclone -ErrorAction SilentlyContinue)) {
      Write-Error "rclone CLI not found. Install rclone to upload to Google Drive, OneDrive, Dropbox, or SFTP."
    }
    rclone copy "$uploadPath" "$Destination"
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Write-Host "Uploaded via rclone -> $Destination" -ForegroundColor Green
  }
}

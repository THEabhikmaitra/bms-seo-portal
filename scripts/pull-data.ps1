# SPDX-License-Identifier: MIT
# Pull complete own-server JSON snapshot (links, projects, users, targets, domains) via Admin credentials
param(
  [string]$BaseUrl = "http://127.0.0.1:3000",
  [Parameter(Mandatory = $true)][string]$AdminUser,
  [Parameter(Mandatory = $true)][string]$AdminPassword,
  [string]$OutFile = ""
)

$ErrorActionPreference = "Stop"

if (-not $OutFile) {
  New-Item -ItemType Directory -Force -Path "backups" | Out-Null
  $OutFile = Join-Path "backups" ("bms-data-" + (Get-Date -Format "yyyy-MM-dd_HH-mm-ss") + ".json")
}

$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$loginBody = @{
  username = $AdminUser
  password = $AdminPassword
  gps = @{
    latitude = $null
    longitude = $null
    accuracy = $null
    gpsSource = "http_lan_fallback"
  }
} | ConvertTo-Json -Depth 4

$loginRes = Invoke-RestMethod -Uri "$BaseUrl/api/auth/login" -Method POST -Body $loginBody -ContentType "application/json" -WebSession $session
if ($loginRes.requires2fa) {
  Write-Error "2FA enabled on this Admin account. Download from Admin Panel -> Security & 2FA -> Export JSON Snapshot."
}

$dataRes = Invoke-WebRequest -Uri "$BaseUrl/api/admin/backup?download=1" -WebSession $session -UseBasicParsing
[System.IO.File]::WriteAllText((Resolve-Path ".").Path + "\" + $OutFile, $dataRes.Content, [System.Text.UTF8Encoding]::new($false))
Write-Host "Pulled BMS data snapshot -> $OutFile" -ForegroundColor Green

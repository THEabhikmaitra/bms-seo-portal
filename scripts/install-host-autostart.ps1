<#
.SYNOPSIS
  Installs BMS SEO Portal All-in-One Windows Boot Autostart, Firewall Rules, System Tray, and Desktop Shortcuts.
#>
param(
  [ValidateSet("PrepareUser", "InstallSystem", "All")]
  [string]$Phase = "All"
)

$ErrorActionPreference = "Stop"
$BmsRoot = Split-Path -Parent $PSScriptRoot
$HostConfigFile = Join-Path $BmsRoot ".host-paths.json"
$LaunchVbs = Join-Path $PSScriptRoot "bms-launch.vbs"
$TrayVbs = Join-Path $PSScriptRoot "bms-tray.vbs"
$HostPs1 = Join-Path $PSScriptRoot "bms-host.ps1"
$InstallCmd = Join-Path $PSScriptRoot "Install-BMS-Host-Autostart.cmd"

function Get-ResolvedPathsForUser {
  $pgBase = Join-Path $env:LOCALAPPDATA "bms-pg17"
  if (-not (Test-Path (Join-Path $pgBase "data\PG_VERSION"))) {
    $found = Get-ChildItem "C:\Users" -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { Join-Path $_.FullName "AppData\Local\bms-pg17" } |
      Where-Object { Test-Path (Join-Path $_ "data\PG_VERSION") } |
      Select-Object -First 1
    if ($found) { $pgBase = $found }
  }
  $pgBin = Join-Path $pgBase "pgsql\bin"
  $pgData = Join-Path $pgBase "data"
  $nodeCmd = Get-Command "node.exe" -ErrorAction SilentlyContinue
  $nodeExe = if ($nodeCmd) { $nodeCmd.Source } else { "$env:ProgramFiles\nodejs\node.exe" }
  $ownerUser = "$env:USERDOMAIN\$env:USERNAME"

  return [ordered]@{
    bmsRoot   = $BmsRoot
    port      = 3000
    pgPort    = 5432
    pgBin     = $pgBin
    pgData    = $pgData
    nodeExe   = $nodeExe
    iconPath  = (Join-Path $BmsRoot "public\favicon.ico")
    ownerUser = $ownerUser
  }
}

function Invoke-PrepareUserPhase {
  $cfg = Get-ResolvedPathsForUser
  $cfg | ConvertTo-Json -Depth 3 | Set-Content -Path $HostConfigFile -Encoding UTF8

  $iconDir = Join-Path $env:LOCALAPPDATA "BMS"
  if (-not (Test-Path $iconDir)) { New-Item -ItemType Directory -Path $iconDir -Force | Out-Null }
  $cachedIcon = Join-Path $iconDir "bms.ico"
  if (Test-Path $cfg.iconPath) {
    Copy-Item -Path $cfg.iconPath -Destination $cachedIcon -Force
  }

  # Build native Windows EXE & generate LAN HTTPS certs cleanly if possible
  $lanCertScript = Join-Path $PSScriptRoot "setup-lan-https.ps1"
  if (Test-Path $lanCertScript) {
    try { & $lanCertScript } catch { Write-Host "[WARN] HTTPS cert prep: $($_.Exception.Message)" -ForegroundColor Yellow }
  }
  $exeBuilder = Join-Path $PSScriptRoot "build-desktop-exe.ps1"
  $nativeExe = Join-Path $BmsRoot "dist-desktop\BMS-SEO-Portal.exe"
  if (Test-Path $exeBuilder) {
    try { & $exeBuilder } catch { Write-Host "[WARN] Native EXE build skipped: $($_.Exception.Message)" -ForegroundColor Yellow }
  }
  $useNativeExe = Test-Path $nativeExe

  $ws = New-Object -ComObject WScript.Shell
  $desktopDir = [Environment]::GetFolderPath("Desktop")
  $startPrograms = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
  $bmsFolder = Join-Path $startPrograms "BMS SEO Portal"
  $startupDir = [Environment]::GetFolderPath("Startup")

  if (-not (Test-Path $bmsFolder)) {
    New-Item -ItemType Directory -Path $bmsFolder -Force | Out-Null
  }

  # 1. Desktop App Shortcut (Native compiled EXE or silent VBS fallback)
  foreach ($dir in @($desktopDir, $startPrograms, $bmsFolder)) {
    $lnk = $ws.CreateShortcut((Join-Path $dir "BMS SEO Portal.lnk"))
    if ($useNativeExe) {
      $lnk.TargetPath = $nativeExe
      $lnk.Arguments = ""
      $lnk.IconLocation = "$nativeExe,0"
    } else {
      $lnk.TargetPath = "wscript.exe"
      $lnk.Arguments = "//B //NoLogo `"$LaunchVbs`""
      if (Test-Path $cachedIcon) { $lnk.IconLocation = $cachedIcon }
    }
    $lnk.WorkingDirectory = $BmsRoot
    $lnk.Description = "Start and Open BMS SEO Portal"
    $lnk.Save()
  }

  # 2. System Tray Shortcut in Start Menu + Startup folder
  foreach ($dir in @($bmsFolder, $startupDir)) {
    $trayLnk = $ws.CreateShortcut((Join-Path $dir "BMS SEO Portal Tray.lnk"))
    if ($useNativeExe) {
      $trayLnk.TargetPath = $nativeExe
      $trayLnk.Arguments = "--tray"
      $trayLnk.IconLocation = "$nativeExe,0"
    } else {
      $trayLnk.TargetPath = "wscript.exe"
      $trayLnk.Arguments = "//B //NoLogo `"$TrayVbs`""
      if (Test-Path $cachedIcon) { $trayLnk.IconLocation = $cachedIcon }
    }
    $trayLnk.WorkingDirectory = $BmsRoot
    $trayLnk.Description = "BMS SEO Portal Host Control Tray"
    $trayLnk.Save()
  }

  # 3. Repair Autostart & Firewall Shortcut in Start Menu folder
  $setupLnk = $ws.CreateShortcut((Join-Path $bmsFolder "Setup Autostart & Firewall.lnk"))
  $setupLnk.TargetPath = $InstallCmd
  $setupLnk.WorkingDirectory = $BmsRoot
  $setupLnk.Description = "Install or Repair BMS Boot Autostart and Windows Firewall"
  if (Test-Path $cachedIcon) { $setupLnk.IconLocation = $cachedIcon }
  $setupLnk.Save()

  Write-Host "[OK] Desktop, Start Menu, Quick-Start Tray, and Startup shortcuts created." -ForegroundColor Green

  $envFile = Join-Path $BmsRoot ".env"
  $envExample = Join-Path $BmsRoot ".env.example"
  if ((-not (Test-Path $envFile)) -and (Test-Path $envExample)) {
    $secretBytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($secretBytes)
    $secretHex = ($secretBytes | ForEach-Object { $_.ToString("x2") }) -join ""
    $rawEnv = (Get-Content -Raw -Path $envExample) -replace "JWT_SECRET=.*", "JWT_SECRET=$secretHex"
    [System.IO.File]::WriteAllText($envFile, $rawEnv, [System.Text.UTF8Encoding]::new($false))
    Write-Host "[OK] Created .env with random JWT_SECRET." -ForegroundColor Green
  }

  if (-not (Test-Path (Join-Path $BmsRoot "node_modules\next"))) {
    Write-Host "[INFO] Installing dependencies (npm ci)..." -ForegroundColor Cyan
    Push-Location $BmsRoot
    try { & npm.cmd ci } finally { Pop-Location }
  }
  if (-not (Test-Path (Join-Path $BmsRoot ".next\BUILD_ID"))) {
    Write-Host "[INFO] Building production bundle (npm run build)..." -ForegroundColor Cyan
    Push-Location $BmsRoot
    try { & npm.cmd run build } finally { Pop-Location }
  }
}

function Invoke-InstallSystemPhase {
  if (-not (Test-Path $HostConfigFile)) {
    Invoke-PrepareUserPhase
  }
  $cfg = Get-Content -Raw -Path $HostConfigFile | ConvertFrom-Json
  $appPort = [int]$cfg.port
  $ownerUser = [string]$cfg.ownerUser

  $httpsPort = 3443
  $lanCertScript = Join-Path $PSScriptRoot "setup-lan-https.ps1"
  if (Test-Path $lanCertScript) {
    try { & $lanCertScript -TrustRootCA } catch { Write-Host "[WARN] CA trust step: $($_.Exception.Message)" -ForegroundColor Yellow }
  }

  # 1. Windows Firewall rules (All profiles: TCP 3000/3443, UDP 5353 mDNS, + Node outbound)
  $ruleNames = @(
    "BMS SEO Portal (Inbound TCP $appPort)",
    "BMS SEO Portal (Outbound TCP $appPort)",
    "BMS SEO Portal (Inbound HTTPS $httpsPort)",
    "BMS SEO Portal (Outbound HTTPS $httpsPort)",
    "BMS SEO Portal (mDNS UDP 5353)",
    "BMS SEO Portal (Node.js Outbound)"
  )
  foreach ($rn in $ruleNames) {
    Get-NetFirewallRule -DisplayName $rn -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
  }

  New-NetFirewallRule `
    -DisplayName "BMS SEO Portal (Inbound TCP $appPort)" `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $appPort `
    -Profile Any `
    -Description "Allows office LAN and configured external traffic to reach BMS SEO Portal." | Out-Null

  New-NetFirewallRule `
    -DisplayName "BMS SEO Portal (Outbound TCP $appPort)" `
    -Direction Outbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $appPort `
    -Profile Any | Out-Null

  New-NetFirewallRule `
    -DisplayName "BMS SEO Portal (Inbound HTTPS $httpsPort)" `
    -Direction Inbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $httpsPort `
    -Profile Any `
    -Description "Allows office LAN HTTPS traffic (bms.local:3443) for native PWA support." | Out-Null

  New-NetFirewallRule `
    -DisplayName "BMS SEO Portal (Outbound HTTPS $httpsPort)" `
    -Direction Outbound `
    -Action Allow `
    -Protocol TCP `
    -LocalPort $httpsPort `
    -Profile Any | Out-Null

  New-NetFirewallRule `
    -DisplayName "BMS SEO Portal (mDNS UDP 5353)" `
    -Direction Inbound `
    -Action Allow `
    -Protocol UDP `
    -LocalPort 5353 `
    -Profile Any `
    -Description "Allows mDNS resolution for bms.local on LAN." | Out-Null

  if ($cfg.nodeExe -and (Test-Path $cfg.nodeExe)) {
    New-NetFirewallRule `
      -DisplayName "BMS SEO Portal (Node.js Outbound)" `
      -Direction Outbound `
      -Action Allow `
      -Program $cfg.nodeExe `
      -Profile Any `
      -Description "Allows BMS QA HTTP checker, site metadata, and GitHub updater outbound access." | Out-Null
  }
  Write-Host "[OK] Windows Firewall configured for TCP $appPort/$httpsPort + UDP 5353 mDNS & outbound Node.js." -ForegroundColor Green

  $nativeExe = Join-Path $BmsRoot "dist-desktop\BMS-SEO-Portal.exe"
  $useNativeExe = Test-Path $nativeExe

  # 2. Boot Autostart Task (Before Windows Sign-In)
  $bootTaskName = "BMS-SEO-Portal-Boot"
  Stop-ScheduledTask -TaskName $bootTaskName -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -match 'bms-host\.ps1.*-Action boot' -or $_.CommandLine -match 'BMS-SEO-Portal\.exe.*--boot' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Unregister-ScheduledTask -TaskName $bootTaskName -Confirm:$false -ErrorAction SilentlyContinue

  $bootExec = if ($useNativeExe) { $nativeExe } else { "powershell.exe" }
  $bootArgs = if ($useNativeExe) { "--boot" } else { "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$HostPs1`" -Action boot -Port $appPort" }
  $bootAction = New-ScheduledTaskAction `
    -Execute $bootExec `
    -Argument $bootArgs `
    -WorkingDirectory $BmsRoot
  $bootTrigger = New-ScheduledTaskTrigger -AtStartup
  $bootSettings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1)

  $registeredUserS4U = $false
  if ($ownerUser) {
    try {
      $s4uPrincipal = New-ScheduledTaskPrincipal -UserId $ownerUser -LogonType S4U -RunLevel Highest
      Register-ScheduledTask `
        -TaskName $bootTaskName `
        -Action $bootAction `
        -Trigger $bootTrigger `
        -Settings $bootSettings `
        -Principal $s4uPrincipal `
        -Description "Auto-starts BMS PostgreSQL 17 and Next.js server before Windows sign-in." | Out-Null
      $registeredUserS4U = $true
      Write-Host "[OK] Boot task '$bootTaskName' registered (AtStartup / S4U as $ownerUser)." -ForegroundColor Green
    } catch {
      Write-Host "[WARN] S4U registration unavailable ($($_.Exception.Message)); falling back to SYSTEM..." -ForegroundColor Yellow
    }
  }

  if (-not $registeredUserS4U) {
    $sysPrincipal = New-ScheduledTaskPrincipal -UserId "NT AUTHORITY\SYSTEM" -LogonType ServiceAccount -RunLevel Highest
    Register-ScheduledTask `
      -TaskName $bootTaskName `
      -Action $bootAction `
      -Trigger $bootTrigger `
      -Settings $bootSettings `
      -Principal $sysPrincipal `
      -Description "Auto-starts BMS PostgreSQL 17 and Next.js server before Windows sign-in." | Out-Null
    Write-Host "[OK] Boot task '$bootTaskName' registered (AtStartup as SYSTEM)." -ForegroundColor Green
  }

  # 3. Logon System Tray Task
  if ($ownerUser) {
    $trayTaskName = "BMS-SEO-Portal-Tray"
    Unregister-ScheduledTask -TaskName $trayTaskName -Confirm:$false -ErrorAction SilentlyContinue
    $trayExec = if ($useNativeExe) { $nativeExe } else { "wscript.exe" }
    $trayArgs = if ($useNativeExe) { "--tray" } else { "//B //NoLogo `"$TrayVbs`"" }
    $trayAction = New-ScheduledTaskAction `
      -Execute $trayExec `
      -Argument $trayArgs `
      -WorkingDirectory $BmsRoot
    $trayTrigger = New-ScheduledTaskTrigger -AtLogon -User $ownerUser
    $trayPrincipal = New-ScheduledTaskPrincipal -UserId $ownerUser -LogonType Interactive -RunLevel Limited
    $traySettings = New-ScheduledTaskSettingsSet `
      -AllowStartIfOnBatteries `
      -DontStopIfGoingOnBatteries `
      -ExecutionTimeLimit ([TimeSpan]::Zero)
    Register-ScheduledTask `
      -TaskName $trayTaskName `
      -Action $trayAction `
      -Trigger $trayTrigger `
      -Settings $traySettings `
      -Principal $trayPrincipal `
      -Description "Launches BMS SEO Portal system tray control on user sign-in." | Out-Null
    Write-Host "[OK] Tray logon task '$trayTaskName' registered for $ownerUser." -ForegroundColor Green
  }
}

switch ($Phase) {
  "PrepareUser" {
    Invoke-PrepareUserPhase
  }
  "InstallSystem" {
    Invoke-InstallSystemPhase
  }
  "All" {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $pr = New-Object Security.Principal.WindowsPrincipal($id)
    Invoke-PrepareUserPhase
    $systemInstalled = $false
    if ($pr.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
      Invoke-InstallSystemPhase
      $systemInstalled = $true
    } else {
      Write-Host "Requesting Windows Administrator permission for Boot Task & Firewall..." -ForegroundColor Cyan
      try {
        $p = Start-Process -FilePath "powershell.exe" -ArgumentList @(
          "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", $MyInvocation.MyCommand.Path, "-Phase", "InstallSystem"
        ) -Verb RunAs -Wait -PassThru
        if ($p.ExitCode -eq 0) {
          $systemInstalled = $true
        } else {
          Write-Host "[WARN] Admin step exited ($($p.ExitCode)). Startup Tray still runs after login." -ForegroundColor Yellow
        }
      } catch {
        Write-Host "[WARN] UAC cancelled - pre-login Boot Task & Firewall skipped. Localhost + Startup Tray active." -ForegroundColor Yellow
      }
    }
    Write-Host "Starting BMS Database, Server, System Tray, and App..." -ForegroundColor Cyan
    if ($systemInstalled) {
      try {
        Start-ScheduledTask -TaskName "BMS-SEO-Portal-Boot" -ErrorAction Stop
      } catch {
        & $HostPs1 -Action start
      }
    } else {
      & $HostPs1 -Action start
    }
    Start-Sleep -Seconds 2
    $nativeExe = Join-Path $BmsRoot "dist-desktop\BMS-SEO-Portal.exe"
    if (Test-Path $nativeExe) {
      Start-Process -FilePath $nativeExe -ArgumentList @("--tray") -WorkingDirectory $BmsRoot
    } else {
      Start-Process -FilePath "wscript.exe" -ArgumentList @("//B", "//NoLogo", $TrayVbs) -WindowStyle Hidden
    }
    & $HostPs1 -Action open
    & $HostPs1 -Action status
  }
}

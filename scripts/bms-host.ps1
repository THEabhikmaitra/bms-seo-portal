<#
.SYNOPSIS
  BMS SEO Portal All-in-One Windows Host Controller & System Tray App
  Manages PostgreSQL 17, Next.js server (0.0.0.0:3000), Boot Supervisor, and System Tray UI.
#>
param(
  [ValidateSet("start", "stop", "restart", "status", "open", "tray", "boot")]
  [string]$Action = "open",
  [int]$Port = 3000,
  [int]$HttpsPort = 3443
)

$ErrorActionPreference = "Stop"

$BmsRoot = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $BmsRoot "logs"
$HostConfigFile = Join-Path $BmsRoot ".host-paths.json"
$StoppedSentinel = Join-Path $BmsRoot ".host-stopped"
$UpdatingSentinel = Join-Path $BmsRoot ".bms-updating"
$PidFile = Join-Path $LogDir "bms-server.pid"
$HttpsPidFile = Join-Path $LogDir "bms-https.pid"

if (-not (Test-Path $LogDir)) {
  New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

function Write-HostLog {
  param([string]$Message)
  $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
  Add-Content -Path (Join-Path $LogDir "host-controller.log") -Value "[$ts] $Message" -ErrorAction SilentlyContinue
}

function Rotate-LogIfNeeded {
  param([string]$Path, [int64]$MaxBytes = 5242880)
  if ((Test-Path $Path) -and ((Get-Item $Path).Length -gt $MaxBytes)) {
    $bak = "$Path.1"
    Move-Item -Path $Path -Destination $bak -Force -ErrorAction SilentlyContinue
  }
}

function Resolve-PgInstallation {
  $candidates = @()
  if ($env:LOCALAPPDATA) {
    $candidates += (Join-Path $env:LOCALAPPDATA "bms-pg17")
  }
  $userDirs = Get-ChildItem "C:\Users" -Directory -ErrorAction SilentlyContinue
  foreach ($u in $userDirs) {
    $candidates += (Join-Path $u.FullName "AppData\Local\bms-pg17")
  }
  foreach ($base in $candidates | Select-Object -Unique) {
    $bin = Join-Path $base "pgsql\bin"
    $data = Join-Path $base "data"
    if ((Test-Path (Join-Path $bin "pg_ctl.exe")) -and (Test-Path (Join-Path $data "PG_VERSION"))) {
      return @{ pgBin = $bin; pgData = $data }
    }
  }
  return @{ pgBin = $null; pgData = $null }
}

function Resolve-NodeExe {
  $cmd = Get-Command "node.exe" -ErrorAction SilentlyContinue
  if ($cmd -and (Test-Path $cmd.Source)) { return $cmd.Source }
  foreach ($p in @(
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe"
  )) {
    if ($p -and (Test-Path $p)) { return $p }
  }
  return "node.exe"
}

function Get-BmsHostConfig {
  $cfg = [ordered]@{
    bmsRoot  = $BmsRoot
    port     = $Port
    pgPort   = 5432
    pgBin    = $null
    pgData   = $null
    nodeExe  = Resolve-NodeExe
    iconPath = (Join-Path $BmsRoot "public\favicon.ico")
  }

  if (Test-Path $HostConfigFile) {
    try {
      $loaded = Get-Content -Raw -Path $HostConfigFile | ConvertFrom-Json
      if ($loaded.pgBin -and (Test-Path $loaded.pgBin)) { $cfg.pgBin = $loaded.pgBin }
      if ($loaded.pgData -and (Test-Path $loaded.pgData)) { $cfg.pgData = $loaded.pgData }
      if ($loaded.nodeExe -and (Test-Path $loaded.nodeExe)) { $cfg.nodeExe = $loaded.nodeExe }
      if ($loaded.pgPort) { $cfg.pgPort = [int]$loaded.pgPort }
      if ($loaded.port -and $Port -eq 3000) { $cfg.port = [int]$loaded.port }
      if ($loaded.iconPath -and (Test-Path $loaded.iconPath)) { $cfg.iconPath = $loaded.iconPath }
    } catch {}
  }

  if (-not $cfg.pgBin -or -not $cfg.pgData) {
    $pg = Resolve-PgInstallation
    $cfg.pgBin = $pg.pgBin
    $cfg.pgData = $pg.pgData
  }

  if ((-not (Test-Path $HostConfigFile)) -and $cfg.pgBin -and $cfg.pgData) {
    try {
      $cfg | ConvertTo-Json -Depth 3 | Set-Content -Path $HostConfigFile -Encoding UTF8
    } catch {}
  }

  return $cfg
}

function Test-TcpPort {
  param([string]$TargetHost = "127.0.0.1", [int]$TargetPort = 5432, [int]$TimeoutMs = 900)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect($TargetHost, $TargetPort, $null, $null)
    $ok = $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)
    if (-not $ok) { return $false }
    $client.EndConnect($iar) | Out-Null
    return $true
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Test-BmsUpdateInProgress {
  if (-not (Test-Path $UpdatingSentinel)) { return $false }
  try {
    $ageSec = ((Get-Date) - (Get-Item $UpdatingSentinel).LastWriteTime).TotalSeconds
    if ($ageSec -gt 180) {
      Remove-Item -Path $UpdatingSentinel -Force -ErrorAction SilentlyContinue
      return $false
    }
    return $true
  } catch {
    return $false
  }
}

function Test-BmsHealth {
  param([int]$AppPort = 3000)
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$AppPort/api/health" -UseBasicParsing -TimeoutSec 2
    if ($resp.StatusCode -ne 200) { return $false }
    $body = $resp.Content | ConvertFrom-Json -ErrorAction SilentlyContinue
    return ($null -ne $body -and $body.status -eq "ok")
  } catch {
    return $false
  }
}

function Get-BmsLanUrls {
  param([int]$AppPort = 3000)
  $urls = @()
  try {
    $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
      Where-Object {
        $_.IPAddress -ne "127.0.0.1" -and
        -not $_.IPAddress.StartsWith("169.254.") -and
        $_.InterfaceAlias -notmatch "vEthernet|WSL|Docker|VirtualBox|VMware|Hyper-V|Loopback|Tailscale"
      } |
      Sort-Object InterfaceMetric
    foreach ($ip in $ips) {
      $suffix = if ($AppPort -eq 80) { "" } else { ":$AppPort" }
      $urls += "http://$($ip.IPAddress)$suffix"
    }
  } catch {}
  if ($urls.Count -eq 0) {
    $urls += "http://localhost:$AppPort"
  }
  return ($urls | Select-Object -Unique)
}

function Ensure-BmsIconCached {
  param($Cfg)
  if (-not $env:LOCALAPPDATA) { return $Cfg.iconPath }
  $dir = Join-Path $env:LOCALAPPDATA "BMS"
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $dest = Join-Path $dir "bms.ico"
  if ($Cfg.iconPath -and (Test-Path $Cfg.iconPath)) {
    Copy-Item -Path $Cfg.iconPath -Destination $dest -Force -ErrorAction SilentlyContinue
  }
  return $dest
}

function Start-BmsPostgres {
  param($Cfg)
  if (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort) {
    return $true
  }
  if (-not $Cfg.pgBin -or -not $Cfg.pgData) {
    Write-HostLog "PostgreSQL 17 installation not found."
    return $false
  }
  $pgCtl = Join-Path $Cfg.pgBin "pg_ctl.exe"
  $pgLog = Join-Path $LogDir "postgres.log"
  Rotate-LogIfNeeded -Path $pgLog
  Write-HostLog "Starting PostgreSQL 17 on port $($Cfg.pgPort)..."
  $pgArgs = "start -D `"$($Cfg.pgData)`" -l `"$pgLog`" -o `"-p$($Cfg.pgPort)`" -w -t 25"
  $p = Start-Process -FilePath $pgCtl -ArgumentList $pgArgs -WindowStyle Hidden -Wait -PassThru
  if (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort) {
    Write-HostLog "PostgreSQL 17 ready."
    return $true
  }
  Write-HostLog "PostgreSQL 17 start exited with code $($p.ExitCode)."
  return $false
}

function Start-BmsNextServer {
  param($Cfg)
  $appPort = [int]$Cfg.port
  if (Test-BmsHealth -AppPort $appPort) {
    return $true
  }

  $lockCreated = $false
  $mutex = New-Object System.Threading.Mutex($false, "Local\BMS_SEO_Portal_Host_Start", [ref]$lockCreated)
  $acquired = $false
  try {
    try { $acquired = $mutex.WaitOne(15000) } catch [System.Threading.AbandonedMutexException] { $acquired = $true }
    if (Test-BmsHealth -AppPort $appPort) {
      return $true
    }
    if (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $appPort -TimeoutMs 400) {
      for ($retry = 0; $retry -lt 6; $retry++) {
        if (Test-BmsHealth -AppPort $appPort) { return $true }
        Start-Sleep -Milliseconds 300
      }
      Write-HostLog "Port $appPort is already occupied by another process (not responding to BMS /api/health)."
      return $false
    }

    $nodeExe = $Cfg.nodeExe
    $prestart = Join-Path $Cfg.bmsRoot "scripts\prestart.mjs"
    if (Test-Path $prestart) {
      Write-HostLog "Running prestart staging promotion check..."
      Start-Process -FilePath $nodeExe -ArgumentList "`"$prestart`"" -WorkingDirectory $Cfg.bmsRoot -WindowStyle Hidden -Wait | Out-Null
    }

    $nextBin = Join-Path $Cfg.bmsRoot "node_modules\next\dist\bin\next"
    if (-not (Test-Path $nextBin)) {
      Write-HostLog "Missing Next.js binary at $nextBin"
      return $false
    }

    $outLog = Join-Path $LogDir "server.log"
    $errLog = Join-Path $LogDir "server.err.log"
    Rotate-LogIfNeeded -Path $outLog
    Rotate-LogIfNeeded -Path $errLog

    $env:NODE_ENV = "production"
    $env:PORT = "$appPort"
    $env:HOSTNAME = "0.0.0.0"

    Write-HostLog "Starting Next.js production server on 0.0.0.0:$appPort..."
    $proc = Start-Process -FilePath $nodeExe `
      -ArgumentList "`"$nextBin`" start -H 0.0.0.0 -p $appPort" `
      -WorkingDirectory $Cfg.bmsRoot `
      -WindowStyle Hidden `
      -RedirectStandardOutput $outLog `
      -RedirectStandardError $errLog `
      -PassThru

    Set-Content -Path $PidFile -Value "$($proc.Id)" -Encoding ASCII

    for ($i = 0; $i -lt 50; $i++) {
      Start-Sleep -Milliseconds 500
      if (Test-BmsHealth -AppPort $appPort) {
        Write-HostLog "BMS Next.js server online (PID $($proc.Id))."
        return $true
      }
      if ($proc.HasExited) {
        Write-HostLog "BMS Next.js exited unexpectedly with code $($proc.ExitCode)."
        return $false
      }
    }
    Write-HostLog "Timed out waiting for /api/health."
    return $false
  } finally {
    if ($acquired) { try { $mutex.ReleaseMutex() } catch {} }
    $mutex.Dispose()
  }
}

function Start-BmsHttpsProxy {
  param($Cfg)
  if (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $HttpsPort -TimeoutMs 350) {
    return $true
  }
  $proxyScript = Join-Path $Cfg.bmsRoot "scripts\https-proxy.mjs"
  if (-not (Test-Path $proxyScript)) { return $false }

  $pfxFile = Join-Path $Cfg.bmsRoot ".bms-certs\bms-server.pfx"
  $certSetup = Join-Path $Cfg.bmsRoot "scripts\setup-lan-https.ps1"
  if ((-not (Test-Path $pfxFile)) -and (Test-Path $certSetup)) {
    try {
      Write-HostLog "Generating LAN HTTPS certificate..."
      & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $certSetup | Out-Null
    } catch {
      Write-HostLog "Could not generate LAN HTTPS cert: $($_.Exception.Message)"
      return $false
    }
  }
  if (-not (Test-Path $pfxFile)) { return $false }

  $outLog = Join-Path $LogDir "https-proxy.log"
  $errLog = Join-Path $LogDir "https-proxy.err.log"
  Rotate-LogIfNeeded -Path $outLog
  Rotate-LogIfNeeded -Path $errLog

  $env:PORT = "$($Cfg.port)"
  $env:BMS_HTTPS_PORT = "$HttpsPort"
  Write-HostLog "Starting LAN HTTPS/mDNS proxy on 0.0.0.0:$HttpsPort..."
  $p = Start-Process -FilePath $Cfg.nodeExe `
    -ArgumentList "`"$proxyScript`"" `
    -WorkingDirectory $Cfg.bmsRoot `
    -WindowStyle Hidden `
    -RedirectStandardOutput $outLog `
    -RedirectStandardError $errLog `
    -PassThru
  Set-Content -Path $HttpsPidFile -Value "$($p.Id)" -Encoding ASCII

  for ($i = 0; $i -lt 15; $i++) {
    Start-Sleep -Milliseconds 300
    if (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $HttpsPort -TimeoutMs 300) {
      Write-HostLog "LAN HTTPS/mDNS proxy online (PID $($p.Id))."
      return $true
    }
    if ($p.HasExited) { break }
  }
  return $false
}

function Start-BmsAll {
  param($Cfg)
  if (Test-Path $StoppedSentinel) {
    Remove-Item -Path $StoppedSentinel -Force -ErrorAction SilentlyContinue
  }
  $pgOk = Start-BmsPostgres -Cfg $Cfg
  if (-not $pgOk) { return $false }
  $webOk = Start-BmsNextServer -Cfg $Cfg
  if (-not $webOk) { return $false }
  Start-BmsHttpsProxy -Cfg $Cfg | Out-Null
  return $true
}

function Stop-BmsServices {
  param($Cfg, [switch]$MarkStopped = $true)
  $appPort = [int]$Cfg.port
  if ($MarkStopped) {
    Set-Content -Path $StoppedSentinel -Value (Get-Date).ToString("o") -Encoding ASCII
  }

  $targetPids = New-Object System.Collections.Generic.HashSet[int]
  if (Test-Path $PidFile) {
    try {
      $saved = [int]((Get-Content -Raw -Path $PidFile).Trim())
      if ($saved -gt 0) { $targetPids.Add($saved) | Out-Null }
    } catch {}
  }
  if (Test-Path $HttpsPidFile) {
    try {
      $savedH = [int]((Get-Content -Raw -Path $HttpsPidFile).Trim())
      if ($savedH -gt 0) { $targetPids.Add($savedH) | Out-Null }
    } catch {}
  }
  try {
    foreach ($listenPort in @($appPort, $HttpsPort)) {
      $conns = Get-NetTCPConnection -LocalPort $listenPort -State Listen -ErrorAction SilentlyContinue
      foreach ($c in $conns) {
        if ($c.OwningProcess -gt 0) { $targetPids.Add([int]$c.OwningProcess) | Out-Null }
      }
    }
  } catch {}

  $allStopped = $true
  foreach ($targetPid in $targetPids) {
    try {
      $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
      if ($p) {
        Write-HostLog "Stopping BMS server PID $targetPid..."
        Stop-Process -Id $targetPid -Force -ErrorAction Stop
      }
    } catch {
      $allStopped = $false
      Write-HostLog "Could not stop PID $targetPid cleanly: $($_.Exception.Message)"
    }
  }
  Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
  Remove-Item -Path $HttpsPidFile -Force -ErrorAction SilentlyContinue

  if ($Cfg.pgBin -and $Cfg.pgData -and (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort)) {
    $pgCtl = Join-Path $Cfg.pgBin "pg_ctl.exe"
    Write-HostLog "Stopping PostgreSQL 17 cleanly (fast mode)..."
    try {
      $pgProc = Start-Process -FilePath $pgCtl -ArgumentList "stop -D `"$($Cfg.pgData)`" -m fast -w -t 20" -WindowStyle Hidden -Wait -PassThru
      if ($pgProc.ExitCode -ne 0 -and (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort -TimeoutMs 350)) {
        $allStopped = $false
      }
    } catch {
      $allStopped = $false
      Write-HostLog "Could not stop PostgreSQL cleanly: $($_.Exception.Message)"
    }
  }
  return $allStopped
}

function Start-TrayIfNotRunning {
  $nativeExe = Join-Path $BmsRoot "dist-desktop\BMS-SEO-Portal.exe"
  $trayVbs = Join-Path $PSScriptRoot "bms-tray.vbs"
  foreach ($mName in @("Local\BMS_SEO_Portal_Native_Tray", "Local\BMS_SEO_Portal_Tray_SingleInstance")) {
    try {
      $m = [System.Threading.Mutex]::OpenExisting($mName)
      $m.Dispose()
      return
    } catch {}
  }
  if (Test-Path $nativeExe) {
    Start-Process -FilePath $nativeExe -ArgumentList @("--tray") -WorkingDirectory $BmsRoot
  } elseif (Test-Path $trayVbs) {
    Start-Process -FilePath "wscript.exe" -ArgumentList @("//B", "//NoLogo", $trayVbs) -WindowStyle Hidden
  }
}

function Find-AppBrowser {
  $candidates = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
  )
  foreach ($b in $candidates) {
    if ($b -and (Test-Path $b)) { return $b }
  }
  return $null
}

function Open-BmsAppWindow {
  param($Cfg, [string]$PathSuffix = "")
  $appPort = [int]$Cfg.port
  $ready = (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort) -and (Test-BmsHealth -AppPort $appPort)

  if (-not $ready) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $splash = New-Object System.Windows.Forms.Form
    $splash.Text = "BMS SEO Portal"
    $splash.Size = New-Object System.Drawing.Size(360, 120)
    $splash.StartPosition = "CenterScreen"
    $splash.FormBorderStyle = "FixedToolWindow"
    $splash.TopMost = $true
    $splash.ControlBox = $false
    $lbl = New-Object System.Windows.Forms.Label
    $lbl.Text = "Starting BMS SEO Portal (Database + Server)...`nPlease wait a moment."
    $lbl.Dock = "Fill"
    $lbl.TextAlign = "MiddleCenter"
    $lbl.Font = New-Object System.Drawing.Font("Segoe UI", 9.5)
    $splash.Controls.Add($lbl)
    $splash.Show()
    $splash.Refresh()
    [System.Windows.Forms.Application]::DoEvents()

    $ok = Start-BmsAll -Cfg $Cfg
    $splash.Close()
    $splash.Dispose()
    if (-not $ok) {
      [System.Windows.Forms.MessageBox]::Show(
        "Failed to start PostgreSQL 17 or BMS Server. Inspect logs in $LogDir",
        "BMS SEO Portal",
        [System.Windows.Forms.MessageBoxButtons]::OK,
        [System.Windows.Forms.MessageBoxIcon]::Error
      ) | Out-Null
      return
    }
  } elseif (Test-Path $StoppedSentinel) {
    Remove-Item -Path $StoppedSentinel -Force -ErrorAction SilentlyContinue
  }

  Start-TrayIfNotRunning

  $url = "http://localhost:$appPort$PathSuffix"
  $browser = Find-AppBrowser
  if ($browser) {
    Start-Process -FilePath $browser -ArgumentList @("--app=$url")
  } else {
    Start-Process -FilePath $url
  }
}

function Invoke-BmsBootSupervisor {
  param($Cfg)
  Remove-Item -Path $StoppedSentinel -Force -ErrorAction SilentlyContinue
  Write-HostLog "Boot supervisor starting..."
  Start-BmsAll -Cfg $Cfg | Out-Null

  $appPort = [int]$Cfg.port
  while ($true) {
    Start-Sleep -Seconds 25
    if ((Test-Path $StoppedSentinel) -or (Test-BmsUpdateInProgress)) { continue }
    try {
      if (-not (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort)) {
        Write-HostLog "Boot supervisor: PostgreSQL down, restarting..."
        Start-BmsPostgres -Cfg $Cfg | Out-Null
      }
      if (-not (Test-BmsHealth -AppPort $appPort)) {
        Write-HostLog "Boot supervisor: BMS server down, restarting..."
        Start-BmsNextServer -Cfg $Cfg | Out-Null
      }
      if (-not (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $HttpsPort -TimeoutMs 350)) {
        Start-BmsHttpsProxy -Cfg $Cfg | Out-Null
      }
    } catch {
      Write-HostLog "Boot supervisor error: $($_.Exception.Message)"
    }
  }
}

function Invoke-BmsTrayApp {
  param($Cfg)
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing

  $createdNew = $false
  $trayMutex = New-Object System.Threading.Mutex($true, "Local\BMS_SEO_Portal_Tray_SingleInstance", [ref]$createdNew)
  if (-not $createdNew) {
    $trayMutex.Dispose()
    return
  }

  try {
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $cachedIcon = Ensure-BmsIconCached -Cfg $Cfg
    $appPort = [int]$Cfg.port

    # Ensure server is running on logon if user has not manually stopped it
    if (-not (Test-Path $StoppedSentinel)) {
      if ((-not (Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort)) -or (-not (Test-BmsHealth -AppPort $appPort))) {
        Start-BmsAll -Cfg $Cfg | Out-Null
      }
    }

    $notify = New-Object System.Windows.Forms.NotifyIcon
    if ($cachedIcon -and (Test-Path $cachedIcon)) {
      $notify.Icon = New-Object System.Drawing.Icon($cachedIcon)
    } else {
      $notify.Icon = [System.Drawing.SystemIcons]::Application
    }
    $notify.Visible = $true

    $menu = New-Object System.Windows.Forms.ContextMenuStrip
    $statusItem = New-Object System.Windows.Forms.ToolStripMenuItem("Status: Checking...")
    $statusItem.Enabled = $false

    $openItem = New-Object System.Windows.Forms.ToolStripMenuItem("Open BMS Desktop App")
    $openItem.Font = New-Object System.Drawing.Font($openItem.Font, [System.Drawing.FontStyle]::Bold)
    $openAdminItem = New-Object System.Windows.Forms.ToolStripMenuItem("Open Admin Panel (/admin)")
    $copyLanItem = New-Object System.Windows.Forms.ToolStripMenuItem("Copy Office LAN URL")

    $startItem = New-Object System.Windows.Forms.ToolStripMenuItem("Start Server & Database")
    $restartItem = New-Object System.Windows.Forms.ToolStripMenuItem("Restart Server & Database")
    $stopItem = New-Object System.Windows.Forms.ToolStripMenuItem("Stop All Services")

    $logsItem = New-Object System.Windows.Forms.ToolStripMenuItem("View Server Logs")
    $repairItem = New-Object System.Windows.Forms.ToolStripMenuItem("Setup / Repair Boot Autostart & Firewall")
    $exitOnlyItem = New-Object System.Windows.Forms.ToolStripMenuItem("Hide Tray (Keep Server Running)")
    $exitStopItem = New-Object System.Windows.Forms.ToolStripMenuItem("Stop All & Exit")

    $menu.Items.AddRange(@(
      $statusItem,
      (New-Object System.Windows.Forms.ToolStripSeparator),
      $openItem,
      $openAdminItem,
      $copyLanItem,
      (New-Object System.Windows.Forms.ToolStripSeparator),
      $startItem,
      $restartItem,
      $stopItem,
      (New-Object System.Windows.Forms.ToolStripSeparator),
      $logsItem,
      $repairItem,
      (New-Object System.Windows.Forms.ToolStripSeparator),
      $exitOnlyItem,
      $exitStopItem
    ))
    $notify.ContextMenuStrip = $menu

    $refreshStatus = {
      $pgUp = Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $Cfg.pgPort -TimeoutMs 350
      $webUp = Test-BmsHealth -AppPort $appPort
      $lan = (Get-BmsLanUrls -AppPort $appPort)[0]
      $pgLabel = if ($pgUp) { "PG:5432 UP" } else { "PG DOWN" }
      $webLabel = if ($webUp) { "App:$appPort UP" } else { "App DOWN" }
      $statusItem.Text = "$pgLabel  |  $webLabel"
      $copyLanItem.Text = "Copy LAN URL ($lan)"
      $tip = "BMS SEO Portal - $pgLabel, $webLabel`n$lan"
      if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
      $notify.Text = $tip
    }

    $openItem.Add_Click({ Open-BmsAppWindow -Cfg $Cfg })
    $notify.Add_DoubleClick({ Open-BmsAppWindow -Cfg $Cfg })
    $openAdminItem.Add_Click({ Open-BmsAppWindow -Cfg $Cfg -PathSuffix "/admin" })
    $copyLanItem.Add_Click({
      $lan = (Get-BmsLanUrls -AppPort $appPort)[0]
      [System.Windows.Forms.Clipboard]::SetText($lan)
      $notify.ShowBalloonTip(2500, "BMS SEO Portal", "Copied Office URL: $lan", [System.Windows.Forms.ToolTipIcon]::Info)
    })

    $startItem.Add_Click({
      Start-BmsAll -Cfg $Cfg | Out-Null
      & $refreshStatus
      $notify.ShowBalloonTip(2500, "BMS SEO Portal", "PostgreSQL 17 and BMS Server are running.", [System.Windows.Forms.ToolTipIcon]::Info)
    })
    $restartItem.Add_Click({
      $stoppedOk = Stop-BmsServices -Cfg $Cfg -MarkStopped:$false
      if (-not $stoppedOk) {
        Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile","-ExecutionPolicy","Bypass","-WindowStyle","Hidden","-File",$PSCommandPath,"-Action","restart","-Port","$appPort") -Verb RunAs -Wait
      } else {
        Start-Sleep -Milliseconds 700
        Start-BmsAll -Cfg $Cfg | Out-Null
      }
      & $refreshStatus
      $notify.ShowBalloonTip(2500, "BMS SEO Portal", "Server & Database restarted cleanly.", [System.Windows.Forms.ToolTipIcon]::Info)
    })
    $stopItem.Add_Click({
      $stoppedOk = Stop-BmsServices -Cfg $Cfg -MarkStopped
      if (-not $stoppedOk) {
        Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile","-ExecutionPolicy","Bypass","-WindowStyle","Hidden","-File",$PSCommandPath,"-Action","stop","-Port","$appPort") -Verb RunAs -Wait
      }
      & $refreshStatus
      $notify.ShowBalloonTip(2500, "BMS SEO Portal", "All BMS services stopped cleanly.", [System.Windows.Forms.ToolTipIcon]::Warning)
    })
    $logsItem.Add_Click({
      $logFile = Join-Path $LogDir "server.log"
      if (-not (Test-Path $logFile)) { New-Item -ItemType File -Path $logFile -Force | Out-Null }
      Start-Process "notepad.exe" -ArgumentList @($logFile)
    })
    $repairItem.Add_Click({
      $installer = Join-Path $PSScriptRoot "Install-BMS-Host-Autostart.cmd"
      if (Test-Path $installer) {
        Start-Process -FilePath $installer -Verb RunAs
      }
    })

    $appCtx = New-Object System.Windows.Forms.ApplicationContext
    $timer = New-Object System.Windows.Forms.Timer
    $timer.Interval = 10000
    $timer.Add_Tick($refreshStatus)
    $timer.Start()
    & $refreshStatus

    $exitOnlyItem.Add_Click({
      $timer.Stop()
      $notify.Visible = $false
      $appCtx.ExitThread()
    })
    $exitStopItem.Add_Click({
      $timer.Stop()
      $stoppedOk = Stop-BmsServices -Cfg $Cfg -MarkStopped
      if (-not $stoppedOk) {
        Start-Process -FilePath "powershell.exe" -ArgumentList @("-NoProfile","-ExecutionPolicy","Bypass","-WindowStyle","Hidden","-File",$PSCommandPath,"-Action","stop","-Port","$appPort") -Verb RunAs -Wait
      }
      $notify.Visible = $false
      $appCtx.ExitThread()
    })

    [System.Windows.Forms.Application]::Run($appCtx)
    $notify.Dispose()
  } finally {
    try { $trayMutex.ReleaseMutex() } catch {}
    $trayMutex.Dispose()
  }
}

$cfg = Get-BmsHostConfig

switch ($Action) {
  "start" {
    if (Start-BmsAll -Cfg $cfg) { exit 0 } else { exit 1 }
  }
  "stop" {
    if (Stop-BmsServices -Cfg $cfg -MarkStopped) { exit 0 } else { exit 1 }
  }
  "restart" {
    if (-not (Stop-BmsServices -Cfg $cfg -MarkStopped:$false)) { exit 1 }
    Start-Sleep -Milliseconds 700
    if (Start-BmsAll -Cfg $cfg) { exit 0 } else { exit 1 }
  }
  "status" {
    $pgUp = Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $cfg.pgPort
    $webUp = Test-BmsHealth -AppPort ([int]$cfg.port)
    $httpsUp = Test-TcpPort -TargetHost "127.0.0.1" -TargetPort $HttpsPort -TimeoutMs 350
    $lanHttp = Get-BmsLanUrls -AppPort ([int]$cfg.port)
    $lanHttps = @("https://bms.local:$HttpsPort") + ($lanHttp | ForEach-Object { $_ -replace "^http://", "https://" -replace ":$($cfg.port)$", ":$HttpsPort" })
    [pscustomobject]@{
      pgRunning    = $pgUp
      pgPort       = $cfg.pgPort
      webRunning   = $webUp
      port         = $cfg.port
      httpsRunning = $httpsUp
      httpsPort    = $HttpsPort
      lanUrls      = $lanHttp
      lanHttpsUrls = $lanHttps
      bmsRoot      = $cfg.bmsRoot
    } | ConvertTo-Json -Depth 3
  }
  "open" {
    Open-BmsAppWindow -Cfg $cfg
  }
  "tray" {
    Invoke-BmsTrayApp -Cfg $cfg
  }
  "boot" {
    Invoke-BmsBootSupervisor -Cfg $cfg
  }
}

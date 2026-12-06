const SAFE_HOSTNAME_RE = /^[a-z0-9.-]{1,253}$/i;

export type LauncherOs = "windows" | "mac" | "linux";
export type LauncherMode = "client" | "host";

export function validateLauncherOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) {
    throw new Error("Invalid origin");
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Origin must use HTTP or HTTPS");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Origin credentials are not allowed");
  }
  const host = parsed.hostname.toLowerCase();
  if (!SAFE_HOSTNAME_RE.test(host)) {
    throw new Error("Invalid origin hostname");
  }
  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      throw new Error("Invalid origin port");
    }
  }
  return `${parsed.protocol}//${host}${parsed.port ? `:${parsed.port}` : ""}`;
}

export function buildDesktopLauncher(
  originRaw: string,
  os: LauncherOs,
  mode: LauncherMode = "client"
): {
  filename: string;
  contentType: string;
  body: string;
} {
  const origin = validateLauncherOrigin(originRaw);

  if (mode === "host" && os === "windows") {
    const body = [
      "@echo off",
      "setlocal",
      "title BMS SEO Portal - Host Auto-Start ^& System Tray Setup",
      'set "BMS_DIR="',
      'for %%D in ("%~dp0." "C:\\BMS" "%USERPROFILE%\\BMS" "%USERPROFILE%\\Desktop\\BMS") do (',
      '  if not defined BMS_DIR if exist "%%~fD\\scripts\\Install-BMS-Host-Autostart.cmd" set "BMS_DIR=%%~fD"',
      ")",
      'if not defined BMS_DIR (',
      '  echo [BMS] Could not locate the BMS host folder ^(scripts\\Install-BMS-Host-Autostart.cmd^).',
      '  echo [BMS] Run scripts\\Install-BMS-Host-Autostart.cmd directly inside your BMS server directory.',
      "  pause",
      "  exit /b 1",
      ")",
      'call "%BMS_DIR%\\scripts\\Install-BMS-Host-Autostart.cmd"',
      "exit /b %ERRORLEVEL%",
      "",
    ].join("\r\n");
    return {
      filename: "BMS-Host-Autostart-Setup.cmd",
      contentType: "application/octet-stream",
      body,
    };
  }

  if (os === "mac") {
    const body = [
      "#!/usr/bin/env bash",
      "# SPDX-License-Identifier: MIT",
      "# BMS SEO Portal — macOS Desktop App Installer & Launcher",
      `PORTAL_URL="${origin}"`,
      'APP_LAUNCHER="$HOME/Desktop/BMS SEO Portal.command"',
      'CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"',
      'EDGE="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"',
      'cat << \'EOF\' > "$APP_LAUNCHER"',
      "#!/usr/bin/env bash",
      `URL="${origin}"`,
      'if [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]; then',
      '  exec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --app="$URL"',
      'elif [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then',
      '  exec "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" --app="$URL"',
      "else",
      '  open "$URL"',
      "fi",
      "EOF",
      'chmod +x "$APP_LAUNCHER"',
      'exec "$APP_LAUNCHER"',
      "",
    ].join("\n");
    return {
      filename: "BMS-Desktop-App.command",
      contentType: "text/plain; charset=utf-8",
      body,
    };
  }

  if (os === "linux") {
    const body = [
      "[Desktop Entry]",
      "Version=1.0",
      "Type=Application",
      "Name=BMS SEO Portal",
      "Comment=Off-Page SEO & Backlink Management Portal",
      `Exec=sh -c 'if command -v google-chrome >/dev/null; then exec google-chrome --app=${origin}; elif command -v chromium >/dev/null; then exec chromium --app=${origin}; elif command -v microsoft-edge >/dev/null; then exec microsoft-edge --app=${origin}; else exec xdg-open ${origin}; fi'`,
      "Terminal=false",
      "Categories=Network;Office;",
      "StartupNotify=true",
      "",
    ].join("\n");
    return {
      filename: "bms-seo-portal.desktop",
      contentType: "application/x-desktop; charset=utf-8",
      body,
    };
  }

  const body = [
    "@echo off",
    "setlocal",
    `set "BMS_URL=${origin}"`,
    'set "ICON_DIR=%LOCALAPPDATA%\\BMS"',
    'set "ICON_PATH=%ICON_DIR%\\bms.ico"',
    'if not exist "%ICON_DIR%" mkdir "%ICON_DIR%"',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Invoke-WebRequest -Uri \'%BMS_URL%/favicon.ico\' -OutFile \'%ICON_PATH%\' -UseBasicParsing } catch {}"',
    'set "BROWSER="',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined BROWSER if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined BROWSER if exist "%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%LocalAppData%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined BROWSER if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not defined BROWSER if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not defined BROWSER (',
    '  start "" "%BMS_URL%"',
    '  exit /b 0',
    ')',
    'powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; foreach ($dir in @([Environment]::GetFolderPath(\'Desktop\'), (Join-Path $env:APPDATA \'Microsoft\\Windows\\Start Menu\\Programs\'))) { $lnk = $ws.CreateShortcut((Join-Path $dir \'BMS SEO Portal.lnk\')); $lnk.TargetPath = $env:BROWSER; $lnk.Arguments = \'--app=\' + $env:BMS_URL; if (Test-Path $env:ICON_PATH) { $lnk.IconLocation = $env:ICON_PATH }; $lnk.Save() }"',
    'start "" "%BROWSER%" --app="%BMS_URL%"',
    "exit /b 0",
    "",
  ].join("\r\n");

  return {
    filename: "BMS-Desktop-App.cmd",
    contentType: "application/octet-stream",
    body,
  };
}

export function buildWindowsOneLineCommand(
  originRaw: string,
  mode: LauncherMode = "client"
): string {
  const origin = validateLauncherOrigin(originRaw);
  if (mode === "host") {
    return 'cmd /c if exist "C:\\BMS\\scripts\\Install-BMS-Host-Autostart.cmd" (call "C:\\BMS\\scripts\\Install-BMS-Host-Autostart.cmd") else (echo BMS folder C:\\BMS not found && pause)';
  }
  return `powershell -c "$d=[Environment]::GetFolderPath('Desktop');$s=(New-Object -Com WScript.Shell).CreateShortcut(\\"$d\\BMS.lnk\\");$s.TargetPath='msedge';$s.Arguments='--app=${origin}';$s.Save();start msedge --app=${origin}"`;
}

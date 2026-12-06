const SAFE_HOSTNAME_RE = /^[a-z0-9.-]{1,253}$/i;

export type LauncherOs = "windows" | "mac" | "linux";
export type LauncherMode = "auto" | "client" | "host";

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
  mode: LauncherMode = "auto"
): {
  filename: string;
  contentType: string;
  body: string;
} {
  const origin = validateLauncherOrigin(originRaw);

  if (os === "mac") {
    const body = [
      "#!/usr/bin/env bash",
      "# SPDX-License-Identifier: MIT",
      "# BMS SEO Portal - macOS Unified Host & Desktop App Installer",
      ...(mode !== "client"
        ? [
            'SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"',
            'for d in "$SCRIPT_DIR" "$HOME/BMS" "$HOME/Desktop/BMS" "/opt/bms"; do',
            '  if [ -f "$d/scripts/install-mac-host.sh" ]; then',
            '    exec /bin/bash "$d/scripts/install-mac-host.sh"',
            "  fi",
            "done",
          ]
        : []),
      `PORTAL_URL="${origin}"`,
      'APP_DIR="$HOME/Applications/BMS SEO Portal.app"',
      'mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"',
      'cat << \'PLIST\' > "$APP_DIR/Contents/Info.plist"',
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
      '<plist version="1.0"><dict>',
      "<key>CFBundleName</key><string>BMS SEO Portal</string>",
      "<key>CFBundleDisplayName</key><string>BMS SEO Portal</string>",
      "<key>CFBundleIdentifier</key><string>com.bms.seo-portal</string>",
      "<key>CFBundleExecutable</key><string>launch</string>",
      "<key>CFBundleIconFile</key><string>AppIcon</string>",
      "<key>CFBundlePackageType</key><string>APPL</string>",
      "</dict></plist>",
      "PLIST",
      'TMP_ICO="$(mktemp -d)"',
      `curl -fsSL "${origin}/icon-512.png" -o "$TMP_ICO/icon.png" >/dev/null 2>&1 || true`,
      'if [ -s "$TMP_ICO/icon.png" ] && command -v sips >/dev/null && command -v iconutil >/dev/null; then',
      '  mkdir -p "$TMP_ICO/AppIcon.iconset"',
      '  for sz in 16 32 128 256; do sips -z $sz $sz "$TMP_ICO/icon.png" --out "$TMP_ICO/AppIcon.iconset/icon_${sz}x${sz}.png" >/dev/null 2>&1 || true; sips -z $((sz*2)) $((sz*2)) "$TMP_ICO/icon.png" --out "$TMP_ICO/AppIcon.iconset/icon_${sz}x${sz}@2x.png" >/dev/null 2>&1 || true; done',
      '  iconutil -c icns "$TMP_ICO/AppIcon.iconset" -o "$APP_DIR/Contents/Resources/AppIcon.icns" >/dev/null 2>&1 || true',
      "fi",
      'rm -rf "$TMP_ICO"',
      'cat << \'EOF\' > "$APP_DIR/Contents/MacOS/launch"',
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
      'chmod +x "$APP_DIR/Contents/MacOS/launch"',
      'ln -sfn "$APP_DIR" "$HOME/Desktop/BMS SEO Portal.app" 2>/dev/null || true',
      'exec open "$APP_DIR"',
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
    'set "BMS_HOST_SETUP="',
    ...(mode !== "client"
      ? [
          'for %%D in ("%~dp0." "C:\\BMS" "%USERPROFILE%\\BMS" "%USERPROFILE%\\Desktop\\BMS") do (',
          '  if not defined BMS_HOST_SETUP if exist "%%~fD\\BMS-Setup.cmd" set "BMS_HOST_SETUP=%%~fD\\BMS-Setup.cmd"',
          '  if not defined BMS_HOST_SETUP if exist "%%~fD\\scripts\\Install-BMS-Host-Autostart.cmd" set "BMS_HOST_SETUP=%%~fD\\scripts\\Install-BMS-Host-Autostart.cmd"',
          ")",
          'if defined BMS_HOST_SETUP (',
          '  call "%BMS_HOST_SETUP%"',
          "  exit /b %ERRORLEVEL%",
          ")",
        ]
      : []),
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
  mode: LauncherMode = "auto"
): string {
  const origin = validateLauncherOrigin(originRaw);
  if (mode === "host") {
    return 'cmd /c if exist "C:\\BMS\\BMS-Setup.cmd" (call "C:\\BMS\\BMS-Setup.cmd") else (echo BMS folder C:\\BMS not found && pause)';
  }
  return `powershell "if($x=gi C:\\BMS\\BMS-Setup.cmd -ea 0){&$x}else{$u='--app=${origin}';$s=(new-object -com wscript.shell).CreateShortcut(\\"$HOME\\Desktop\\BMS.lnk\\");$s.TargetPath='msedge';$s.Arguments=$u;$s.Save();start msedge $u}"`;
}

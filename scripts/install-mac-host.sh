#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# BMS SEO Portal - All-in-One macOS Host Boot/Login Auto-Start, HTTPS/mDNS & Desktop App Installer
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BMS_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "=== BMS SEO Portal - macOS All-in-One Host Setup ==="

if [ ! -f "${BMS_ROOT}/.env" ] && [ -f "${BMS_ROOT}/.env.example" ]; then
  cp "${BMS_ROOT}/.env.example" "${BMS_ROOT}/.env"
  SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
  sed -i '' "s|^JWT_SECRET=.*|JWT_SECRET=${SECRET}|" "${BMS_ROOT}/.env"
  echo "[OK] Created .env with random JWT_SECRET."
fi

if [ ! -d "${BMS_ROOT}/node_modules/next" ]; then
  echo "[INFO] Installing dependencies (npm ci)..."
  (cd "$BMS_ROOT" && npm ci)
fi

if [ ! -f "${BMS_ROOT}/.next/BUILD_ID" ]; then
  echo "[INFO] Building Next.js production bundle..."
  (cd "$BMS_ROOT" && npm run build)
fi

bash "${BMS_ROOT}/scripts/setup-lan-https.sh" --trust-ca
bash "${BMS_ROOT}/scripts/build-mac-app.sh" "1.2.0"

# Install native .app to ~/Applications and /Applications if writable
APP_SRC="${BMS_ROOT}/dist-desktop/BMS SEO Portal.app"
mkdir -p "$HOME/Applications"
rm -rf "$HOME/Applications/BMS SEO Portal.app"
cp -R "$APP_SRC" "$HOME/Applications/BMS SEO Portal.app"

# Install LaunchAgent for user login (starts DB + Next.js + HTTPS/mDNS + Menu Bar icon)
AGENTS_DIR="$HOME/Library/LaunchAgents"
mkdir -p "$AGENTS_DIR"

BOOT_PLIST="${AGENTS_DIR}/com.bms.seo-portal.boot.plist"
cat > "$BOOT_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.bms.seo-portal.boot</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${BMS_ROOT}/scripts/bms-host.sh</string>
    <string>boot</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${BMS_ROOT}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${BMS_ROOT}/logs/launchd-boot.log</string>
  <key>StandardErrorPath</key>
  <string>${BMS_ROOT}/logs/launchd-boot.err.log</string>
</dict>
</plist>
EOF

TRAY_PLIST="${AGENTS_DIR}/com.bms.seo-portal.menubar.plist"
cat > "$TRAY_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.bms.seo-portal.menubar</string>
  <key>ProgramArguments</key>
  <array>
    <string>$HOME/Applications/BMS SEO Portal.app/Contents/MacOS/BMSDesktop</string>
    <string>--tray</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <false/>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)" "$BOOT_PLIST" >/dev/null 2>&1 || true
launchctl bootout "gui/$(id -u)" "$TRAY_PLIST" >/dev/null 2>&1 || true
launchctl bootstrap "gui/$(id -u)" "$BOOT_PLIST"
launchctl bootstrap "gui/$(id -u)" "$TRAY_PLIST" || true

bash "${BMS_ROOT}/scripts/bms-host.sh" status
open "$HOME/Applications/BMS SEO Portal.app" || true
echo "[DONE] macOS BMS Host Auto-Start, Menu Bar Controller, HTTPS (bms.local:3443) & Desktop App active!"

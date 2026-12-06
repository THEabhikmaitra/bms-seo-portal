#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# BMS SEO Portal - Native macOS .app & Drag-to-Applications .dmg Builder
set -euo pipefail

VERSION="${1:-1.2.0}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BMS_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
OUT_DIR="${BMS_ROOT}/dist-desktop"
APP_NAME="BMS SEO Portal"
APP_BUNDLE="${OUT_DIR}/${APP_NAME}.app"
CONTENTS="${APP_BUNDLE}/Contents"

rm -rf "$APP_BUNDLE"
mkdir -p "${CONTENTS}/MacOS" "${CONTENTS}/Resources"

cat > "${CONTENTS}/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>${APP_NAME}</string>
  <key>CFBundleDisplayName</key>
  <string>${APP_NAME}</string>
  <key>CFBundleIdentifier</key>
  <string>com.bms.seo-portal</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleExecutable</key>
  <string>BMSDesktop</string>
  <key>CFBundleIconFile</key>
  <string>AppIcon</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
EOF

# Build multi-resolution .icns using built-in macOS sips + iconutil
ICON_SRC="${BMS_ROOT}/public/icon-512.png"
if [ -f "$ICON_SRC" ] && command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1; then
  ICONSET="${OUT_DIR}/AppIcon.iconset"
  mkdir -p "$ICONSET"
  for sz in 16 32 128 256; do
    sips -z "$sz" "$sz" "$ICON_SRC" --out "${ICONSET}/icon_${sz}x${sz}.png" >/dev/null 2>&1 || true
    sips -z "$((sz * 2))" "$((sz * 2))" "$ICON_SRC" --out "${ICONSET}/icon_${sz}x${sz}@2x.png" >/dev/null 2>&1 || true
  done
  sips -z 512 512 "$ICON_SRC" --out "${ICONSET}/icon_512x512.png" >/dev/null 2>&1 || true
  iconutil -c icns "$ICONSET" -o "${CONTENTS}/Resources/AppIcon.icns" || true
  rm -rf "$ICONSET"
fi

# Compile Swift native universal binary when Xcode CLT / swiftc is present; otherwise fallback shell binary
SWIFT_SRC="${BMS_ROOT}/desktop/mac/BMSDesktop.swift"
if command -v swiftc >/dev/null 2>&1 && [ -f "$SWIFT_SRC" ]; then
  echo "[BUILD] Compiling native macOS binary via swiftc..."
  swiftc -O "$SWIFT_SRC" -o "${CONTENTS}/MacOS/BMSDesktop"
else
  echo "[INFO] swiftc unavailable; creating portable shell launcher inside .app bundle..."
  cat > "${CONTENTS}/MacOS/BMSDesktop" <<'SH'
#!/usr/bin/env bash
for d in "$(cd "$(dirname "$0")/../../.." && pwd)" "/opt/bms" "$HOME/BMS" "$HOME/Desktop/BMS"; do
  if [ -f "$d/scripts/bms-host.sh" ]; then
    exec /bin/bash "$d/scripts/bms-host.sh" open
  fi
done
URL="https://bms.local:3443"
if [ -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]; then
  exec "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --app="$URL"
elif [ -x "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" ]; then
  exec "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" --app="$URL"
else
  exec open "$URL"
fi
SH
  chmod +x "${CONTENTS}/MacOS/BMSDesktop"
fi

# Package .dmg + .zip for distribution when running on macOS
if command -v hdiutil >/dev/null 2>&1; then
  DMG_STAGE="${OUT_DIR}/dmg-stage"
  rm -rf "$DMG_STAGE"
  mkdir -p "$DMG_STAGE"
  cp -R "$APP_BUNDLE" "${DMG_STAGE}/"
  ln -s /Applications "${DMG_STAGE}/Applications"
  DMG_OUT="${OUT_DIR}/BMS-SEO-Portal-v${VERSION}-macOS.dmg"
  rm -f "$DMG_OUT"
  hdiutil create -volname "${APP_NAME}" -srcfolder "$DMG_STAGE" -ov -format UDZO "$DMG_OUT" >/dev/null
  rm -rf "$DMG_STAGE"
  echo "[OK] Built macOS DMG: ${DMG_OUT}"
fi

(cd "$OUT_DIR" && zip -qr "bms-seo-portal-v${VERSION}-macos-desktop.zip" "${APP_NAME}.app")
echo "[OK] Built macOS app bundle: ${APP_BUNDLE}"

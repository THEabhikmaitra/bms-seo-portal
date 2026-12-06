#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# BMS SEO Portal - Zero-Dependency OpenSSL LAN Root CA & SAN PFX Generator (macOS & Linux)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
BMS_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
OUT_DIR="${BMS_ROOT}/.bms-certs"
TRUST_CA=0

while [ "$#" -gt 0 ]; do
  case "$1" in
    --trust-ca) TRUST_CA=1 ;;
    --out-dir) shift; OUT_DIR="$1" ;;
  esac
  shift
done

if ! command -v openssl >/dev/null 2>&1; then
  echo "[ERROR] openssl is required to generate LAN HTTPS certificates." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
CA_KEY="${OUT_DIR}/bms-root-ca.key"
CA_CRT="${OUT_DIR}/bms-root-ca.crt"
SRV_KEY="${OUT_DIR}/bms-server.key"
SRV_CSR="${OUT_DIR}/bms-server.csr"
SRV_CRT="${OUT_DIR}/bms-server.crt"
SRV_EXT="${OUT_DIR}/bms-server.ext"
PFX_PATH="${OUT_DIR}/bms-server.pfx"
PASS_FILE="${OUT_DIR}/.pfx-pass"

if [ ! -f "$CA_KEY" ] || [ ! -f "$CA_CRT" ]; then
  openssl genrsa -out "$CA_KEY" 2048 >/dev/null 2>&1
  openssl req -x509 -new -nodes -key "$CA_KEY" -sha256 -days 3650 \
    -subj "/CN=BMS SEO Portal Local CA" \
    -addext "basicConstraints=critical,CA:TRUE,pathlen:0" \
    -addext "keyUsage=critical,keyCertSign,cRLSign,digitalSignature" \
    -out "$CA_CRT" >/dev/null 2>&1
  chmod 600 "$CA_KEY"
fi

if [ "$TRUST_CA" -eq 1 ]; then
  if [ "$(uname -s)" = "Darwin" ]; then
    echo "[INFO] Trusting BMS Local Root CA in macOS System Keychain (sudo prompt if needed)..."
    sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain "$CA_CRT" || true
  elif command -v update-ca-certificates >/dev/null 2>&1; then
    sudo cp "$CA_CRT" /usr/local/share/ca-certificates/bms-root-ca.crt && sudo update-ca-certificates || true
  fi
fi

SHORT_HOST="$(hostname -s 2>/dev/null | tr '[:upper:]' '[:lower:]' || echo bms)"
SANS="DNS:localhost,DNS:bms.local,IP:127.0.0.1,IP:::1"
if [ -n "$SHORT_HOST" ] && [ "$SHORT_HOST" != "bms" ]; then
  SANS="${SANS},DNS:${SHORT_HOST},DNS:${SHORT_HOST}.local"
fi

if [ "$(uname -s)" = "Darwin" ]; then
  IPS="$(ifconfig | awk '/inet / && $2 != "127.0.0.1" && $2 !~ /^169\.254\./ {print $2}')"
else
  IPS="$(hostname -I 2>/dev/null || true)"
fi

for ip in $IPS; do
  case "$ip" in
    127.*|169.254.*|*:*) ;;
    *) SANS="${SANS},IP:${ip}" ;;
  esac
done

cat > "$SRV_EXT" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=${SANS}
EOF

openssl genrsa -out "$SRV_KEY" 2048 >/dev/null 2>&1
openssl req -new -key "$SRV_KEY" -subj "/CN=bms.local" -out "$SRV_CSR" >/dev/null 2>&1
openssl x509 -req -in "$SRV_CSR" -CA "$CA_CRT" -CAkey "$CA_KEY" -CAcreateserial \
  -out "$SRV_CRT" -days 1095 -sha256 -extfile "$SRV_EXT" >/dev/null 2>&1
chmod 600 "$SRV_KEY"

if [ ! -f "$PASS_FILE" ]; then
  openssl rand -base64 24 | tr -d '\r\n' > "$PASS_FILE"
  chmod 600 "$PASS_FILE"
fi
PASS_VAL="$(cat "$PASS_FILE")"

openssl pkcs12 -export -out "$PFX_PATH" -inkey "$SRV_KEY" -in "$SRV_CRT" -certfile "$CA_CRT" \
  -passout "pass:${PASS_VAL}" >/dev/null 2>&1
chmod 600 "$PFX_PATH"

echo "[OK] LAN HTTPS PFX ready: ${PFX_PATH} (${SANS})"

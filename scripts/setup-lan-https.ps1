# BMS SEO Portal - Zero-Dependency Local HTTPS Certificate & Root CA Generator
param(
  [string]$OutDir = "",
  [switch]$TrustRootCA
)

$ErrorActionPreference = "Stop"
$BmsRoot = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path $BmsRoot ".bms-certs" }
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

$CaCertPath = Join-Path $OutDir "bms-root-ca.crt"
$PfxPath = Join-Path $OutDir "bms-server.pfx"
$PassFile = Join-Path $OutDir ".pfx-pass"

function Export-CertPem {
  param([System.Security.Cryptography.X509Certificates.X509Certificate2]$Cert, [string]$Path)
  $b64 = [Convert]::ToBase64String($Cert.RawData, [System.Base64FormattingOptions]::InsertLineBreaks)
  $pem = "-----BEGIN CERTIFICATE-----`r`n$b64`r`n-----END CERTIFICATE-----`r`n"
  [System.IO.File]::WriteAllText($Path, $pem, [System.Text.UTF8Encoding]::new($false))
}

# 1. Reuse or create BMS Local Root CA in CurrentUser\My (or LocalMachine\My if elevated)
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$isAdmin = (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$myStorePath = if ($isAdmin) { "Cert:\LocalMachine\My" } else { "Cert:\CurrentUser\My" }
$rootStorePath = if ($isAdmin) { "Cert:\LocalMachine\Root" } else { "Cert:\CurrentUser\Root" }

$caCert = Get-ChildItem $myStorePath -ErrorAction SilentlyContinue |
  Where-Object { $_.Subject -eq "CN=BMS SEO Portal Local CA" -and $_.NotAfter -gt (Get-Date).AddDays(30) } |
  Sort-Object NotAfter -Descending |
  Select-Object -First 1

if (-not $caCert) {
  $caCert = New-SelfSignedCertificate `
    -Subject "CN=BMS SEO Portal Local CA" `
    -CertStoreLocation $myStorePath `
    -KeyExportPolicy Exportable `
    -KeyUsage CertSign, CRLSign, DigitalSignature `
    -KeyUsageProperty Sign `
    -TextExtension @("2.5.29.19={critical}{text}ca=1&pathlength=0") `
    -HashAlgorithm SHA256 `
    -KeyLength 2048 `
    -NotAfter (Get-Date).AddYears(10)
}

Export-CertPem -Cert $caCert -Path $CaCertPath

if ($TrustRootCA) {
  try {
    $alreadyTrusted = Get-ChildItem $rootStorePath -ErrorAction SilentlyContinue |
      Where-Object { $_.Thumbprint -eq $caCert.Thumbprint }
    if (-not $alreadyTrusted) {
      Import-Certificate -FilePath $CaCertPath -CertStoreLocation $rootStorePath | Out-Null
    }
    Write-Host "[OK] Trusted BMS Local Root CA installed in $rootStorePath." -ForegroundColor Green
  } catch {
    Write-Host "[WARN] Could not trust CA in ${rootStorePath}: $($_.Exception.Message)" -ForegroundColor Yellow
  }
}

# 2. Collect dynamic hostnames & LAN IPv4 addresses for Subject Alternative Names
$sanParts = @("dns=localhost", "dns=bms.local", "ipaddress=127.0.0.1", "ipaddress=::1")
$compName = $env:COMPUTERNAME
if ($compName) {
  $sanParts += "dns=$compName"
  $sanParts += "dns=$($compName.ToLower()).local"
}
$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -ne "127.0.0.1" -and -not $_.IPAddress.StartsWith("169.254.") }
foreach ($ip in $ips) {
  $sanParts += "ipaddress=$($ip.IPAddress)"
}
$sanText = ($sanParts | Select-Object -Unique) -join "&"

# Generate strong random PFX passphrase stored locally in .bms-certs/.pfx-pass
if (Test-Path $PassFile) {
  $plainPass = (Get-Content -Raw -Path $PassFile).Trim()
} else {
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $plainPass = [Convert]::ToBase64String($bytes)
  [System.IO.File]::WriteAllText($PassFile, $plainPass, [System.Text.UTF8Encoding]::new($false))
}
$secPass = ConvertTo-SecureString -String $plainPass -AsPlainText -Force

$serverCert = New-SelfSignedCertificate `
  -Subject "CN=bms.local" `
  -Signer $caCert `
  -CertStoreLocation $myStorePath `
  -KeyExportPolicy Exportable `
  -KeyUsage DigitalSignature, KeyEncipherment `
  -TextExtension @("2.5.29.17={text}$sanText", "2.5.29.37={text}1.3.6.1.5.5.7.3.1") `
  -HashAlgorithm SHA256 `
  -KeyLength 2048 `
  -NotAfter (Get-Date).AddYears(3)

Export-PfxCertificate -Cert $serverCert -FilePath $PfxPath -Password $secPass -Force | Out-Null

# Clean transient cert from My store (keep Root CA only if needed for renewals)
try { Remove-Item -Path "$myStorePath\$($serverCert.Thumbprint)" -ErrorAction SilentlyContinue } catch {}

Write-Host "[OK] LAN HTTPS PFX generated: $PfxPath ($sanText)" -ForegroundColor Green

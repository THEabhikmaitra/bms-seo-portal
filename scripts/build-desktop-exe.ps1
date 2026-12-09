# BMS SEO Portal - Native Windows Desktop EXE & Installer Builder
param(
  [string]$Version = "1.3.0"
)

$ErrorActionPreference = "Stop"
$BmsRoot = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $BmsRoot "dist-desktop"
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

$cscCandidates = @(
  "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
  "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)
$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) {
  throw ".NET Framework 4 csc.exe not found."
}

$srcCs = Join-Path $BmsRoot "desktop\BMSDesktop.cs"
$icoPath = Join-Path $BmsRoot "public\favicon.ico"
$outExe = Join-Path $OutDir "BMS-SEO-Portal.exe"

Write-Host "[BUILD] Compiling $outExe using $csc..." -ForegroundColor Cyan
$args = @(
  "/nologo",
  "/target:winexe",
  "/optimize+",
  "/out:$outExe",
  "/reference:System.dll",
  "/reference:System.Drawing.dll",
  "/reference:System.Windows.Forms.dll"
)
if (Test-Path $icoPath) {
  $args += "/win32icon:$icoPath"
}
$args += $srcCs

& $csc @args
if ($LASTEXITCODE -ne 0) {
  throw "csc.exe failed with exit code $LASTEXITCODE"
}
Write-Host "[OK] Built native Windows app: $outExe" -ForegroundColor Green

$isccCandidates = @(
  "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
  "$env:ProgramFiles\Inno Setup 6\ISCC.exe"
)
$iscc = $isccCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
$iss = Join-Path $BmsRoot "desktop\BMSInstaller.iss"
if ($iscc -and (Test-Path $iss)) {
  Write-Host "[BUILD] Packaging Windows Setup EXE via Inno Setup..." -ForegroundColor Cyan
  & $iscc "/DMyAppVersion=$Version" $iss
  if ($LASTEXITCODE -ne 0) {
    throw "ISCC.exe failed with exit code $LASTEXITCODE"
  }
  Write-Host "[OK] Built Windows Installer EXE in $OutDir" -ForegroundColor Green
} else {
  Write-Host "[INFO] Inno Setup (ISCC.exe) not present locally; standalone EXE ready (GitHub Actions builds full Setup EXE)." -ForegroundColor Yellow
}

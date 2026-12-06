@echo off
setlocal
title BMS SEO Portal - Host Auto-Start ^& Desktop App Installer
cd /d "%~dp0\.."
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-host-autostart.ps1" -Phase All
if errorlevel 1 (
  echo.
  echo [ERROR] Installation did not complete. Check the message above.
  pause
  exit /b 1
)
echo.
echo [DONE] BMS SEO Portal Host Auto-Start, System Tray, Firewall, and Desktop App are active!
timeout /t 4 >nul
exit /b 0

' BMS SEO Portal - Silent Zero-Console Desktop Launcher
' Ensures PostgreSQL 17 + BMS Server + Tray are active and opens Desktop App window
Option Explicit
Dim fso, shell, scriptDir, hostScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
hostScript = fso.BuildPath(scriptDir, "bms-host.ps1")
cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & hostScript & """ -Action open"
shell.Run cmd, 0, False

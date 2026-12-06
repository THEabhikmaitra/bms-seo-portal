' BMS SEO Portal — Silent System Tray Controller Launcher
Option Explicit
Dim fso, shell, scriptDir, hostScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
hostScript = fso.BuildPath(scriptDir, "bms-host.ps1")
cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & hostScript & """ -Action tray"
shell.Run cmd, 0, False

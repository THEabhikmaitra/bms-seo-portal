; SPDX-License-Identifier: MIT
; Inno Setup Installer Script for BMS SEO Portal Windows Desktop App & Host Bundle
#ifndef MyAppVersion
  #define MyAppVersion "1.3.0"
#endif

[Setup]
AppId={{9C2E3F4B-7A6B-4C9A-9D1E-42B18E771101}
AppName=BMS SEO Portal
AppVersion={#MyAppVersion}
AppPublisher=Abhik Maitra
AppPublisherURL=https://theabhikmaitra.com
AppSupportURL=https://github.com/THEabhikmaitra/bms-seo-portal/issues
DefaultDirName={localappdata}\BMS SEO Portal
DefaultGroupName=BMS SEO Portal
UninstallDisplayIcon={app}\BMS-SEO-Portal.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
SetupIconFile=..\public\favicon.ico
OutputDir=..\dist-desktop
OutputBaseFilename=BMS-SEO-Portal-v{#MyAppVersion}-Windows-Setup

[Tasks]
Name: "desktopicon"; Description: "Create a &Desktop shortcut"; GroupDescription: "Additional shortcuts:"
Name: "startupicon"; Description: "Start System &Tray automatically on Windows sign-in"; GroupDescription: "Startup options:"

[Files]
Source: "..\dist-desktop\BMS-SEO-Portal.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\public\favicon.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\BMS SEO Portal"; Filename: "{app}\BMS-SEO-Portal.exe"
Name: "{group}\BMS System Tray Controller"; Filename: "{app}\BMS-SEO-Portal.exe"; Parameters: "--tray"
Name: "{group}\Uninstall BMS SEO Portal"; Filename: "{uninstallexe}"
Name: "{autodesktop}\BMS SEO Portal"; Filename: "{app}\BMS-SEO-Portal.exe"; Tasks: desktopicon
Name: "{userstartup}\BMS SEO Portal Tray"; Filename: "{app}\BMS-SEO-Portal.exe"; Parameters: "--tray"; Tasks: startupicon

[Run]
Filename: "{app}\BMS-SEO-Portal.exe"; Description: "Launch BMS SEO Portal"; Flags: nowait postinstall skipifsilent

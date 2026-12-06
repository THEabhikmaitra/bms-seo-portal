[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | **Deutsch** | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Self-Hosted Off-Page SEO & Backlink-Verwaltung

**BMS SEO Portal** ist ein selbst gehostetes **Linkbuilding-CRM und Backlink-QA-Portal** auf Basis von **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM** und **PostgreSQL 17**. Läuft lokal auf Ihrem PC oder im Büro-WLAN/LAN — **ohne laufende SaaS-Kosten** und **im Alltag ohne Internetverbindung**.

## Hauptfunktionen

- **Backlink-Workspace (`/`)**: Schnelle Link-Erfassung, CSV/Excel-Massenimport und Sofortfilter.
- **Automatische Backlink-QA & Lost-Link-Erkennung**: Prüft HTTP-Status, Anchor-Text, `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, Canonical-Tag und bietet 1-Klick-Google-`site:`-Check.
- **Mitarbeiter-Ranking (`/ranking`)**: Zielberechnung auf Basis von Arbeitstagen (Mo–Fr).
- **White-Label-Kundenberichte (`/report/[token]`)**: Schreibgeschützte Token-Links mit CSV-, Excel- (`.xlsx`) und PDF-Export.
- **Sicherheit (`/admin`)**: Strikte `JWT_SECRET`-Prüfung in Produktion, **AES-256-GCM-Verschlüsselung**, Rate-Limiting (`429`), Offline-TOTP-2FA (SVG-QR) und `GET /api/health`.

## Schnellstart in 1 Befehl

### Voraussetzungen
1. **Node.js 20 LTS+** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** oder lokales **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## 100% Offline-Installation (Ohne Internet per USB-Stick)

1. Auf einem PC mit temporärem Internet einmalig `npm install` und `npm run build` ausführen.
2. Kompletten Ordner `BMS` (inkl. `node_modules/` und `.next/`) sowie Node.js 20+ und PostgreSQL 17 Installer per USB übertragen.
3. `.env` aus `.env.example` anlegen, `HTTP_WORKER_ENABLED=false` sowie einen 32+ Zeichen `JWT_SECRET` setzen.
4. PostgreSQL 17 starten und `npm run start` ausführen.

## Einrichtungsassistent (`/setup`)

Öffnen Sie `http://localhost:3000/setup`:
1. **PostgreSQL 17**: Host `localhost`, Port `5432`, DB `bms_seo`, User `bms`, Passwort `bms_password` (Docker) → **Test Connection**.
2. **Transportmodus**: **`http`** für internes WLAN/LAN oder **`https`** für öffentliche Domains (inkl. `Caddyfile`).
3. **Haupt-Admin**: Dauerhaften Admin-Benutzernamen und sicheres Passwort festlegen.

## Team-Zugriff im lokalen WLAN / LAN

1. Prüfen Sie die Ausgabe `- Network: http://192.168.x.x:3000` (`ipconfig` unter Windows, `hostname -I` unter Linux).
2. Teilen Sie diese Adresse mit Teammitgliedern im selben Netzwerk.
3. **Bei Windows-Firewall-Blockade** (PowerShell als Administrator):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Nutzung mit IDEs & KI-Tools

- **IDEs**: Ordner `BMS` in **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm** oder **Zed** öffnen und `.\install.ps1` / `./install.sh` im Terminal ausführen.
- **KI-Tools** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama offline): Setup-Prompt aus der englischen `README.md` einfügen.

## Enterprise- & Sicherheitsfunktionen (v1.1.0)

- **360°-RBAC-Gruppen & DLP-Audit (`/admin`)**: Vollständig vom Admin gesteuerte Mitarbeitergruppen (Projekt-/Tageslimits, URL-Maskierung + tägliches Reveal-Kontingent, Schutz vor Kopieren/Markieren/Export/DevTools, DLP-Audit-Logs, IP- & QR-Gerätebindung).
- **1-Klick-Safe-Updater (Null Datenverlust)**: Echte `%`-Fortschrittsanzeige, automatisches Pre-Update-Backup (`backups/pre-update-*.json`), `.next-staging`-Build, automatische `prestart.mjs`-Wiederherstellung und sicherer Neustart.
- **Web-UI JSON-Backup / Restore & verschlüsselte Cloud**: Vollständiger DB-Snapshot-Download, transaktionale Wiederherstellung und AES-256-Cloud-Upload.
- **PWA & Auto-Desktop-App-Installer**: Ein-Klick-App-Launcher für Windows (`.cmd`), macOS (`.command`) und Linux (`.desktop`) inkl. eigenem SVG-Logo und Favicon.

- **v1.2.0 Native Windows/macOS-Apps & LAN-HTTPS (`bms.local:3443`)**: Native `BMS-SEO-Portal.exe` & Setup-Wizard (`BMS-Setup.cmd`), macOS-`.app` / Swift-Menüleiste / `.dmg` (`install-mac-host.sh`), `bms.local` mDNS-HTTPS + Root-CA (`/api/ca-cert`) und offline gepufferter `/api/icon`-Proxy.

## Lizenz

Veröffentlicht unter der **MIT-Lizenz** ([`LICENSE`](../../LICENSE)). Alle Drittanbieter-Lizenzen finden Sie in [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

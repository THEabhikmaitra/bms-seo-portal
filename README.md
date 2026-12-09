**English** | [বাংলা](./docs/i18n/README.bn.md) | [हिन्दी](./docs/i18n/README.hi.md) | [اردو](./docs/i18n/README.ur.md) | [العربية](./docs/i18n/README.ar.md) | [Kiswahili](./docs/i18n/README.sw.md) | [Hausa](./docs/i18n/README.ha.md) | [Yorùbá](./docs/i18n/README.yo.md) | [አማርኛ](./docs/i18n/README.am.md) | [Español](./docs/i18n/README.es.md) | [Français](./docs/i18n/README.fr.md) | [Deutsch](./docs/i18n/README.de.md) | [Português](./docs/i18n/README.pt-BR.md) | [日本語](./docs/i18n/README.ja.md) | [简体中文](./docs/i18n/README.zh-CN.md)

# <img src="./public/logo.svg" alt="BMS SEO Portal Logo" width="36" height="36" align="center" /> BMS SEO Portal — Self-Hosted Off-Page SEO & Backlink Management System

[![CI](https://github.com/THEabhikmaitra/bms-seo-portal/actions/workflows/ci.yml/badge.svg)](https://github.com/THEabhikmaitra/bms-seo-portal/actions/workflows/ci.yml)
[![CodeQL](https://github.com/THEabhikmaitra/bms-seo-portal/actions/workflows/codeql.yml/badge.svg)](https://github.com/THEabhikmaitra/bms-seo-portal/actions/workflows/codeql.yml)
[![Release](https://img.shields.io/github/v/release/THEabhikmaitra/bms-seo-portal?label=Release)](https://github.com/THEabhikmaitra/bms-seo-portal/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![GitHub Stars](https://img.shields.io/github/stars/THEabhikmaitra/bms-seo-portal?style=flat)](https://github.com/THEabhikmaitra/bms-seo-portal/stargazers)
[![GitHub Forks](https://img.shields.io/github/forks/THEabhikmaitra/bms-seo-portal?style=flat)](https://github.com/THEabhikmaitra/bms-seo-portal/network/members)
[![GitHub Issues](https://img.shields.io/github/issues/THEabhikmaitra/bms-seo-portal)](https://github.com/THEabhikmaitra/bms-seo-portal/issues)
[![Last Commit](https://img.shields.io/github/last-commit/THEabhikmaitra/bms-seo-portal)](https://github.com/THEabhikmaitra/bms-seo-portal/commits/main)
[![Node.js 20+](https://img.shields.io/badge/Node.js-20%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.5-black?logo=next.js)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript 5.8](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Drizzle ORM](https://img.shields.io/badge/Drizzle%20ORM-0.45-C5F74F?logo=drizzle&logoColor=black)](https://orm.drizzle.team/)
[![Docker Ready](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](./Dockerfile)
[![PWA & Desktop](https://img.shields.io/badge/Desktop%20App-Win%20%7C%20Mac%20%7C%20Linux-8B5CF6)](#-desktop-app--pwa-installation-windows-macos--linux)
[![360 RBAC & DLP](https://img.shields.io/badge/Security-360%C2%B0%20RBAC%20%2B%20DLP-EF4444)](#-360-employee-data-protection-groups--dlp-audit)
[![Offline LAN Ready](https://img.shields.io/badge/Offline%20LAN-Ready-10B981)](#100-offline--air-gapped-pc-installation-usb-transfer-guide)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-brightgreen.svg)](./CONTRIBUTING.md)
[![Publisher](https://img.shields.io/badge/Publisher-Abhik%20Maitra-111827)](https://theabhikmaitra.com)

**BMS SEO Portal** (`v1.3.0`) is a fast, self-hosted **Agency SEO Operations, Multi-Channel Rank Tracking, Content Pipeline, and Backlink CRM Portal** built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Drizzle ORM**, and **PostgreSQL 17**.

Designed for SEO agencies and in-house marketing teams (100+ concurrent team members & 1,000+ projects), it works **100% on your own PC or office Wi-Fi/LAN** with **zero external SaaS fees** and **zero internet dependency for daily operations**.

---

## Table of Contents

- [Key Features](#key-features)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [360° Employee Data Protection, Groups & DLP Audit](#360-employee-data-protection-groups--dlp-audit)
- [Desktop App & PWA Installation (Windows, macOS & Linux)](#desktop-app--pwa-installation-windows-macos--linux)
- [Quick Start for Beginners (Windows, macOS & Linux)](#quick-start-for-beginners-windows-macos--linux)
- [Setup Using Any Code Editor / IDE](#setup-using-any-code-editor--ide)
- [Setup Using AI Coding Assistants & CLI Agents](#setup-using-ai-coding-assistants--cli-agents)
- [100% Offline / Air-Gapped PC Installation (USB Transfer Guide)](#100-offline--air-gapped-pc-installation-usb-transfer-guide)
- [Step-by-Step First-Time Setup Wizard (`/setup`)](#step-by-step-first-time-setup-wizard-setup)
- [Connecting Office Team Members Over Local Wi-Fi / LAN](#connecting-office-team-members-over-local-wi-fi--lan)
- [Auto-Start After PC Reboot](#auto-start-after-pc-reboot)
- [Optional Public HTTPS Deployment (Reverse Proxy)](#optional-public-https-deployment-reverse-proxy)
- [Daily Operations, Backups & Maintenance](#daily-operations-backups--maintenance)
- [Environment Variables Reference (`.env`)](#environment-variables-reference-env)
- [Troubleshooting FAQ](#troubleshooting-faq)
- [License & Third-Party Notices](#license--third-party-notices)

---

## Key Features

- **Agency Overview Hub (`/`)**: Unified root command center across all sites showing Tier, Group & Tag filters, Links Today/Month, Broken Links alerts, Keyword Top-10 & Drops, Content Queue, and setup completion scores.
- **Projects, Groups & Tags (`/projects`)**: Organize clients with **Groups & Tags** (searchable everywhere), Tier/Country/Niche profiles, encrypted CMS/Client Credential Vault (`canViewProjectSecrets`), SOP checklists, and monthly report notes.
- **Multi-Channel × Multi-Location Rankings (`/rankings`)**: Track `1 URL` + keyword/prompt across custom geo locations (`project_locations`) and **5 channels (`Map`, `SEO`, `AEO`, `GEO`, `AAO`)**:
  - **Map**: Google Maps, Apple Maps across multiple local service areas
  - **SEO**: Google, Bing, DuckDuckGo, Yahoo
  - **AEO**: AI Overview, Featured Snippet, Bing Copilot, Voice (Siri/Alexa)
  - **GEO & AAO**: ChatGPT, Perplexity, Gemini, Claude, Grok, Meta AI, Operator, Apple Intelligence, Alexa+
  - Supports expandable `Location × Engine` matrix, inline rank editing, and `Cited ✓` tracking.
- **Content Workflow & Live SEO Audit (`/content`)**: `Brief → Writing → Review → QA → Published` editorial pipeline with live page `Title` / `H1` / `Meta` / `NoIndex` verification and auto-publish to project Target Links.
- **Backlinks Workspace (`/backlinks`)**:
  - **Instant Entry + Auto-Focus + Auto-Type**: Opens straight into the focused `Published URL` input, infers the Backlink Type from URL patterns/platforms & historical `domain_mappings`, and supports bulk CSV/TSV import.
  - **Custom Wake-Word Voice Commands**: Hands-free voice workflow (`"bms paste"`, `"bms add"`, `"bms paste and add"`) auto-enabled when a microphone is available, with customizable wake words, accent phrases, and live **Test Hear** in the Profile menu (includes one-click HTTPS `:3443` switch when accessed over LAN HTTP).
  - **Goal Progress Switcher**: Hover the Goal icon to switch between **Time** (`D` / `W` / `M` / `3M` / `6M`) and per-**Users** target pacing (`TargetsProgressBar`).
  - **Flexible Resizable Table Columns & Target Popover**: Drag any column wider/narrower (persisted per browser) and click any Target cell to view/copy the full URL.
- **Teams (`/teams`), Outreach (`/outreach`), Agent (`/agent`), Exchange (`/exchange`), Market (`/market`), Account (`/account`)**: Multi-provider SMTP/IMAP outreach mailboxes with reply/bounce sync & setup guides, team capacity view, and workspace management.
- **Automated Backlink QA & Lost-Link Detector**: Checks HTTP status codes, anchor text presence, `rel` attributes (`dofollow` / `nofollow` / `sponsored` / `ugc`), `noindex` meta tags, `robots.txt` blocks, canonical mismatches, lost links, and 1-click Google `site:` index checks.
- **Employee Leaderboard (`/ranking`) & White-Label Reports (`/report/[token]`)**: Mon–Fri working-day KPI pacing, CSV/Excel/PDF exports, and token-protected client reports with `/api/icon` DB cache.
- **Unified Admin Console (`/admin`)**: Manage Backlinks, Projects (with Groups & Tags), Target Links, Monthly Reports, Employees, **Permission Groups**, **DLP Audit Logs**, **JSON Backup & Restore**, **1-Click Portal Updates**, Link Categories, and Security Settings.
- **PWA & Native Desktop Apps**: Profile menu **Install Desktop App** + native Windows `.exe`/Setup, macOS `.app`/`.dmg`, and Linux launchers.
- **1-Click Zero-Data-Loss Updater**: Automatic pre-update DB snapshot, `git pull`, `npm install`, unit tests, staged `.next-staging` build with `robocopy` promotion, and safe restart.
- **Enterprise-Grade Security & Anti-Scraping**:
  - Mandatory random `JWT_SECRET` enforcement in production (`HttpOnly`, `SameSite=Lax` JWT session cookies, session version revocation, optional IP-bound sessions).
  - **AES-256-GCM encryption at rest** (`enc:v1:`) for SMTP passwords and 2FA TOTP secrets.
  - Built-in **sliding rate limiting** (`429 Retry-After`) across auth, 2FA, setup, public reports, employee reads, URL reveals, backups, and updates.
  - **Offline 2FA TOTP Authenticator** (inline SVG QR code + single-use backup codes — works completely offline) and optional Email OTP via SMTP.
  - OWASP HTTP security headers (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, conditional `HSTS` in HTTPS mode).
  - PostgreSQL advisory lock (`pg_try_advisory_lock`) for safe multi-instance HTTP worker execution and `GET /api/health` readiness endpoint.

---

## Architecture & Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend & PWA | Next.js 16 (App Router), React 19, TypeScript 7.0, Tailwind CSS v4, Web Manifest + Service Worker |
| Database | PostgreSQL 17 (`pg` connection pool `max: 20` + Drizzle ORM) |
| RBAC & Security | Permission Groups + Overrides (`rbac.ts`), AES-256-GCM (`crypto.ts`), Sliding Rate Limiter (`rate-limit.ts`), DLP Audit Logs |
| Native Desktop & TLS/mDNS | `BMSDesktop.cs` (`.exe` / Inno Setup), `BMSDesktop.swift` (`.app` / `.dmg`), LAN TLS Proxy (`https-proxy.mjs` `:3443`) + `bms.local` mDNS + `/api/ca-cert` |
| Backup, Icons & Update | Safe JSON Snapshot Export/Restore (`/api/admin/backup`), `/api/icon` DB Cache, `.next-staging` Updater (`updater.ts`), Prestart (`prestart.mjs`) |
| Exports & Utilities | `exceljs`, `jspdf`, `jspdf-autotable`, `qrcode` (offline SVG), `jose`, `bcryptjs` |
| Health Probe | `GET /api/health` (verifies live DB connectivity via `SELECT 1`) |

```mermaid
flowchart LR
  LAN["Office Wi-Fi / LAN Users (HTTP :3000)"] --> NEXT["Next.js 16 Server"]
  TLS["LAN HTTPS :3443 + mDNS (bms.local)"] --> NEXT
  CADDY["Optional Caddy HTTPS Proxy (Domain)"] --> NEXT
  NATIVE["Native Apps (Win .exe / Mac .dmg)"] --> NEXT
  NEXT --> AUTH["JWT + SessionVersion + IP/CIDR + AES-GCM + Rate Limiter"]
  AUTH --> RBAC["Admin RBAC Groups + URL Masking + Reveal Quota + DLP Audit"]
  RBAC --> PG["PostgreSQL 17 (Drizzle ORM + Advisory Lock)"]
  NEXT --> UPD["1-Click Staged Updater (.next-staging + Auto Backup)"]
  NEXT --> WORKER["Background HTTP / Link QA Worker"]
  WORKER -->|"safeFetchPublicUrl"| WEB["Target Backlink Pages (Optional Internet)"]
```

---

## 360° Employee Data Protection, Groups & DLP Audit

All employee data-protection controls are managed centrally by Administrators inside **Admin Panel → Team, Targets & GPS → Groups & Policies** and **DLP Security Audit**:

| Control | Description |
| --- | --- |
| **Permission Groups + Overrides** | Seeded presets (*Standard (Locked Export)*, *Restricted / Intern*, *Senior SEO Analyst*), custom groups, and per-employee overrides (`Force Allow` / `Force Block` / `Inherit`). |
| **Export & Copy Locks** | Server-side `403` lock on `/api/export` (`CSV`/`XLSX`/`PDF`), toggleable Bulk Copy (`Copy Rows` / `Copy URLs`), single-row Copy, and Bulk Import. |
| **Anti-Scraping Quotas & Page Caps** | Per-group `Max Rows/Page` (`25`–`1000`), `History Days` lookback cap (`0` = all, or `N` days), per-minute `Read Rate Limit`, and optional **Auto-Logout on Scrape Burst** (`autoRevokeOnScrape`). |
| **Masked URLs & Reveal Quota** | Hides full `publishedUrl` as `https://domain.com/••••xxxx` in API JSON and diff history; reveals full URL only on click via rate-limited `/api/backlinks/[id]/reveal` (`Reveal/min` + audit log). |
| **Project & Domain Isolation** | Restrict employees to assigned projects only (`strictProjectIsolation`) and scope `/api/meta` domain hints (`scopeDomainHints`) so org-wide domains are never leaked. |
| **Network Lock & Force Logout** | Enforce office/VPN IP CIDRs (`allowedCidrs`), lock session cookies to login IP (`bindSessionToIp`), and bump `users.session_version` in 1 click to log out compromised sessions instantly. |
| **Browser Deterrents & DLP Logs** | Diagonal `@username · date` screen watermark, `select-none`, `@media print` blocking, and live `data_audit_logs` tracking blocked exports, rate spikes, reveals, and IP blocks. |

---

## Desktop App & PWA Installation (Windows, macOS & Linux)

Employees and Admins can open BMS SEO Portal as a clean, standalone **Desktop Window** (no browser address bar or tabs) from their **Profile Menu → Install Desktop App**:

- **HTTPS / `localhost`:** Triggers the browser's built-in 1-click **PWA Install** (`beforeinstallprompt` + offline-safe Service Worker that never caches `/api/*` auth or data routes).
- **Local Wi-Fi / LAN HTTP (`http://192.168.x.x:3000`):** Use either the **zero-warning `Win+R` setup button** (`Copy` → `Win+R` → Paste → Enter) or the unified OS launcher (`/api/app-launcher`):
  - **Windows (`BMS-Desktop-App.cmd`):** Smart unified launcher — if opened on the Host PC (`BMS-Setup.cmd` present), runs full Boot Auto-Start + Tray + Firewall + App setup; if opened on a team PC, downloads the BMS `.ico`, creates **Desktop** & **Start Menu** shortcuts (`BMS SEO Portal.lnk`), and opens the standalone app window immediately.
  - **macOS (`BMS-Desktop-App.command` or `BMS-SEO-Portal-v1.3.0-macOS.dmg`):** Unified installer — builds a true native `~/Applications/BMS SEO Portal.app` bundle (with `.icns` icon, Spotlight/Dock support, zero Terminal popups, plus Menu Bar controller & `launchd` auto-start when run on a host Mac).
  - **Linux (`bms-seo-portal.desktop`):** Double-click or copy into `~/.local/share/applications/` for your application launcher menu.

---

## Quick Start for Beginners (Windows, macOS & Linux)

### What You Need Installed Once

1. **Node.js 20 LTS or newer** — download from [nodejs.org](https://nodejs.org/).
2. **PostgreSQL 17** — either:
   - **Option A (Easiest):** Install **Docker Desktop**, OR
   - **Option B (No Docker needed):** Install **PostgreSQL 17** directly (Windows installer from [enterprisedb.com](https://www.enterprisedb.com/downloads/postgres-postgresql-downloads) or `brew` / `apt`).

---

### Windows One-Command Install

1. Open **PowerShell** inside the `BMS` project folder (right-click empty space in the folder -> **Open in Terminal**).
2. Run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\install.ps1
   ```
   *(Using `-ExecutionPolicy Bypass` avoids Windows blocking local `.ps1` scripts.)*
3. Wait until you see:
   ```text
   Ready! Starting server on http://localhost:3000
   ```
4. Leave that terminal window open and go to [Step-by-Step First-Time Setup Wizard](#step-by-step-first-time-setup-wizard-setup).

---

### Linux / macOS One-Command Install

1. Open **Terminal** in the project directory:
   ```bash
   chmod +x install.sh && ./install.sh
   ```
2. Wait for:
   ```text
   Ready! Starting server on http://localhost:3000
   ```

### Full-Stack Docker Compose (Alternative Zero-Node Install)

```bash
cp .env.example .env
# Set a 32+ char JWT_SECRET in .env
docker compose --profile fullstack up -d --build
```

---

## Setup Using Any Code Editor / IDE

Prefer using an editor instead of plain command windows? Every major IDE runs this project identically via its built-in terminal.

### Common Steps for Every Desktop IDE

1. Clone or download this repository and open the root `BMS` folder in your IDE.
2. Open the IDE's integrated terminal (**Ctrl + `` ` ``** or **Cmd + `` ` ``** on macOS).
3. Run the one-time setup script:
   - **Windows:** `powershell -ExecutionPolicy Bypass -File .\install.ps1`
   - **macOS / Linux:** `chmod +x install.sh && ./install.sh`
4. *(For developers editing code instead of running production)*: use `npm run dev` instead of `npm run start`.

### IDE-Specific Instructions

| IDE | How to Open & Run | Helpful Built-In Tools / Extensions |
| --- | --- | --- |
| **Google Antigravity** | **File → Open Folder** → select `BMS` → open Terminal or ask the built-in Agent to start PostgreSQL & Next.js | Native AI Agent panel, integrated terminal, auto Browser Subagent to preview `http://localhost:3000` |
| **Visual Studio Code (VS Code)** | **File → Open Folder** → select `BMS` → press `Ctrl+Shift+` `` ` `` → run `.\install.ps1` (or `./install.sh`) | Recommended extensions: *Tailwind CSS IntelliSense*, *PostgreSQL (ckolkman)*, *ESLint* |
| **Cursor** | **File → Open Folder** → select `BMS` → Terminal (`Ctrl+` `` ` ``) or press `Ctrl+L` / `Ctrl+I` for Agent mode | Built-in AI Composer + integrated terminal |
| **Windsurf** | **File → Open Folder** → select `BMS` → open Terminal or Cascade pane | Built-in Cascade AI flows + terminal runner |
| **JetBrains WebStorm / IntelliJ IDEA / Fleet** | **File → Open** → select `BMS` → WebStorm auto-detects `package.json` scripts (`dev`, `build`, `start`, `test`) in the **npm** tool window; click ▶ next to `build` then `start` | Built-in **Database** tool window (connect directly to PostgreSQL `localhost:5432`, DB `bms_seo`, User `bms`) |
| **Zed** | **File → Open** → select `BMS` → press `Ctrl+` `` ` `` for bottom terminal → run `.\install.ps1` / `./install.sh` | Ultra-fast native TypeScript LSP + built-in Assistant |
| **Sublime Text / Neovim** | Open `BMS` directory → launch integrated terminal / separate shell → run `.\install.ps1` or `./install.sh` | LSP (`typescript-language-server`, `tailwindcss-language-server`) |
| **GitHub Codespaces / Gitpod (Cloud IDE)** | Click **Code → Codespaces → Create codespace on main** on GitHub → run `./install.sh` in the terminal → forward port `3000` when prompted | Works directly in browser with Node + Docker pre-installed; forward port `3000` to open `/setup` |

---

## Setup Using AI Coding Assistants & CLI Agents

Even a total beginner can let an AI coding agent handle installation, PostgreSQL startup, firewall rules, and health verification automatically.

### Copy-Paste One-Shot Setup Prompt (Works in All AI Tools)

Open the `BMS` folder in any AI assistant below and paste this exact prompt:

```text
Set up and start BMS SEO Portal from this folder for local LAN HTTP use:
1. Ensure .env exists with a strong JWT_SECRET and BMS_TRANSPORT_MODE=http.
2. Start PostgreSQL 17 (using docker compose up -d or local Postgres 17).
3. Run npm install, npm test, npm run build, and npm run start.
4. Verify http://localhost:3000/api/health returns 200 and print my exact LAN IP URL (http://<IPv4>:3000) plus the Windows/OS firewall command if needed.
```

### Supported AI Tools & How to Launch Them in `BMS`

| AI Tool | Type | How to Start in the `BMS` Folder | Works Offline? |
| --- | --- | --- | --- |
| **Google Antigravity** | AI-Native IDE & CLI (`agy`) | Open `BMS` folder → paste the prompt above in the Agent chat | Cloud LLM (local code execution) |
| **Cursor Agent / Composer** | AI Code Editor | Open `BMS` → press `Ctrl+I` (`Cmd+I` Mac) → switch to **Agent** → paste prompt | Cloud LLM |
| **Windsurf Cascade** | AI Code Editor | Open `BMS` → open **Cascade** panel → paste prompt | Cloud LLM |
| **Claude Code CLI** | Terminal AI Agent | In `BMS` terminal run `claude` → paste prompt | Cloud LLM |
| **OpenAI Codex CLI** | Terminal AI Agent | In `BMS` terminal run `codex` → paste prompt | Cloud LLM |
| **Gemini CLI** | Terminal AI Agent | In `BMS` terminal run `gemini` → paste prompt | Cloud LLM |
| **GitHub Copilot (VS Code)** | IDE Extension | Open `BMS` in VS Code → open Chat (`Ctrl+Alt+I`) → select **Agent** mode → type `@workspace` + prompt | Cloud LLM |
| **Cline / Roo Code** | Open-Source VS Code Agent | Install **Cline** or **Roo Code** in VS Code → select API or **Ollama** → paste prompt | **Yes** (with local Ollama) |
| **Continue.dev** | Open-Source VS Code / JetBrains AI | Install **Continue** extension → configure **Ollama** or API → paste prompt | **Yes** (with local Ollama) |
| **Aider** | Open-Source Terminal Pair Programmer | In `BMS` terminal run `aider` (or `aider --model ollama_chat/qwen2.5-coder` offline) → paste prompt | **Yes** (with local Ollama) |

> **100% Offline AI Tip (Zero Internet Needed):** Install **[Ollama](https://ollama.com/)** locally with a coding model (e.g., `ollama pull qwen2.5-coder:14b` before going offline), then connect **Cline**, **Roo Code**, **Continue**, or **Aider** to `http://localhost:11434` for completely offline AI assistance.

> **What `install.ps1` / `install.sh` automatically does for you:**
> - Copies `.env.example` to `.env` if missing.
> - Generates a cryptographically strong 64-character `JWT_SECRET`.
> - Starts PostgreSQL 17 (`bms_postgres17`) via `docker compose up -d` if Docker is installed.
> - Installs npm dependencies, compiles TypeScript/Next.js production build (`npm run build`), and starts the production server (`npm run start`).

---

## 100% Offline / Air-Gapped PC Installation (USB Transfer Guide)

Once BMS is installed, **daily portal operation requires ZERO internet**. If you want to deploy BMS on an **office computer that has no internet access at all**:

1. **On any PC that has temporary internet** (your laptop or home PC):
   - Clone or extract this repository into `C:\BMS` (or `/opt/bms`).
   - Run `npm install` and `npm run build` once (this downloads `node_modules/` and builds `.next/`).
   - Download the **Node.js 20+ installer** and **PostgreSQL 17 installer** (matching the target OS/architecture) into a USB folder.
2. **On the completely offline target PC**:
   - Install **Node.js 20+** and **PostgreSQL 17** from the USB installers (create/remember a Postgres user & password, or create database `bms_seo`).
   - Copy the entire pre-built `BMS` folder (including `node_modules/` and `.next/`) to `C:\BMS`.
   - Copy `.env.example` to `.env` and set:
     - `HTTP_WORKER_ENABLED=false` *(prevents background worker from trying to fetch external websites while offline)*
     - `JWT_SECRET=<any-64-char-random-string>`
     - `BMS_TRANSPORT_MODE=http`
   - Start PostgreSQL 17, then inside `C:\BMS` run:
     ```powershell
     npm.cmd run start
     ```
   - Open `http://localhost:3000/setup` in the offline browser — everything (UI, DB bootstrap, login, TOTP 2FA QR codes, CSV/Excel/PDF exports) runs **100% locally without internet**.

---

## Step-by-Step First-Time Setup Wizard (`/setup`)

On the host PC, open **Chrome / Edge / Firefox** and visit:

```text
http://localhost:3000/setup
```

Follow the 3 screens:

1. **Step 1 — PostgreSQL 17 Connection**
   - **If using Docker (`docker-compose.yml`):** Use Host `localhost`, Port `5432`, Database `bms_seo`, User `bms`, Password `bms_password`.
   - **If using local PostgreSQL 17:** Enter your PostgreSQL username & password.
   - Click **Test Connection** — BMS automatically creates the database, tables, indexes, and default link categories if they don't exist yet.
2. **Step 2 — Transport Security Mode**
   - Choose **`http` (Recommended for Office Wi-Fi / LAN)**: Works immediately over `http://192.168.x.x:3000` without SSL certificates, allows LAN fallback login when browsers disable Geolocation on non-HTTPS origins, and sets non-`Secure` cookies so logins persist over LAN HTTP.
   - Choose **`https` (Internet / Domain Deployment)**: Enforces `Secure` cookies, mandatory GPS audit, HSTS headers, and generates a ready-to-use `Caddyfile`.
3. **Step 3 — Primary Admin Account**
   - Enter your permanent **Primary Admin Username** (cannot be renamed or deleted later) and a strong password.
   - Click **Complete Setup** — BMS writes `.env`, generates a 64-char `JWT_SECRET` if needed, locks `/setup` permanently, and redirects you to `/login`.

---

## Connecting Office Team Members Over Local Wi-Fi / LAN

**No app configuration is needed for LAN users** — `next start` automatically listens on all network interfaces (`0.0.0.0:3000`).

### 1. Find Your Host PC's LAN URL

Look at the terminal where `npm run start` is running; Next.js prints it automatically:

```text
▲ Next.js 16.5.0
- Local:         http://localhost:3000
- Network:       http://192.168.1.2:3000
```

Or check manually anytime:
- **Windows:** Open Command Prompt / PowerShell → run `ipconfig` → look for **IPv4 Address** (e.g., `192.168.1.2`).
- **Linux / macOS:** Run `hostname -I` or `ifconfig`.

Share **`http://<YOUR-HOST-IPV4>:3000`** with everyone on the same Wi-Fi/office LAN!

### 2. Allow Port `3000` in Windows / OS Firewall (1-Time Fix if LAN Devices Time Out)

If `http://localhost:3000` works on the host PC, **but** phones or other office PCs see a timeout:

- **Windows (Run PowerShell as Administrator):**
  ```powershell
  New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
  ```
- **Ubuntu / Debian (`ufw`):**
  ```bash
  sudo ufw allow 3000/tcp
  ```

### 3. Keep the Same IP Address After Router/PC Reboots (Recommended)

Router DHCP may assign a new `192.168.x.x` IP after a reboot. To lock `http://192.168.1.2:3000` permanently:
1. Log into your office Wi-Fi router (`192.168.0.1` or `192.168.1.1`).
2. Open **DHCP Reservation / Static IP Binding**.
3. Bind your host PC's MAC address to your chosen LAN IP (e.g., `192.168.1.2`).

---

## Auto-Start After PC Reboot

Running `npm run start` inside a terminal window stops if you close the window or reboot the PC.

### Windows (1-Click All-in-One Host Auto-Start, LAN HTTPS, Native EXE & System Tray)

Double-click **[`BMS-Setup.cmd`](./BMS-Setup.cmd)** (or download **`BMS-SEO-Portal-v1.3.0-Windows-Setup.exe`** from GitHub Releases) once on the Windows host PC:

- Compiles and installs the native Windows desktop executable **[`desktop/BMSDesktop.cs`](./desktop/BMSDesktop.cs)** (`dist-desktop\BMS-SEO-Portal.exe`) with Taskbar pinning support, splash launcher, and native System Tray controller.
- Configures built-in **LAN HTTPS (`https://bms.local:3443`) + mDNS responder** via [`scripts/setup-lan-https.ps1`](./scripts/setup-lan-https.ps1) and [`scripts/https-proxy.mjs`](./scripts/https-proxy.mjs) + downloadable CA cert (`/api/ca-cert`) so all office devices unlock 1-click native PWA install with zero browser warnings.
- Registers **`BMS-SEO-Portal-Boot`** in Task Scheduler (`AtStartup`, before Windows sign-in) to run PostgreSQL 17 + Next.js (`0.0.0.0:3000`) + LAN HTTPS proxy silently in the background via [`scripts/bms-host.ps1`](./scripts/bms-host.ps1) (automatically pausing during 1-click staging updates via `.bms-updating`).
- Registers **`BMS-SEO-Portal-Tray`** (`AtLogon`) + Startup shortcut for the native System Tray controller (live DB/App/TLS status, Open App, Copy LAN HTTPS/HTTP URLs, Start/Restart/Stop, Logs, Repair).

### macOS (`launchd` Auto-Start, Menu Bar App & Keychain HTTPS)

Run once from the BMS folder on the macOS host:
```bash
chmod +x scripts/*.sh && ./scripts/install-mac-host.sh
```
- Compiles native Menu Bar controller **[`desktop/mac/BMSDesktop.swift`](./desktop/mac/BMSDesktop.swift)** + `~/Applications/BMS SEO Portal.app` (with `AppIcon.icns`).
- Generates SAN Root CA + `.pfx` ([`scripts/setup-lan-https.sh`](./scripts/setup-lan-https.sh)), trusts CA in macOS Keychain, and starts `:3443` HTTPS + `bms.local` mDNS alongside PostgreSQL 17 & Next.js.
- Installs `launchd` agents (`com.bms.seo-portal.boot.plist` & `com.bms.seo-portal.menubar.plist`) for automatic background startup on login/boot.
- Opens **Windows Firewall** (`TCP 3000` inbound/outbound across all profiles + outbound `node.exe`) so all LAN/Wi-Fi users (and any configured router port-forward / domain) reach the portal without 3rd-party tunnels.
- Creates a silent **Desktop & Start Menu App shortcut** (`BMS SEO Portal` backed by [`scripts/bms-launch.vbs`](./scripts/bms-launch.vbs)) that auto-starts PostgreSQL + Server if offline before opening the standalone App window.

### Linux (`systemd`)
Create `/etc/systemd/system/bms.service`:
```ini
[Unit]
Description=BMS SEO Portal
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=/opt/bms
ExecStart=/usr/bin/npm run start
Restart=always
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```
Enable and start:
```bash
sudo systemctl enable --now bms
```

---

## Optional Public HTTPS Deployment (Reverse Proxy)

When exposing BMS on the public internet with a domain name (e.g., `https://seo.yourcompany.com`):

1. Switch to **HTTPS** mode in **Admin Panel → Security, HTTPS & 2FA** (or during `/setup`) and set `Public Origin` to `https://seo.yourcompany.com`.
2. Download the auto-generated `Caddyfile` right from the UI, or use:
   ```caddyfile
   seo.yourcompany.com {
     reverse_proxy 127.0.0.1:3000
   }
   ```
3. Run `caddy run` — Caddy handles Let's Encrypt TLS certificates automatically.
4. *(If using Nginx or Cloudflare in front, ensure `X-Forwarded-For` and `X-Forwarded-Proto: https` headers are forwarded.)*

---

## Daily Operations, Backups & Maintenance

- **Health Check Endpoint:** `GET http://localhost:3000/api/health` returns `200 {"status":"ok","db":"up","uptimeSeconds":...,"latencyMs":...}` (or `503` if PostgreSQL is unreachable).
- **1-Click In-App Portal Update (Zero Data Loss):** Primary Admin can open **Admin Panel → Security & 2FA → 1-Click Safe Update**:
  1. Checks GitHub Releases & `main` for new updates (`Offline Mode` pauses auto remote checks cleanly).
  2. Automatically creates a pre-update DB snapshot (`backups/pre-update-*.json` + `pg_dump` if available).
  3. Pulls latest code (`git pull --ff-only`), installs dependencies (`--include=dev`), auto-syncs PostgreSQL schema (`IF NOT EXISTS`), runs all unit tests, and compiles into `.next-staging` with a **real `%` progress bar** while users stay online.
  4. Prompts for **Restart Server Now** (swapping `.next-staging → .next` safely via `scripts/swap-restart.mjs` + `scripts/prestart.mjs`) and **Refresh Page Now** — `.env`, active JWT sessions, and PostgreSQL data stay 100% intact.
  5. Optional **Team Maintenance Banner** alerts active employees before restarting.
- **1-Click Web UI JSON Snapshot & Restore:** Open **Admin Panel → Security & 2FA** to **Download JSON Snapshot** (`GET /api/admin/backup?download=1`) or **Upload & Restore JSON** (`POST /api/admin/backup` in safe `Merge` or `Replace` mode — Primary Admin only).
- **Encrypted Offsite Cloud / NAS / USB Upload (Never push DB backups to public GitHub):**
  ```powershell
  # Windows: encrypt with $env:BACKUP_PASSPHRASE and upload to NAS / USB / S3 / Google Drive (rclone)
  $env:BACKUP_PASSPHRASE = "your-strong-backup-passphrase"
  powershell -ExecutionPolicy Bypass -File .\scripts\upload-backup.ps1 -Target nas -Destination "\\NAS\Backups\bms" -Encrypt
  powershell -ExecutionPolicy Bypass -File .\scripts\upload-backup.ps1 -Target s3 -Destination "s3://your-private-bucket/bms/" -Encrypt
  powershell -ExecutionPolicy Bypass -File .\scripts\upload-backup.ps1 -Target rclone -Destination "gdrive:bms-backups" -Encrypt
  ```
  ```bash
  # Linux / macOS
  export BACKUP_PASSPHRASE="your-strong-backup-passphrase"
  chmod +x scripts/upload-backup.sh && ./scripts/upload-backup.sh s3 "s3://your-private-bucket/bms/" "" --encrypt
  ```
- **Automated Database Backup Scripts (with 14-day rotation):**
  ```powershell
  # Windows PowerShell
  powershell -ExecutionPolicy Bypass -File .\scripts\backup.ps1
  ```
  ```bash
  # Linux / macOS
  chmod +x scripts/backup.sh && ./scripts/backup.sh
  ```
- **Scripted Own-Server Data Pull (Excel / BI / Archive):**
  ```powershell
  .\scripts\pull-data.ps1 -AdminUser "your_admin" -AdminPassword "your_password"
  ```
- **Database Backup (`pg_dump`) Manual Command:**
  ```bash
  pg_dump -U bms -d bms_seo -F c -f bms_backup_$(date +%F).dump
  ```
- **Database Restore (`pg_restore`):**
  ```bash
  pg_restore -U bms -d bms_seo --clean --if-exists bms_backup_YYYY-MM-DD.dump
  ```
- **Safe Update After `git pull` (Preserves `.env` & PostgreSQL):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\scripts\update.ps1
  ```
  ```bash
  chmod +x scripts/update.sh && ./scripts/update.sh
  ```

---

## Environment Variables Reference (`.env`)

| Variable | Default (`.env.example`) | Purpose |
| --- | --- | --- |
| `POSTGRES_USER` | `bms` | Docker Postgres username |
| `POSTGRES_PASSWORD` | `bms_password` | Docker Postgres password |
| `POSTGRES_DB` | `bms_seo` | Docker Postgres database name |
| `POSTGRES_PORT` | `5432` | PostgreSQL port |
| `DATABASE_URL` | `postgresql://bms:bms_password@localhost:5432/bms_seo` | Active DB connection string (managed by `/setup`) |
| `JWT_SECRET` | *(auto-generated 64-hex)* | Signs session JWTs & derives AES-256-GCM key (`>=32` chars required in production) |
| `ENCRYPTION_KEY` | *(optional, falls back to `JWT_SECRET`)* | Dedicated key source for AES-256-GCM secrets (`smtp_pass`, `totp_secret`) |
| `BMS_TRANSPORT_MODE` | `http` | `http` (LAN) or `https` (enables HSTS + strict Secure cookies) |
| `APP_TIMEZONE` | `UTC` | IANA timezone (e.g., `Asia/Kolkata`, `America/New_York`) for Today & Mon–Fri targets |
| `HTTP_WORKER_ENABLED` | `true` | Set `false` for 100% air-gapped offline labs with no outbound internet |
| `HTTP_WORKER_INTERVAL_MS` | `60000` | Background QA check interval (minimum `15000` ms) |
| `HTTP_WORKER_BATCH_SIZE` | `10` | Links checked per worker tick (`http-checker.ts` defaults to `25` if unset) |
| `HTTP_WORKER_TIMEOUT_MS` | `5000` | Timeout per remote HTTP check |

---

## Troubleshooting FAQ

- **Other devices can't open `http://192.168.x.x:3000` (connection timed out):**
  Windows Firewall is blocking port `3000`. Run the `New-NetFirewallRule` command in [Allow Port `3000`](#2-allow-port-3000-in-windows--os-firewall-1-time-fix-if-lan-devices-time-out).
- **Login says `GPS location is mandatory in HTTPS mode` over LAN HTTP:**
  Switch `transportMode` to `http` in **Admin → Security, HTTPS & 2FA** (or set `BMS_TRANSPORT_MODE=http` in `.env` and restart), because browsers disable `navigator.geolocation` on non-HTTPS LAN IPs.
- **Database connection fails (`ECONNREFUSED 127.0.0.1:5432`):**
  PostgreSQL 17 is not running. Start Docker Desktop (`docker compose up -d`) or start the Windows `postgresql-x64-17` service.
- **`JWT_SECRET must be set to a unique >= 32 character secret in production`:**
  Run `install.ps1` / `install.sh` or set a random 32+ character `JWT_SECRET` in `.env` (or re-run `/setup` on a fresh DB).
- **Employee locked out due to 2FA device loss:**
  Use one of the 8 single-use backup codes, or have an Admin temporarily toggle/reset 2FA from **Admin → Employees**.

---

## Verification & Tests

```bash
npm test            # Runs unit tests in src/lib/*.test.ts (node:test via tsx)
npx tsc --noEmit    # Strict TypeScript check
npm run build       # Production Next.js build
```

---

## Author, Publisher & License

- **Creator & Publisher:** **Abhik Maitra** — [https://theabhikmaitra.com](https://theabhikmaitra.com) (`theabhikmaitra@gmail.com`)
- **Attribution & Release Notes:** [`CHANGELOG.md`](./CHANGELOG.md), [`AUTHORS.md`](./AUTHORS.md), [`PUBLISHER.json`](./PUBLISHER.json), [`CITATION.cff`](./CITATION.cff), and [`.github/CODEOWNERS`](./.github/CODEOWNERS)
- **Project License:** **MIT License** — see [`LICENSE`](./LICENSE).
- **Third-Party Open-Source Licenses:** All 27 direct dependencies (`MIT`, `MIT-0`, `ISC`, `BSD-3-Clause`, `Apache-2.0`) and all 322 installed npm packages, plus runtime notices (`Node.js` MIT, `PostgreSQL 17` PostgreSQL License, optional `Caddy` Apache-2.0), are listed in [`THIRD_PARTY_LICENSES.md`](./THIRD_PARTY_LICENSES.md).

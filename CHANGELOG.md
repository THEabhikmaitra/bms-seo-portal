# Changelog

All notable changes to **BMS SEO Portal** are documented in this file.

## [1.3.0] - 2026-12-10

### Added
- **Agency Overview Hub (`/`)**: Unified root overview dashboard with cross-project health strip, Links Today/Month, Broken Links, Rank Drops, Content Queue, Tier/Group/Tag filtering, and direct module launch actions.
- **Projects Management & Grouping/Tagging (`/projects`, `/manage`)**: Project lead assignments, Tier/Country/Niche profiles, encrypted access vault (`canViewProjectSecrets`), onboarding SOP checklist, white-label monthly report notes, and cross-portal **Project Groups & Tags** (`projects.group_name`, `projects.tags`) searchable across Backlinks, Overview, Rankings, and Admin.
- **Multi-Channel × Multi-Location Rankings Matrix (`/rankings`)**: Track `1 URL` + keyword/prompt across reusable project geo locations (`project_locations`) and **5 channels × 20+ engines** (`keyword_rankings`):
  - **Map**: Google Maps, Apple Maps
  - **SEO**: Google, Bing, DuckDuckGo, Yahoo
  - **AEO**: AI Overview, Featured Snippet, Bing Copilot, Voice (Siri/Alexa)
  - **GEO**: ChatGPT, Perplexity, Gemini, Claude, Grok, Meta AI
  - **AAO**: ChatGPT Operator, Perplexity Action, Gemini Action, Claude Agent, Apple Intelligence, Alexa+
  - Switchable `All` scorecard, `Matrix` (`Location × Engine` inline rank & `Cited` toggle), and `Flat` views with delta tracking (`previousPos` / `bestPos`).
- **Editorial Content Pipeline (`/content`)**: `Brief → Writing → Review → QA → Published` workflow with live page HTML audit (`Title`, `H1`, `Meta`, `NoIndex`) and auto-sync into `target_links` on publish.
- **Teams & Operations (`/teams`)**: Team member capacity, workload pacing, and assignment visibility.
- **Backlinks Productivity (`/backlinks`)**:
  - Auto-focus `Published URL` on tab open/return, clipboard paste, and after submit.
  - Automatic Backlink Type inference (`inferBacklinkTypeIds`) combining structural URL patterns, BMS `domain_mappings`, and platform/path heuristics.
  - **Custom Wake-Word Voice Commands** (`users.voice_settings`): Auto-detects device microphone (with `HTTPS :3443` switcher if accessed over plain LAN HTTP), custom Wake Words (`bms`, `hey bms`, etc.) + customizable `Paste`, `Add`, and `Paste + Add` phrases + live **Test Hear** capture inside Profile hover (`ProfileMenu` & `VoiceSettingsModal`).
  - **Goal Progress Switcher**: `Time` (`D` / `W` / `M` / `3M` / `6M`) vs per-**`Users`** breakdown inside Goal hover popover (`TargetsProgressBar`).
  - **Flexible Resizable Table Columns** & clickable **Target Full URL** popover (`Copy` / `Open`).
- **Outreach, Agent, Exchange, Market & Account Modules**: Multi-provider SMTP/IMAP mailboxes with provider setup guides, IMAP reply/bounce sync, automated backlink agent logs, link exchange & marketplace workflows, and workspace billing/team account views.
- **Role-Based Module Controls**: Added `canViewManage`, `canViewContent`, and `canViewProjectSecrets` group & per-user permissions (`rbac.ts`).

### Fixed
- **Windows Swap-Restart**: Fixed `taskkill.exe` killing detached `swap-restart.mjs` via `/T` and added `robocopy /MIR` fallback across `scripts/swap-restart.mjs` and `scripts/prestart.mjs` for reliable zero-downtime `.next-staging` promotion.

## [1.2.0] - 2026-12-06
- Native Windows desktop executable (`BMSDesktop.cs` + Inno Setup installer) and macOS `.app` / `.dmg` + Menu Bar controller (`BMSDesktop.swift`).
- Built-in LAN HTTPS (`https://bms.local:3443`) reverse proxy + mDNS responder + `/api/ca-cert` one-click CA trust.
- PostgreSQL favicon/icon proxy cache (`/api/icon`).

## [1.1.1] - 2026-12-06
- 1-Click Zero-Data-Loss staged updater (`.next-staging`), JSON snapshot Backup & Restore (`/api/admin/backup`), and Admin Access Control tabs.

## [1.1.0] - 2026-12-06
- 360° Employee Data Protection (`rbac.ts`), URL masking + reveal quota, DLP `data_audit_logs`, and Mon–Fri working-day target pacing.

## [1.0.0] - 2026-12-06
- Initial self-hosted Off-Page SEO & Backlink Management Portal release on Next.js 16 + PostgreSQL 17.

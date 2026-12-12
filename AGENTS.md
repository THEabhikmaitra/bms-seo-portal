# Repository Agent Instructions (BMS SEO Portal)

This file gives coding agents (Google Antigravity, Codex, Claude Code, Cursor, Windsurf, Aider, Copilot) accurate context for `BMS`.

## Architecture

- **Framework**: Next.js 16 (App Router, React 19, TypeScript 7.0, Tailwind CSS v4).
- **Database**: PostgreSQL 17 + Drizzle ORM (`src/db/index.ts`, `src/db/schema.ts`, `src/db/bootstrap.ts`, `src/db/seed.ts`). Pool max = `20`.
- **Entry UI Pages**: `/` (Workspace), `/login`, `/ranking`, `/admin` (unified tabs + `AdminAccessControlTabs.tsx` + `AdminUpdateCard.tsx`), `/report/[token]` (public white-label client view), `/setup` (first-time DB + transport + primary admin wizard).
- **Branding & PWA**: `src/app/favicon.ico`, `src/app/icon.svg`, `src/app/apple-icon.png`, `src/app/manifest.ts`, `src/app/robots.ts`, `public/logo.svg`, `public/sw.js`, `src/components/BmsLogo.tsx`, `src/components/PwaInstaller.tsx`, `src/components/PortalFooter.tsx`.

## Security, RBAC & Operational Invariants

- **JWT & Session Revocation**: In `NODE_ENV === "production"`, `src/lib/auth.ts` rejects missing, `<32` char, or placeholder `JWT_SECRET`. `requireAuth()` & `getServerSession()` verify `users.isActive`, `users.sessionVersion`, `allowedCidrs`, and `bindSessionToIp`.
- **360° Employee RBAC & Anti-Scraping**: Group & per-user policy resolution lives in `src/lib/rbac.ts` (strictly isomorphic — **no `node:*` imports!**) and `src/lib/rbac-server.ts`. Server enforces `canExport`, `canBulkCopy`, `canCopyRow`, `canBulkImport`, `rankingScope`, `strictProjectIsolation`, `scopeDomainHints`, `maskUrls` + `/api/backlinks/[id]/reveal`, `maxPageSize`, `historyDaysLimit`, `readRateLimitPerMin`, `autoRevokeOnScrape`, and `data_audit_logs`.
- **1-Click Zero-Data-Loss Updater**: `src/lib/updater.ts` creates an auto-backup (`backups/`), pulls `main`, runs `npm install --include=dev` with `NODE_ENV: "development"` (critical when spawned from production `next start`), runs unit tests, builds into `.next-staging` (`next.config.ts` `distDir`), and restores `tsconfig.json`. `scripts/prestart.mjs` & `scripts/swap-restart.mjs` handle safe promotion/restart.
- **Backup, Native Desktop & LAN HTTPS/mDNS**: `/api/admin/backup` provides Admin JSON export + Primary-Admin transactional restore (`merge`/`replace`). `/api/app-launcher` (`src/lib/launcher.ts`) generates OS Desktop installers (`.cmd`/`.command`/`.desktop`) and zero-warning `Win+R` commands; `desktop/BMSDesktop.cs` builds `BMS-SEO-Portal.exe` (+ `BMSInstaller.iss` Setup EXE) and `desktop/mac/BMSDesktop.swift` builds macOS `.app`/`.dmg` + Swift Menu Bar controller. `BMS-Setup.cmd` / `scripts/install-mac-host.sh` + `scripts/bms-host.{ps1,sh}` configure boot auto-start, firewall, local SAN CA (`/api/ca-cert`), and `scripts/https-proxy.mjs` (`:3443` TLS + `bms.local` mDNS). `/api/icon` (`src/lib/icon-url.ts`) proxies & caches remote favicons (`<=1MB`) in PostgreSQL.
- **At-Rest Secrets**: Encrypt/decrypt `system_settings.smtp_pass` and `users.totp_secret` with `encryptSecret` / `decryptSecret` (`src/lib/crypto.ts`, AES-256-GCM `enc:v1:`). Preserve legacy plaintext compatibility.
- **LAN HTTP vs Public HTTPS**: Never force `Strict-Transport-Security` or `Secure` cookies when `BMS_TRANSPORT_MODE=http`.
- **SSRF & XSS Safety**: Always validate remote URLs via `assertSafePublicUrl` / `safeFetchPublicUrl` (`src/lib/url.ts`).
- **Multi-Instance Safety**: `runHttpStatusBatch()` in `src/lib/http-checker.ts` acquires PostgreSQL session advisory lock `pg_try_advisory_lock(884201)` on a dedicated `pool.connect()` client and unlocks in `finally`.

## Commands (Windows PowerShell & POSIX)

- Windows PowerShell 5.1: use `npm.cmd` / `npx.cmd` and separate statements with `;` (not `&&`).
- Verification:
  1. `npm test` (`npx tsx --test src/lib/*.test.ts`)
  2. `npx tsc --noEmit`
  3. `npm run build`
- Always stop any running `next start` process before running `npm run build` on Windows so `.next` files aren't locked.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

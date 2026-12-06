# Repository Agent Instructions (BMS SEO Portal)

This file gives coding agents (Google Antigravity, Codex, Claude Code, Cursor, Windsurf, Aider, Copilot) accurate context for `BMS`.

## Architecture

- **Framework**: Next.js 16 (App Router, React 19, TypeScript 5.8, Tailwind CSS v4).
- **Database**: PostgreSQL 17 + Drizzle ORM (`src/db/index.ts`, `src/db/schema.ts`, `src/db/bootstrap.ts`). Pool max = `20`.
- **Entry UI Pages**: `/` (Workspace), `/login`, `/ranking`, `/admin` (5 unified tabs), `/report/[token]` (public white-label client view), `/setup` (first-time DB + transport + primary admin wizard).

## Security & Operational Invariants

- **JWT Enforcement**: In `NODE_ENV === "production"`, `src/lib/auth.ts` rejects missing, `<32` char, or placeholder `JWT_SECRET`.
- **At-Rest Secrets**: Encrypt/decrypt `system_settings.smtp_pass` and `users.totp_secret` with `encryptSecret` / `decryptSecret` (`src/lib/crypto.ts`, AES-256-GCM `enc:v1:`). Preserve legacy plaintext read compatibility.
- **Rate Limiting**: `consumeRateLimit` / `rateLimitResponse` (`src/lib/rate-limit.ts`) protects `/api/auth/login`, `/api/auth/verify-2fa`, `/api/setup/complete`, and `/api/public/report/[token]`.
- **LAN HTTP vs Public HTTPS**: Never force `Strict-Transport-Security` or `Secure` cookies when `BMS_TRANSPORT_MODE=http`. `next.config.ts` only adds HSTS when `BMS_TRANSPORT_MODE=https`.
- **SSRF & XSS Safety**: Always validate remote URLs via `assertSafePublicUrl` / `safeFetchPublicUrl` (`src/lib/url.ts`) and build safe paths before redirecting/rendering links.
- **Multi-Instance Safety**: `runHttpStatusBatch()` in `src/lib/http-checker.ts` acquires PostgreSQL session advisory lock `pg_try_advisory_lock(884201)` on a dedicated `pool.connect()` client and unlocks in `finally`.

## Commands (Windows PowerShell & POSIX)

- Windows PowerShell 5.1: use `npm.cmd` / `npx.cmd` and separate statements with `;` (not `&&`).
- Verification:
  1. `npm test` (`npx tsx --test src/lib/*.test.ts`)
  2. `npx tsc --noEmit`
  3. `npm run build`
- Always stop any running `next start` process before running `npm run build` on Windows so `.next` files aren't locked.

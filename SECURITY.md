# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `main` / `1.1.x` | Supported |

## Built-In Enterprise Security & Anti-Exfiltration Controls

- **Session Auth**: HMAC-SHA256 JWT stored in `HttpOnly`, `SameSite=Lax` cookies; `NODE_ENV=production` strictly rejects missing, `<32` char, or placeholder `JWT_SECRET`.
- **Instant Session Revocation & IP Binding**: Active JWTs carry `sv` (`users.session_version`) and login IP (`ip`). Primary Admin force-logout or automated scrape violations immediately invalidate existing sessions (`401`); optional `bindSessionToIp` locks cookies to login IP and `allowedCidrs` enforces network CIDR allowlists (`403`).
- **360° Admin-Controlled Employee RBAC (`permission_groups` + overrides)**:
  - Granular controls for `canExport`, `canBulkCopy`, `canCopyRow`, `canBulkImport`, `rankingScope` (`off`/`self_only`/`full`), `strictProjectIsolation`, `scopeDomainHints`, `maskUrls`, `maxPageSize`, `historyDaysLimit`, `readRateLimitPerMin`, `revealQuotaPerMin`, `watermarkEnabled`, `disablePrint`, and `autoRevokeOnScrape`.
  - Masked URL reveal (`/api/backlinks/[id]/reveal`) is strictly quota-limited per minute and recorded in `data_audit_logs`.
- **At-Rest Encryption**: AES-256-GCM (`enc:v1:`) encryption for stored SMTP credentials (`system_settings.smtp_pass`) and 2FA TOTP secrets (`users.totp_secret`).
- **Rate Limiting**: Bounded sliding/fixed-window rate limiting (`429 Retry-After`) on authentication, 2FA, setup, public reports, employee list reads, URL reveals, backup downloads/restores, launcher generation, and admin updates.
- **HTTP Security Headers**: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy` (including `worker-src 'self'` and `manifest-src 'self'`), and conditional `Strict-Transport-Security` when `BMS_TRANSPORT_MODE=https`.
- **Safe Zero-Data-Loss Updates**: `/api/admin/update` is restricted to the Primary Admin (`isPrimaryAdmin`), creates an automatic pre-update database snapshot (`backups/`), builds into `.next-staging` without modifying `.env`, and executes only hardcoded fixed-argument child commands (`shell: false` for Node/Git).
- **SSRF & XSS Protection**: Strict public URL validation (`assertSafePublicUrl` / `safeFetchPublicUrl`), private/loopback IP blocking, single-pass HTML entity decoding, and validated Desktop Launcher origin sanitization (`validateLauncherOrigin`).

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public GitHub issues before coordination.

1. Use **GitHub Private Vulnerability Reporting** under the **Security** tab of this repository if enabled, OR
2. Email the maintainer directly at **`theabhikmaitra@gmail.com`** with:
   - Affected endpoint, file path, or feature
   - Reproduction steps or proof of concept
   - Potential security impact and suggested remediation (if known)

We aim to acknowledge reports within 48 hours and publish fixes promptly.

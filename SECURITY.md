# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `main` / `1.x` | Supported |

## Built-In Production Security Controls

- **Session Auth**: HMAC-SHA256 JWT stored in `HttpOnly`, `SameSite=Lax` cookies; production mode strictly requires a non-placeholder `JWT_SECRET` (`>= 32` characters).
- **At-Rest Encryption**: AES-256-GCM (`enc:v1:`) encryption for stored SMTP credentials and user TOTP secrets.
- **Rate Limiting**: In-memory bounded sliding/fixed-window rate limiting returning `429 Retry-After` on authentication, 2FA, setup, and public report token endpoints.
- **HTTP Security Headers**: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`, and conditional `Strict-Transport-Security` when `BMS_TRANSPORT_MODE=https`.
- **SSRF Protection**: Public URL validation & private/loopback IP blocking on backlink QA and metadata fetches.

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public GitHub issues before coordination.

1. Use **GitHub Private Vulnerability Reporting** under the **Security** tab of this repository if enabled, OR
2. Email the maintainer directly at **`theabhikmaitra@gmail.com`** with:
   - Affected endpoint, file path, or feature
   - Reproduction steps or proof of concept
   - Potential security impact and suggested remediation (if known)

We aim to acknowledge reports within 48 hours and publish fixes promptly.

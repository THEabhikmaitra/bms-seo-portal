# Contributing to BMS SEO Portal

Thank you for helping improve **BMS SEO Portal**!

## Development Setup

1. Clone the repository and open the root folder (`BMS`):
   ```bash
   git clone https://github.com/THEabhikmaitra/bms-seo-portal.git
   cd bms-seo-portal
   ```
2. Copy `.env.example` to `.env` and start PostgreSQL 17 (`docker compose up -d` or a local PostgreSQL 17 instance).
3. Install dependencies and start the dev server:
   ```bash
   npm install
   npm run dev
   ```
4. Complete the one-time setup at `http://localhost:3000/setup`.

## Verification Checklist Before Opening a PR

All pull requests targeting `main` must pass:

```bash
npm test            # Unit tests (src/lib/*.test.ts)
npx tsc --noEmit    # Strict TypeScript type-checking
npm run build       # Production Next.js build
```

## Coding & Security Guidelines

- **Runtime compatibility**: Avoid adding heavy external runtime dependencies; keep both LAN `http` and public `https` transport modes working cleanly. Never import `node:*` built-ins into client-bundled modules (such as `src/lib/rbac.ts`).
- **RBAC & DLP controls**: Enforce all employee data protections (`maxPageSize`, `historyDaysLimit`, `maskUrls`, `strictProjectIsolation`, `canExport`, `allowedCidrs`, `sessionVersion`) on the server in API routes, not only in React UI.
- **SSRF, Command & HTML safety**: Validate all external fetches via `safeFetchPublicUrl` (`src/lib/url.ts`), sanitize launcher origins via `validateLauncherOrigin` (`src/lib/launcher.ts`), and pass fixed argument arrays cleanly (`execFile`).
- **Secrets at rest**: Always wrap stored credentials or TOTP secrets with `encryptSecret` / `decryptSecret` (`src/lib/crypto.ts`).
- **Database migrations**: Update `src/db/schema.ts`, `src/db/bootstrap.ts`, and `src/lib/rbac-server.ts` together so fresh `/setup` installs and existing upgrades stay in sync with zero data loss.

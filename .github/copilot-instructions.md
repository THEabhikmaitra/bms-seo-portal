# Copilot Instructions — BMS SEO Portal

- Next.js 16 App Router + TypeScript 7.0 + Tailwind CSS v4 + PostgreSQL 17 + Drizzle ORM.
- Follow all invariants in `AGENTS.md`:
  - Keep `src/lib/rbac.ts` browser-safe (zero `node:*` imports).
  - Enforce RBAC groups, overrides, quotas, IP CIDRs, and `sessionVersion` server-side (`src/lib/auth.ts`, `src/lib/rbac-server.ts`, API routes).
  - Keep `NODE_ENV: "development"` on `npm install --include=dev` inside `src/lib/updater.ts` and preserve `tsconfig.json` after `.next-staging` builds.
  - Validate origins (`validateLauncherOrigin`) and external URLs (`safeFetchPublicUrl`); route remote favicons through `/api/icon` and encrypt `smtpPass`/`totpSecret` (`encryptSecret`).
  - Keep `BMS_TRANSPORT_MODE=http` LAN IPv4/TLS-proxy (`scripts/https-proxy.mjs` + `/api/ca-cert`) workflows intact without forcing HSTS or `Secure` cookies.
  - Keep all PowerShell scripts (`.ps1`) strictly 7-bit ASCII (Windows PowerShell 5.1 has no UTF-8 BOM tolerance for em-dashes).
  - Always run `npm test`, `npx tsc --noEmit`, and `npm run build` after changes.

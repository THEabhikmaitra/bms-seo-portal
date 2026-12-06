# Copilot Instructions — BMS SEO Portal

- Next.js 16 App Router + TypeScript 5.8 + Tailwind CSS v4 + PostgreSQL 17 + Drizzle ORM.
- Follow all invariants in `AGENTS.md`:
  - Keep `src/lib/rbac.ts` browser-safe (zero `node:*` imports).
  - Enforce RBAC groups, overrides, quotas, IP CIDRs, and `sessionVersion` server-side (`src/lib/auth.ts`, `src/lib/rbac-server.ts`, API routes).
  - Keep `NODE_ENV: "development"` on `npm install --include=dev` inside `src/lib/updater.ts` and preserve `tsconfig.json` after `.next-staging` builds.
  - Validate origins (`validateLauncherOrigin`) and external URLs (`safeFetchPublicUrl`); encrypt `smtpPass`/`totpSecret` (`encryptSecret`).
  - Keep `BMS_TRANSPORT_MODE=http` LAN IPv4 workflows intact without forcing HSTS or `Secure` cookies.
  - Always run `npm test`, `npx tsc --noEmit`, and `npm run build` after changes.

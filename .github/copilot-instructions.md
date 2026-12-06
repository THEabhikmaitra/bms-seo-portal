# Copilot Instructions — BMS SEO Portal

- Next.js 16 App Router + TypeScript 5.8 + Tailwind CSS v4 + PostgreSQL 17 + Drizzle ORM.
- Follow all security invariants in `AGENTS.md`:
  - Enforce `JWT_SECRET` (`>= 32` chars) in production (`src/lib/auth.ts`).
  - Use `encryptSecret` / `decryptSecret` (`src/lib/crypto.ts`) for `smtpPass` and `totpSecret`.
  - Use `safeFetchPublicUrl` (`src/lib/url.ts`) for external HTTP requests; no raw `fetch()` to untrusted user URLs.
  - Keep `BMS_TRANSPORT_MODE=http` working cleanly over LAN IPv4 without forcing HSTS or `Secure` cookies (`next.config.ts`, `src/lib/auth.ts`).
  - Always run `npm test`, `npx tsc --noEmit`, and `npm run build` after changes.

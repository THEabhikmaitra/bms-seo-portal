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

- **Runtime compatibility**: Avoid adding heavy external runtime dependencies; keep LAN `http` and public `https` transport modes working cleanly.
- **SSRF & HTML safety**: Validate all external fetches through `safeFetchPublicUrl` / `assertSafePublicUrl` in `src/lib/url.ts`.
- **Secrets at rest**: Always wrap stored credentials or TOTP secrets with `encryptSecret` / `decryptSecret` (`src/lib/crypto.ts`).
- **Rate limits**: Keep brute-force protections intact on auth, setup, and public token routes (`src/lib/rate-limit.ts`).
- **Database changes**: Update `src/db/schema.ts` and `src/db/bootstrap.ts` together so fresh `/setup` installs stay in sync.

# BMS — Off-Page SEO & Backlink Management Portal

Ultra-fast, low-bandwidth internal Off-Page SEO & Backlink Management Portal built for 100+ concurrent users using Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons, and PostgreSQL 17 (`pg` pool `max: 20` + Drizzle ORM).

## Quick Start

1. Copy `.env.example` to `.env` and set a secure `JWT_SECRET`:
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL 17:
   ```bash
   docker compose up -d
   ```
3. Install dependencies, push schema, and seed default admin (`admin` / `admin123`):
   ```bash
   npm install
   npm run db:push
   npm run db:seed
   ```
4. Build & run for production (or `npm run dev` for development):
   ```bash
   npm run build
   npm run start
   ```

## LAN HTTPS Note (Mandatory Browser GPS)

Browsers require a **Secure Context** (HTTPS or `http://localhost`) for `navigator.geolocation`. When serving 100+ LAN users over an internal IP/hostname (e.g., `https://seo.internal` or `https://192.168.1.50`), place Caddy/Nginx with a local TLS certificate (e.g., `mkcert` or internal CA) in front of `next start` (`127.0.0.1:3000`).

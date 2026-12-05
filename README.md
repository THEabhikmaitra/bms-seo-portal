# BMS — Off-Page SEO & Backlink Management Portal

Ultra-fast, low-bandwidth internal Off-Page SEO & Backlink Management Portal built for 100+ concurrent users using Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons, and PostgreSQL 17 (`pg` pool `max: 20` + Drizzle ORM).

## One-Command First-Time Install (GitHub Clone or Local Copy)

### Windows (PowerShell)
```powershell
.\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

Then open **`http://localhost:3000/setup`** in your browser to complete the one-time setup wizard:
1. **PostgreSQL Setup**: Test connection & auto-create DB/tables/indexes in one click (no manual SQL needed).
2. **Security Mode**: Choose **HTTP** (LAN-friendly non-Secure cookies + fallback audit) or **HTTPS** (strict `Secure` cookies, mandatory GPS, downloadable `Caddyfile`).
3. **Immutable Primary Admin**: Set your permanent Primary Admin ID & initial password (ID can never be changed or deleted; password is changeable from Admin Panel).
4. **2FA (Optional)**: Enable offline **TOTP Authenticator** (inline SVG QR + 8 backup codes) and/or **Email OTP** (SMTP) from **Admin → Security, HTTPS & 2FA**.

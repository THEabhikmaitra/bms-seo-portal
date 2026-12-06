[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | **Hausa** | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Tsarin Gudanar da Off-Page SEO da Backlinks na Kai-Tsaye

**BMS SEO Portal** manhaja ce mai sauri don **Link Building CRM da Binciken Ingancin Backlinks (Backlink QA)** wacce aka gina da **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM**, da **PostgreSQL 17**. Tana aiki akan kwamfutarka ko hanyar sadarwar Wi-Fi/LAN ta ofis **ba tare da biyan kuɗin SaaS ba** kuma **ba tare da intanet ba a aikin yau da kullun**.

## Manyan Fasaloli

- **Rajistar Backlink ta Kullum (`/`)**: Shigar da mahada cikin sauri, shigo da CSV/Excel gaba ɗaya, da tace bayanai nan take.
- **Binciken QA na Kai-tsaye & Gano Mahadar da Ta Bace**: Yana duba lambar HTTP, rubutun mahaɗa (anchor text), `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, `canonical`, da maɓallin binciken Google `site:` cikin dannawa 1.
- **Kiwon Aikin Ma'aikata (`/ranking`)**: Bibiyar manufa bisa ranakun aiki (Litinin–Jumma'a).
- **Rahotannin Abokan Ciniki (`/report/[token]`)**: Mahadar karatu kawai tare da fitarwa zuwa CSV, Excel (`.xlsx`), da PDF.
- **Tsaro Mai Ƙarfi (`/admin`)**: Tabbatar da `JWT_SECRET` a yanayin production, **ɓoyayyen tsarin AES-256-GCM**, iyakance yawan buƙatu (`429`), 2FA TOTP ba tare da intanet ba (QR na SVG), da `GET /api/health`.

## Saita Cikin Sauƙi da Umarni 1

### Abubuwan da Ake Buƙata
1. **Node.js 20 LTS ko sama da haka** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** ko **PostgreSQL 17** akan kwamfuta

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## Saita Ba Tare da Intanet Ko Kaɗan Ba (Ta USB)

1. A kan kwamfuta mai intanet na ɗan lokaci, gudanar da `npm install` da `npm run build`.
2. Kwafi duka babban fayil ɗin `BMS` (tare da `node_modules/` da `.next/`), tare da masu shigarwa na Node.js 20+ da PostgreSQL 17 zuwa USB sannan ka maida su kwamfutar da ba ta da intanet.
3. Kwafi `.env.example` zuwa `.env`, saita `HTTP_WORKER_ENABLED=false` da `JWT_SECRET` mai haruffa 32+.
4. Fara PostgreSQL 17 sannan ka gudanar da `npm run start`.

## Saita Na Farko (`/setup`)

Buɗe `http://localhost:3000/setup`:
1. **Haɗin PostgreSQL 17**: Host `localhost`, Port `5432`, DB `bms_seo`, User `bms`, Password `bms_password` (don Docker) sannan ka danna **Test Connection**.
2. **Yanayin Sadarwa (`Transport Mode`)**: Zaɓi **`http`** don Wi-Fi/LAN na ofis, ko **`https`** don adireshin intanet tare da Caddy.
3. **Babban Admin (`Primary Admin`)**: Saita sunan shiga na dindindin da kalmar sirri mai ƙarfi.

## Yadda Abokan Aiki Za Su Shiga Ta Wi-Fi / LAN

1. Duba layin `- Network: http://192.168.x.x:3000` (ko gudanar da `ipconfig` akan Windows / `hostname -I` akan Linux).
2. Duk wanda ke kan Wi-Fi ɗaya zai iya buɗe **`http://<IPv4-Naka>:3000`**.
3. **Idan Windows Firewall ta toshe tashar `3000`** (buɗe PowerShell a matsayin Administrator):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Saita Tare da IDEs da Kayan Aikin AI

- **IDEs**: Buɗe `BMS` a **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm**, ko **Zed** sannan ka gudanar da `.\install.ps1` / `./install.sh`.
- **Kayan Aikin AI** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama ba tare da intanet ba): Manna umarnin AI daga babban `README.md`.

## Fasalolin Enterprise da Tsaro (v1.1.0)

- **Ƙungiyoyin RBAC 360° da Binciken DLP (`/admin`)**: Ƙungiyoyin ma'aikata ƙarƙashin ikon Admin (iyakar ayyuka/kwanaki, ɓoye URL + adadin buɗewa na kullum, hana kwafi/fitarwa, rajistar audit ta DLP, kulle IP da na'ura).
- **Sabuntawa Mai Aminci cikin Dannawa 1 (Ba Tare da Asarar Bayanai Ba)**: Ci gaba da `%`, ajiyar bayanai ta atomatik kafin sabuntawa (`backups/pre-update-*.json`), ginin `.next-staging`, farfaɗowar `prestart.mjs`, da sake kunnawa cikin aminci.
- **Ajiyar JSON / Dawo da Bayanai a Web UI & Gajimare Mai Rufi**: Cikakken ajiyar PostgreSQL da ɗorawa zuwa gajimare mai rufin AES-256.
- **PWA da Mai Shigar da App na Kwamfuta**: Manhajar tebur don Windows (`.cmd`), macOS (`.command`) da Linux (`.desktop`) tare da tambarin SVG da favicon.

- **v1.2.0 Manhajojin Windows/macOS na Asali & LAN HTTPS (`bms.local:3443`)**: `BMS-SEO-Portal.exe` na Windows (`BMS-Setup.cmd`), macOS `.app` / Swift Menu Bar / `.dmg` (`install-mac-host.sh`), `bms.local` mDNS HTTPS + takardar shaida ta CA (`/api/ca-cert`), da ma'ajiyar gumaka `/api/icon`.

## Lasisi

A ƙarƙashin **MIT License** ([`LICENSE`](../../LICENSE)). Cikakken jerin lasisin fakiti yana cikin [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

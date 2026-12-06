[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | **Kiswahili** | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Mfumo wa Kujisimamia wa Off-Page SEO na Usimamizi wa Backlinks

**BMS SEO Portal** ni **CRM ya Link Building na Mfumo wa Kukagua Ubora wa Backlinks (Backlink QA)** unaoweza kujipangia mwenyewe, ulioundwa kwa **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM**, na **PostgreSQL 17**. Unafanya kazi kwenye kompyuta yako au mtandao wa ofisi (Wi-Fi/LAN) **bila gharama za SaaS za nje** na **bila kuhitaji intaneti kwa matumizi ya kila siku**.

## Sifa Kuu

- **Daftari la Backlinks la Kila Siku (`/`)**: Kuingiza viungo haraka, uingizaji wa wingi kupitia CSV/Excel, na vichujio vya papo hapo.
- **Ukaguzi wa Moja kwa Moja (Backlink QA) & Kugundua Viungo Vilivyopotea**: Hukagua hali ya HTTP, maandishi ya kiungo (anchor text), `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, `canonical`, na kitufe cha Google `site:` kwa kubofya mara moja.
- **Utendaji wa Timu (`/ranking`)**: Ufuatiliaji wa malengo kwa siku za kazi (Jumatatu–Ijumaa).
- **Ripoti za Wateja (White-Label `/report/[token]`)**: Viungo vya kutazama tu vyenye usafirishaji wa CSV, Excel (`.xlsx`), na PDF.
- **Usalama wa Biashara (`/admin`)**: Ukaguzi mkali wa `JWT_SECRET` kwenye uzalishaji, **usimbaji fiche wa AES-256-GCM**, kudhibiti wingi wa maombi (`429`), 2FA ya TOTP bila intaneti (QR ya SVG), na `GET /api/health`.

## Usakinishaji wa Haraka kwa Amri Moja

### Mahitaji
1. **Node.js 20 LTS au mpya zaidi** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** au **PostgreSQL 17** ya ndani

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## Usakinishaji Bila Intaneti 100% (Kupitia USB)

1. Kwenye kompyuta yenye intaneti ya muda, endesha `npm install` kisha `npm run build`.
2. Nakili folda nzima ya `BMS` (pamoja na `node_modules/` na `.next/`), na visakinishi vya Node.js 20+ na PostgreSQL 17 kupitia USB kwenda kwenye kompyuta isiyo na intaneti.
3. Nakili `.env.example` kuwa `.env`, weka `HTTP_WORKER_ENABLED=false` na `JWT_SECRET` yenye herufi 32+.
4. Anzisha PostgreSQL 17 kisha endesha `npm run start`.

## Mchawi wa Kwanza wa Usanidi (`/setup`)

Fungua `http://localhost:3000/setup`:
1. **Muunganisho wa PostgreSQL 17**: Host `localhost`, Port `5432`, DB `bms_seo`, User `bms`, Password `bms_password` (kwa Docker) kisha bofya **Test Connection**.
2. **Njia ya Usafirishaji (`Transport Mode`)**: Chagua **`http`** kwa Wi-Fi/LAN ya ofisi, au **`https`** kwa kikoa cha umma na Caddy.
3. **Msimamizi Mkuu (`Primary Admin`)**: Weka jina la msimamizi wa kudumu na nenosiri imara.

## Jinsi Timu Inavyounganisha Kupitia Wi-Fi / LAN ya Ofisi

1. Tazama mstari wa `- Network: http://192.168.x.x:3000` (au endesha `ipconfig` kwenye Windows / `hostname -I` kwenye Linux).
2. Kila mtu aliye kwenye Wi-Fi hiyohiyo afungue **`http://<IPv4-YAKO>:3000`** kwenye kivinjari.
3. **Ikiwa Windows Firewall inazuia mlango `3000`** (fungua PowerShell kama Administrator):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Usanidi kwa Kutumia IDE na Zana za AI

- **IDEs**: Fungua `BMS` katika **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm**, au **Zed** na endesha `.\install.ps1` / `./install.sh` kwenye terminal.
- **Zana za AI** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama bila intaneti): Nakili na kubandika amri ya pamoja iliyo kwenye `README.md` kuu.

## Vipengele vya Enterprise na Usalama (v1.1.0)

- **Makundi ya RBAC 360° na Ukaguzi wa DLP (`/admin`)**: Makundi ya wafanyakazi yanayosimamiwa na Admin (mipaka ya miradi/siku, kuficha URL + kiwango cha kila siku cha kuona, kuzuia kunakili/kutoa data, kumbukumbu za DLP, kufunga IP na kifaa cha QR).
- **Sasisho Salama kwa Bofya 1 (Hakuna Kupoteza Data)**: Maendeleo halisi ya `%`, nakala rudufu kabla ya kusasisha (`backups/pre-update-*.json`), ujenzi wa `.next-staging`, urejeshaji wa `prestart.mjs`, na kuwasha upya kwa usalama.
- **Nakala Rudufu / Rejesha ya JSON mtandaoni na Wingu Lililosimbwa**: Hifadhi kamili ya PostgreSQL na kupakia kwa usimbaji fiche wa AES-256.
- **PWA na Kisakinishi cha App ya Kompyuta**: Vizindua vya moja kwa moja vya Windows (`.cmd`), macOS (`.command`), na Linux (`.desktop`) vyenye nembo maalum ya SVG na favicon.

- **v1.2.0 Programu Asili za Windows/macOS na LAN HTTPS (`bms.local:3443`)**: `BMS-SEO-Portal.exe` na kisakinishi (`BMS-Setup.cmd`), macOS `.app` / Swift Menu Bar / `.dmg` (`install-mac-host.sh`), `bms.local` mDNS HTTPS + cheti cha CA (`/api/ca-cert`) na akiba ya aikoni `/api/icon`.

## Leseni

Chini ya **Leseni ya MIT** ([`LICENSE`](../../LICENSE)). Leseni zote za programu za wahusika wengine ziko katika [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

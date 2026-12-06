[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | **Yorùbá** | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Ètò Ìṣàkóso Off-Page SEO àti Backlinks Aládàáni

**BMS SEO Portal** jẹ́ ètò **Link Building CRM àti Àyẹ̀wò Dídára Backlinks (Backlink QA)** tí a fi **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM**, àti **PostgreSQL 17** kọ́. Ó ń ṣiṣẹ́ lórí kọ̀mpútà rẹ tàbí nẹ́tiwọ́ọ̀kì Wi-Fi/LAN ọ́fíìsì **láìsí ìnáwó SaaS** àti **láì nílò ìkànnì ayélujára fún iṣẹ́ ojoojúmọ́**.

## Àwọn Ẹ̀yà Pàtàkì

- **Àkọsílẹ̀ Backlink Ojoojúmọ́ (`/`)**: Fífikún àsopọ̀ kíákíá, gbígbé CSV/Excel wọlé lẹ́ẹ̀kan ṣoṣo, àti àlẹ̀mọ́ lẹ́sẹ̀kẹsẹ̀.
- **Àyẹ̀wò QA Aládàáni & Aṣàwárí Àsopọ̀ Tí Ó Sọnù**: Ń ṣàyẹ̀wò ipò HTTP, ọ̀rọ̀ ìdákọ̀ró (anchor text), `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, `canonical`, àti bọ́tìnì Google `site:` ní ìtẹ̀ kan ṣoṣo.
- **Àṣeyọrí Ẹgbẹ́ (`/ranking`)**: Ìtọ́pinpin àfojúsùn fún ọjọ́ iṣẹ́ (Ọjọ́ Ajé–Ọjọ́ Ẹtì).
- **Ìròyìn Oníbàárà (`/report/[token]`)**: Àsopọ̀ ààbò fún kíkà nìkan pẹ̀lú títẹ̀ jáde sí CSV, Excel (`.xlsx`), àti PDF.
- **Ààbò Gíga (`/admin`)**: Dídániloju `JWT_SECRET` ní production, **ìfipamọ́ AES-256-GCM**, dídín ìbéèrè kù (`429`), 2FA TOTP láìsí ayélujára (SVG QR), àti `GET /api/health`.

## Ìṣètò Kíákíá Ní Àṣẹ Kan Ṣoṣo

### Ohun Tí A Nílò
1. **Node.js 20 LTS tàbí jù bẹ́ẹ̀ lọ** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** tàbí **PostgreSQL 17** lórí kọ̀mpútà

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## Ìṣètò Láìsí Ayélujára 100% (Lílo USB)

1. Lórí kọ̀mpútà tí ó ní ayélujára ìgbà díẹ̀, ṣiṣẹ́ `npm install` àti `npm run build`.
2. Da gbogbo fódà `BMS` (`node_modules/` àti `.next/` pẹ̀lú), àti àwọn olùṣètò Node.js 20+ àti PostgreSQL 17 sínú USB lọ sí kọ̀mpútà tí kò ní ayélujára.
3. Da `.env.example` sí `.env`, ṣètò `HTTP_WORKER_ENABLED=false` àti `JWT_SECRET` tí ó tó lẹ́tà 32+.
4. Bẹ̀rẹ̀ PostgreSQL 17 kí o sì ṣiṣẹ́ `npm run start`.

## Olùrànlọ́wọ́ Ìṣètò Àkọ́kọ́ (`/setup`)

Ṣí `http://localhost:3000/setup`:
1. **Ìsopọ̀ PostgreSQL 17**: Host `localhost`, Port `5432`, DB `bms_seo`, User `bms`, Password `bms_password` (fún Docker) kí o tẹ **Test Connection**.
2. **Ọ̀nà Ìfiránṣẹ́ (`Transport Mode`)**: Yan **`http`** fún Wi-Fi/LAN ọ́fíìsì, tàbí **`https`** fún ìkànnì gbogbogbò pẹ̀lú Caddy.
3. **Alákòóso Àkọ́kọ́ (`Primary Admin`)**: Ṣètò orúkọ alákòóso títí láé àti ọ̀rọ̀ aṣínà tó lágbára.

## Bóyá Àwọn Akẹgbẹ́ Lè Darapọ̀ Lórí Wi-Fi / LAN

1. Wo ìlà `- Network: http://192.168.x.x:3000` (tàbí ṣiṣẹ́ `ipconfig` lórí Windows / `hostname -I` lórí Linux).
2. Gbogbo ènìyàn lórí Wi-Fi kan náà lè ṣí **`http://<IPv4-Rẹ>:3000`**.
3. **Bí Windows Firewall bá dí èbúté `3000` lọ́nà** (PowerShell gẹ́gẹ́ bí Administrator):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Lílo Pẹ̀lú IDEs àti Àwọn Irinṣẹ́ AI

- **IDEs**: Ṣí `BMS` nínú **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm**, tàbí **Zed** kí o ṣiṣẹ́ `.\install.ps1` / `./install.sh`.
- **Irinṣẹ́ AI** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama láìsí ayélujára): Lẹ̀ àṣẹ AI láti inú `README.md` àkọ́kọ́.

## Àwọn Ẹ̀yà Enterprise àti Ààbò (v1.1.0)

- **Àwọn Ẹgbẹ́ RBAC 360° àti Àyẹ̀wò DLP (`/admin`)**: Àwọn ẹgbẹ́ òṣìṣẹ́ lábẹ́ àṣẹ Admin (ìdíwọ̀n iṣẹ́/ọjọ́, ìbòjú URL + iye ìṣípayá ojoojúmọ́, dídènà ẹ̀dà/ìkójáde, ìwé àkọsílẹ̀ DLP, ìtìpa IP àti QR).
- **Ìmúdójúìwọ̀n Ààbò ní Ìtẹ̀ 1 (Láìsí Àdánù Dátà)**: Ìlọsíwájú gidi ní `%`, àkójọ ìpamọ́ aládàáni (`backups/pre-update-*.json`), ìkọ́ `.next-staging`, ìmúpadàbọ̀sípò `prestart.mjs`, àti ìbẹ̀rẹ̀ tuntun láìléwu.
- **Ìpamọ́ / Ìmúpadàbọ̀ JSON Web UI & Àwọsánmọ̀ Tí A Fipamọ́**: Àwòrán PostgreSQL kíkún àti ìgbejade AES-256 sí àwọsánmọ̀.
- **PWA & Olùfi-sínú App Kọ̀mpútà Aládàáni**: Fún Windows (`.cmd`), macOS (`.command`), àti Linux (`.desktop`) pẹ̀lú àmì SVG àti favicon àdáni.

- **v1.2.0 Àwọn App Windows/macOS Àdáni & LAN HTTPS (`bms.local:3443`)**: `BMS-SEO-Portal.exe` Windows (`BMS-Setup.cmd`), macOS `.app` / Swift Menu Bar / `.dmg` (`install-mac-host.sh`), `bms.local` mDNS HTTPS + ìwé-ẹ̀rí CA (`/api/ca-cert`), àti àṣìkò `/api/icon`.

## Ìwé-àṣẹ

Labẹ́ **MIT License** ([`LICENSE`](../../LICENSE)). Àwọn ìwé-àṣẹ mìíràn wà ní [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

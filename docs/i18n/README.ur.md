[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | **اردو** | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — سیلف ہوسٹڈ آف پیج SEO اور بیک لنک مینجمنٹ سسٹم

**BMS SEO Portal** ایک تیز، سیلف ہوسٹڈ **Off-Page SEO، لنک بلڈنگ CRM اور بیک لنک QA پورٹل** ہے جو **Next.js 16**، **TypeScript**، **Tailwind CSS**، **Drizzle ORM** اور **PostgreSQL 17** پر بنایا گیا ہے۔ یہ آپ کے اپنے کمپیوٹر یا آفس Wi-Fi/LAN پر **بغیر کسی ماہانہ SaaS فیس** اور **روزمرہ استعمال میں انٹرنیٹ کے بغیر** چلتا ہے۔

## اہم خصوصیات

- **روزانہ بیک لنک لاگ (`/`)**: تیز لنک انٹری، بلک CSV/Excel پیسٹ امپورٹ اور فوری فلٹرز۔
- **خودکار Backlink QA اور Lost-Link ڈیٹیکٹر**: HTTP اسٹیٹس کوڈ، اینکر ٹیکسٹ، `rel` (`dofollow`/`nofollow`/`sponsored`)، `noindex`، `robots.txt`، کینونیکل چیک اور 1-کلک Google `site:` بٹن۔
- **ٹیم کارکردگی (`/ranking`)**: پیر تا جمعہ ورکنگ ڈیز کے مطابق ہدف ٹریکنگ۔
- **وائٹ لیبل کلائنٹ رپورٹس (`/report/[token]`)**: ٹوکن سے محفوظ CSV، Excel (`.xlsx`) اور PDF ایکسپورٹ۔
- **ایڈمن کنسول اور سیکیورٹی (`/admin`)**: پروڈکشن `JWT_SECRET` چیک، **AES-256-GCM انکرپشن**، ریٹ لمیٹنگ (`429`)، آف لائن TOTP 2FA QR کوڈ اور `GET /api/health`۔

## 1-کمانڈ آسان انسٹالیشن

### ضروری تقاضے
1. **Node.js 20 LTS یا نیا ورژن** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** یا لوکل **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## 100% آف لائن (بغیر انٹرنیٹ) انسٹالیشن (USB گائیڈ)

1. انٹرنیٹ والے کمپیوٹر پر ایک بار `npm install` اور `npm run build` چلائیں۔
2. پورا `BMS` فولڈر (`node_modules/` اور `.next/` سمیت)، Node.js 20+ اور PostgreSQL 17 انسٹالرز USB کے ذریعے آف لائن کمپیوٹر پر کاپی کریں۔
3. `.env.example` سے `.env` بنائیں، `HTTP_WORKER_ENABLED=false` اور 32+ حروف کا `JWT_SECRET` سیٹ کریں۔
4. PostgreSQL 17 اسٹارٹ کریں اور چلائیں: `npm run start`

## پہلی بار سیٹ اپ وزرڈ (`/setup`)

براؤزر میں `http://localhost:3000/setup` کھولیں:
1. **PostgreSQL 17 کنکشن**: Host `localhost`، Port `5432`، DB `bms_seo`، User `bms`، Password `bms_password` (Docker کے لیے) ڈالیں اور **Test Connection** دبائیں۔
2. **Transport Mode**: آفس Wi-Fi/LAN کے لیے **`http`** منتخب کریں (پبلک ڈومین SSL کے لیے **`https`**)۔
3. **Primary Admin**: مستقل ایڈمن یوزرنیم اور مضبوط پاسورڈ سیٹ کریں۔

## آفس Wi-Fi / LAN پر ٹیم کو کیسے جوڑیں

1. ٹرمینل میں `- Network: http://192.168.x.x:3000` دیکھیں (یا Windows میں `ipconfig` / Linux میں `hostname -I` چلائیں)۔
2. اسی Wi-Fi پر موجود تمام ساتھی براؤزر میں **`http://<آپ-کا-IPv4>:3000`** کھولیں۔
3. **اگر Windows Firewall بلاک کرے** (Admin PowerShell میں چلائیں):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## IDE اور AI ٹولز کے ساتھ سیٹ اپ

- **IDE**: **VS Code**، **Google Antigravity**، **Cursor**، **Windsurf**، **WebStorm** یا **Zed** میں `BMS` فولڈر کھولیں اور ٹرمینل میں `.\install.ps1` / `./install.sh` چلائیں۔
- **AI ٹولز** (Antigravity، Cursor، Claude Code، Codex CLI، Gemini CLI، Copilot، Cline/Ollama آف لائن): مین `README.md` کا تیار پرامپٹ پیسٹ کریں۔

## v1.1.0 انٹرپرائز اور سیکیورٹی خصوصیات

- **360° RBAC گروپس اور DLP آڈٹ (`/admin`)**: ایڈمن کے مکمل کنٹرول میں ایمپلائی گروپس (پروجیکٹ/دن کی حدود، URL ماسکنگ + روزانہ Reveal کوٹہ، کاپی/سلیکشن/ایکسپورٹ کنٹرول، DLP آڈٹ لاگز، IP اور QR ڈیوائس لاک)۔
- **1-کلک سیف اپڈیٹر (زیرو ڈیٹا لاس)**: حقیقی `%` پروگریس بار، اپڈیٹ سے پہلے آٹو بیک اپ (`backups/pre-update-*.json`)، `.next-staging` بلڈ، خودکار `prestart.mjs` ریکوری اور محفوظ ری اسٹارٹ۔
- **ویب UI JSON بیک اپ / بحالی اور انکرپٹڈ کلاؤڈ**: مکمل PostgreSQL سنیپ شاٹ ڈاؤن لوڈ/بحالی اور AES-256 کلاؤڈ اپ لوڈ۔
- **PWA اور آٹو ڈیسک ٹاپ ایپ انسٹالر**: Windows (`.cmd`)، macOS (`.command`) اور Linux (`.desktop`) کے لیے کسٹم SVG لوگو اور favicon کے ساتھ ایپ موڈ۔

- **v1.2.0 مقامی Windows/macOS ایپس اور LAN HTTPS (`bms.local:3443`)**: مقامی `BMS-SEO-Portal.exe` اور انسٹالر (`BMS-Setup.cmd`)، macOS `.app` / Swift مینو بار / `.dmg` (`install-mac-host.sh`)، `bms.local` mDNS HTTPS + 1-کلک CA سرٹیفکیٹ (`/api/ca-cert`)، اور `/api/icon` کیشنگ۔

## لائسنس

**MIT License** ([`LICENSE`](../../LICENSE)) کے تحت دستیاب ہے۔ تمام تھرڈ پارٹی لائسنس [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md) میں درج ہیں۔

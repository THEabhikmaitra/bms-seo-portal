[English](../../README.md) | **বাংলা** | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — সেল্ফ-হোস্টেড অফ-পেজ SEO এবং ব্যাকলিংক ম্যানেজমেন্ট সিস্টেম

**BMS SEO Portal** একটি দ্রুত, সেল্ফ-হোস্টেড **Off-Page SEO, Link Building CRM এবং Backlink QA পোর্টাল**, যা **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM** এবং **PostgreSQL 17** দিয়ে তৈরি। এটি আপনার নিজের কম্পিউটার বা অফিস Wi-Fi/LAN নেটওয়ার্কে **কোনো মাসিক SaaS খরচ ছাড়াই** এবং **দৈনন্দিন কাজে ইন্টারনেট ছাড়াই** চলে।

## মূল বৈশিষ্ট্য

- **দৈনিক ব্যাকলিংক লগ (`/`)**: দ্রুত লিংক এন্ট্রি, বাল্ক CSV/Excel পেস্ট ইম্পোর্ট এবং তাৎক্ষণিক ফিল্টারিং।
- **স্বয়ংক্রিয় Backlink QA ও Lost-Link ডিটেক্টর**: HTTP স্ট্যাটাস কোড, অ্যাঙ্কর টেক্সট, `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, ক্যানোনিকাল চেক এবং ১-ক্লিক Google `site:` ইনডেক্স বাটন।
- **টিম পারফরম্যান্স (`/ranking`)**: সোম–শুক্র কর্মদিবস অনুযায়ী লক্ষ্যমাত্রা ট্র্যাকিং।
- **হোয়াইট-লেবেল ক্লায়েন্ট রিপোর্ট (`/report/[token]`)**: টোকেন-সুরক্ষিত CSV, Excel (`.xlsx`) এবং PDF এক্সপোর্ট।
- **অ্যাডমিন কনসোল ও নিরাপত্তা (`/admin`)**: প্রোডাকশনে `JWT_SECRET` যাচাই, **AES-256-GCM এনক্রিপশন**, রেট লিমিটিং (`429`), অফলাইন TOTP 2FA QR কোড এবং `GET /api/health` চেক।

## ১-কমান্ড সহজ ইনস্টলেশন

### যা প্রয়োজন
1. **Node.js 20 LTS বা তার নতুন** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** অথবা স্থানীয় **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## ১০০% অফলাইন (ইন্টারনেট ছাড়া) PC ইনস্টলেশন (USB গাইড)

1. ইন্টারনেট আছে এমন একটি PC-তে একবার `npm install` এবং `npm run build` চালান।
2. পুরো `BMS` ফোল্ডার (`node_modules/` এবং `.next/` সহ), Node.js 20+ ও PostgreSQL 17 ইনস্টলার USB-তে নিয়ে অফলাইন PC-তে কপি করুন।
3. `.env.example` থেকে `.env` তৈরি করুন, `HTTP_WORKER_ENABLED=false` এবং ৩২+ অক্ষরের একটি `JWT_SECRET` দিন।
4. PostgreSQL 17 চালু করে চালান: `npm run start`

## প্রথমবার সেটআপ উইজার্ড (`/setup`)

ব্রাউজারে `http://localhost:3000/setup` খুলুন:
1. **PostgreSQL 17 সংযোগ**: Host `localhost`, Port `5432`, DB `bms_seo`, User `bms`, Password `bms_password` (Docker-এর জন্য) দিয়ে **Test Connection** ক্লিক করুন।
2. **Transport Mode**: অফিস Wi-Fi/LAN-এর জন্য **`http`** বেছে নিন (পাবলিক ডোমেইন SSL-এর জন্য **`https`**)।
3. **Primary Admin**: স্থায়ী অ্যাডমিন ইউজারনেম ও শক্তিশালী পাসওয়ার্ড সেট করুন।

## অফিস Wi-Fi / LAN-এ অন্য টিম মেম্বাররা কীভাবে ব্যবহার করবেন

1. সার্ভার চালু করার সময় টার্মিনালে `- Network: http://192.168.x.x:3000` দেখাবে (অথবা Windows-এ `ipconfig` / Linux-এ `hostname -I` চালান)।
2. একই Wi-Fi-এ থাকা সবাইকে ব্রাউজারে **`http://<আপনার-IPv4>:3000`** খুলতে বলুন।
3. **Windows Firewall ব্লক করলে** (Admin PowerShell-এ চালান):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## IDE ও AI টুলস দিয়ে সেটআপ

- **IDE**: **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm** বা **Zed**-এ `BMS` ফোল্ডার খুলে টার্মিনাল থেকে `.\install.ps1` / `./install.sh` চালান।
- **AI টুলস** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama অফলাইন): মূল `README.md`-এর রেডিমেড প্রম্পট পেস্ট করলেই AI নিজে সেটআপ ও চালু করে দেবে।

## v1.1.0 এন্টারপ্রাইজ ও নিরাপত্তা বৈশিষ্ট্য

- **৩৬০° RBAC গ্রুপ ও DLP অডিট (`/admin`)**: সম্পূর্ণ অ্যাডমিন-নিয়ন্ত্রিত কর্মী গ্রুপ (প্রজেক্ট/তারিখ সীমা, URL মাস্কিং + দৈনিক Reveal কোটা, কপি/সিলেকশন/এক্সপোর্ট ব্লক, DLP অডিট লগ, IP ও ব্রাউজার ডিভাইস লক)।
- **১-ক্লিক সেফ আপডেটার (Zero Data Loss)**: রিয়েল `%` প্রগ্রেস বার, আপডেটের আগে অটো ব্যাকআপ (`backups/pre-update-*.json`), `.next-staging` বিল্ড, অটো `prestart.mjs` রিকভারি এবং নিরাপদ রিস্টার্ট।
- **ওয়েব UI JSON ব্যাকআপ / রিস্টোর ও এনক্রিপ্টেড ক্লাউড**: এক ক্লিকে সম্পূর্ণ ডেটাবেজ ডাউনলোড/রিস্টোর ও AES-256 ক্লাউড ব্যাকআপ আপলোড।
- **PWA ও অটো ডেস্কটপ অ্যাপ ইনস্টলার**: Windows (`.cmd`), macOS (`.command`) ও Linux (`.desktop`)-এর জন্য নিজস্ব ব্র্যান্ড SVG লোগো ও favicon সহ অ্যাপ মোড।

- **v1.2.0 নেটিভ Windows/macOS অ্যাপ ও LAN HTTPS (`bms.local:3443`)**: নেটিভ `BMS-SEO-Portal.exe` ও Windows সেটআপ (`BMS-Setup.cmd`), macOS `.app` / Swift মেনু বার / `.dmg` (`install-mac-host.sh`), `bms.local` mDNS HTTPS + ১-ক্লিক CA সার্টিফিকেট (`/api/ca-cert`) এবং PostgreSQL-এ ক্যাশড `/api/icon` প্রক্সি।

## লাইসেন্স

**MIT License** ([`LICENSE`](../../LICENSE))-এর অধীনে প্রকাশিত। সকল থার্ড-পার্টি লাইসেন্স [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md)-এ দেখুন।

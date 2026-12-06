[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | **العربية** | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — نظام مستضاف ذاتيًا لإدارة السيو الخارجي والروابط الخلفية (Backlinks)

**BMS SEO Portal** هو نظام **CRM لبناء الروابط وفحص جودة الباك لينك (Backlink QA)** مستضاف ذاتيًا، مبني باستخدام **Next.js 16** و **TypeScript** و **Tailwind CSS** و **Drizzle ORM** و **PostgreSQL 17**. يعمل على جهازك أو شبكة Wi-Fi/LAN الخاصة بالمكتب **بدون رسوم شهرية** و**بدون الحاجة للإنترنت في العمل اليومي**.

## الميزات الرئيسية

- **سجل الروابط اليومي (`/`)**: إدخال سريع، استيراد جماعي CSV/Excel، وفلاتر فورية.
- **فحص الجودة التلقائي وكاشف الروابط المفقودة**: التحقق من حالة HTTP، نص الرابط (Anchor Text)، سمة `rel` (`dofollow`/`nofollow`/`sponsored`)، وسوم `noindex`، ملف `robots.txt`، علامة `canonical`، وزر فحص `site:` في Google بنقرة واحدة.
- **ترتيب وأهداف الفريق (`/ranking`)**: تتبع الأهداف حسب أيام العمل (الإثنين–الجمعة).
- **تقارير العملاء بالعلامة البيضاء (`/report/[token]`)**: روابط محمية للمشاهدة مع التصدير بصيغ CSV و Excel (`.xlsx`) و PDF.
- **الأمان ولوحة التحكم (`/admin`)**: إلزامية `JWT_SECRET` في الإنتاج، **تشفير AES-256-GCM**، تحديد معدل الطلبات (`429`)، مصادقة 2FA عبر TOTP بدون إنترنت (رمز QR SVG)، ونقطة فحص `GET /api/health`.

## التثبيت السريع بأمر واحد

### المتطلبات
1. **Node.js 20 LTS أو أحدث** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** أو قاعدة بيانات **PostgreSQL 17** محلية

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## التثبيت دون اتصال بالإنترنت 100% (عبر فلاشة USB)

1. على جهاز متصل مؤقتًا بالإنترنت، نفّذ `npm install` ثم `npm run build`.
2. انسخ مجلد `BMS` بالكامل (شاملاً `node_modules/` و `.next/`) مع مثبتات Node.js 20+ و PostgreSQL 17 إلى الجهاز المعزول عبر USB.
3. أنشئ `.env` من `.env.example`، واضبط `HTTP_WORKER_ENABLED=false` ومفتاح `JWT_SECRET` لا يقل عن 32 حرفًا.
4. شغّل PostgreSQL 17 ثم نفّذ `npm run start`.

## معالج الإعداد الأولي (`/setup`)

افتح `http://localhost:3000/setup` في المتصفح:
1. **اتصال PostgreSQL 17**: أدخل Host `localhost`، Port `5432`، قاعدة البيانات `bms_seo`، المستخدم `bms`، كلمة المرور `bms_password` (لـ Docker) واضغط **Test Connection**.
2. **وضع النقل**: اختر **`http`** لشبكة المكتب Wi-Fi/LAN، أو **`https`** لنطاق عام مع Caddy.
3. **المسؤول الرئيسي**: أنشئ حساب المدير الدائم وكلمة مرور قوية.

## ربط أعضاء الفريق عبر شبكة Wi-Fi / LAN المحلية

1. راجع سطر `- Network: http://192.168.x.x:3000` في الطرفية (أو نفّذ `ipconfig` على Windows / `hostname -I` على Linux).
2. يفتح كل عضو على نفس الشبكة العنوان **`http://<IPv4-الخاص-بك>:3000`**.
3. **إذا منع جدار الحماية في Windows المنفذ `3000`** (في PowerShell كمسؤول):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## الإعداد باستخدام بيئات التطوير (IDEs) وأدوات الذكاء الاصطناعي

- **IDEs**: افتح مجلد `BMS` في **VS Code** أو **Google Antigravity** أو **Cursor** أو **Windsurf** أو **WebStorm** أو **Zed** وشغّل `.\install.ps1` / `./install.sh` من الطرفية المدمجة.
- **أدوات الذكاء الاصطناعي** (Antigravity، Cursor، Claude Code، Codex CLI، Gemini CLI، Copilot، Cline/Ollama بدون إنترنت): الصق الأمر الموحد الموجود في `README.md` الرئيسي.

## ميزات المؤسسات والأمان (v1.1.0)

- **مجموعات الصلاحيات 360° وتدقيق منع تسرب البيانات DLP (`/admin`)**: مجموعات موظفين يتحكم بها المدير بالكامل (تقييد المشاريع والأيام، إخفاء الروابط مع حصة كشف يومية، منع النسخ/التحديد/التصدير، سجل تدقيق DLP، قفل الجلسة بالـ IP والرمز).
- **تحديث آمن بنقرة واحدة (بدون فقدان للبيانات)**: شريط تقدم حقيقي بالـ `%`، نسخة احتياطية تلقائية قبل التحديث (`backups/pre-update-*.json`)، بناء مرحلي (`.next-staging`)، استعادة تلقائية عبر `prestart.mjs`، وإعادة تشغيل آمنة.
- **نسخ احتياطي واستعادة JSON عبر الواجهة وسحابة مشفرة**: تصدير واستعادة كاملة لقاعدة البيانات مع تشفير AES-256 للنسخ السحابية.
- **تطبيق ويب تقدمي PWA ومثبّت سطح مكتب تلقائي**: لنظام Windows (`.cmd`) و macOS (`.command`) و Linux (`.desktop`) مع شعار SVG مخصص و favicon.

- **تطبيقات سطح المكتب الأصلية v1.2.0 + HTTPS محلي (`bms.local:3443`)**: تطبيق `BMS-SEO-Portal.exe` الأصلي ومثبت Windows (`BMS-Setup.cmd`)، تطبيق macOS `.app` وشريط القوائم Swift و `.dmg` (`install-mac-host.sh`)، بروكسي `bms.local` HTTPS مع mDNS وشهادة CA (`/api/ca-cert`)، وتخزين الأيقونات `/api/icon`.

## الرخصة

مرخص بموجب **رخصة MIT** ([`LICENSE`](../../LICENSE)). جميع تراخيص الحزم الخارجية مذكورة في [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

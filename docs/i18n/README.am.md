[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | **አማርኛ** | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — በራስ የሚስተናገድ Off-Page SEO እና የBacklink አስተዳደር ስርዓት

**BMS SEO Portal** በ **Next.js 16**፣ **TypeScript**፣ **Tailwind CSS**፣ **Drizzle ORM** እና **PostgreSQL 17** የተገነባ ፈጣን፣ በራስ የሚስተናገድ **Link Building CRM እና የBacklink ጥራት መቆጣጠሪያ (QA)** ነው። በራስዎ ኮምፒውተር ወይም በቢሮ Wi-Fi/LAN ላይ **ያለምንም ወርሃዊ ክፍያ** እና **በዕለት ተዕለት ሥራ ያለ ኢንተርኔት** ይሰራል።

## ዋና ዋና ባህሪያት

- **ዕለታዊ የBacklink መዝገብ (`/`)**: ፈጣን አገናኝ ማስገባት፣ በCSV/Excel በጅምላ ማስገባት እና ፈጣን ማጣሪያዎች።
- **ራስ-ሰር Backlink QA እና የጠፋ አገናኝ መለያ**: የHTTP ሁኔታን፣ anchor text፣ `rel` (`dofollow`/`nofollow`/`sponsored`)፣ `noindex`፣ `robots.txt`፣ `canonical` እና በ1 ጠቅታ Google `site:` ፍተሻ ይሰራል።
- **የቡድን አፈጻጸም (`/ranking`)**: ከሰኞ–አርብ የሥራ ቀናት ግብ መከታተያ።
- **የደንበኛ ሪፖርቶች (`/report/[token]`)**: በቶከን የተጠበቁ ሪፖርቶች ከCSV፣ Excel (`.xlsx`) እና PDF ወደ ውጭ መላክ ጋር።
- **ከፍተኛ ደህንነት (`/admin`)**: በproduction ላይ `JWT_SECRET` ማረጋገጫ፣ **AES-256-GCM ምስጠራ**፣ rate limiting (`429`)፣ ያለ ኢንተርኔት የሚሰራ TOTP 2FA (SVG QR) እና `GET /api/health`።

## በ1 ትዕዛዝ ፈጣን ጭነት

### የሚያስፈልጉ ነገሮች
1. **Node.js 20 LTS ወይም ከዚያ በላይ** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** ወይም በኮምፒውተር ላይ የተጫነ **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## 100% ያለ ኢንተርኔት ጭነት (በUSB)

1. ጊዜያዊ ኢንተርኔት ባለው ኮምፒውተር ላይ አንዴ `npm install` እና `npm run build` ያስኪዱ።
2. ሙሉውን የ`BMS` አቃፊ (`node_modules/` እና `.next/` ጨምሮ) እንዲሁም የNode.js 20+ እና PostgreSQL 17 ጫኚዎችን በUSB ወደ ኦፍላይን ኮምፒውተር ይቅዱ።
3. `.env.example`ን ወደ `.env` ይቀይሩ፣ `HTTP_WORKER_ENABLED=false` እና 32+ ፊደላት ያለው `JWT_SECRET` ያስገቡ።
4. PostgreSQL 17ን ያስጀምሩ እና `npm run start` ያስኪዱ።

## የመጀመሪያ ማዋቀር (`/setup`)

በአሳሽ `http://localhost:3000/setup` ይክፈቱ፦
1. **PostgreSQL 17 ግንኙነት**: Host `localhost`፣ Port `5432`፣ DB `bms_seo`፣ User `bms`፣ Password `bms_password` (ለDocker) አስገብተው **Test Connection** ይጫኑ።
2. **የትራንስፖርት ሁኔታ**: ለቢሮ Wi-Fi/LAN **`http`** ይምረጡ (ለሕዝብ ዶሜይን SSL **`https`**)።
3. **ዋና አስተዳዳሪ (`Primary Admin`)**: ቋሚ የአስተዳዳሪ ስም እና ጠንካራ የይለፍ ቃል ያዘጋጁ።

## የቢሮ ቡድን አባላትን በWi-Fi / LAN ማገናኘት

1. በተርሚናል ላይ `- Network: http://192.168.x.x:3000` ይመልከቱ (ወይም Windows ላይ `ipconfig` / Linux ላይ `hostname -I` ያስኪዱ)።
2. በተመሳሳይ Wi-Fi ላይ ያሉ ሁሉም ተጠቃሚዎች **`http://<የእርስዎ-IPv4>:3000`** ይክፈቱ።
3. **Windows Firewall ወደብ `3000`ን ካገደ** (PowerShellን እንደ Administrator ይክፈቱ)፦
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## በIDE እና AI መሳሪያዎች ማዋቀር

- **IDEs**: `BMS`ን በ**VS Code**፣ **Google Antigravity**፣ **Cursor**፣ **Windsurf**፣ **WebStorm** ወይም **Zed** ይክፈቱ እና `.\install.ps1` / `./install.sh` ያስኪዱ።
- **AI መሳሪያዎች** (Antigravity፣ Cursor፣ Claude Code፣ Codex CLI፣ Gemini CLI፣ Copilot፣ Cline/Ollama ያለ ኢንተርኔት): ከዋናው `README.md` የተዘጋጀውን prompt ይቅዱ።

## v1.1.0 ኢንተርፕራይዝ እና የደህንነት ባህሪያት

- **360° RBAC ቡድኖች እና የDLP ኦዲት (`/admin`)**: በአስተዳዳሪ የሚቆጣጠሩ የሰራተኛ ቡድኖች (ፕሮጀክት/ቀን ወሰን፣ URL ማስክ + ዕለታዊ የReveal ኮታ፣ ቅጂ/ምርጫ/ኤክስፖርት ቁጥጥር፣ የDLP ኦዲት መዝገብ፣ IP/QR መሣሪያ መቆለፊያ)።
- **1-ጠቅታ ደህንነቱ የተጠበቀ ማዘመኛ (ዜሮ የውሂብ መጥፋት)**: በ`%` እድገት እና በተመዘገበ የውሂብ ምትኬ (`backups/pre-update-*.json`)፣ የደረጃ ግንባታ (`.next-staging`)፣ አውቶማቲክ `prestart.mjs` ማገገሚያ እና ደህንነቱ የተጠበቀ ዳግም ማስጀመር።
- **ድር UI JSON ምትኬ / እነበረበት መመለስ እና የተመሰጠረ ደመና**: ሙሉ ዳታቤዝ ማውረድ/መመለስ + AES-256 የምትኬ ስቀላዎች።
- **PWA እና ራስ-ሰር የዴስክቶፕ መተግበሪያ መጫኛ**: ለWindows (`.cmd`)፣ macOS (`.command`) እና Linux (`.desktop`) ብጁ SVG አዶ እና favicon።

- **v1.2.0 ቤተኛ Windows/macOS መተግበሪያዎች + LAN HTTPS (`bms.local:3443`)**: ቤተኛ `BMS-SEO-Portal.exe` / Inno Setup ጫኚ (`BMS-Setup.cmd`)፣ macOS `.app` / Swift Menu Bar / `.dmg` (`install-mac-host.sh`)፣ `bms.local` mDNS HTTPS + 1-ጠቅታ CA የምስክር ወረቀት (`/api/ca-cert`) እና ከመስመር ውጭ የሚሸጎጥ `/api/icon` ፕሮክሲ።

## ፈቃድ (License)

በ**MIT License** ([`LICENSE`](../../LICENSE)) ስር የቀረበ። ሙሉ የሶስተኛ ወገን ፈቃዶች በ[`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md) ውስጥ ይገኛሉ።

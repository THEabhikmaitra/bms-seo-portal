[English](../../README.md) | [বাংলা](./README.bn.md) | **हिन्दी** | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — सेल्फ-होस्टेड ऑफ-पेज SEO और बैकलिंक मैनेजमेंट सिस्टम

**BMS SEO Portal** एक तेज़, सेल्फ-होस्टेड **Off-Page SEO, Link Building CRM और Backlink QA पोर्टल** है, जो **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM** और **PostgreSQL 17** पर बना है। यह आपके अपने कंप्यूटर या ऑफिस Wi-Fi/LAN पर **बिना किसी बाहरी SaaS शुल्क** और **रोज़मर्रा के काम में बिना इंटरनेट** के चलता है।

## मुख्य विशेषताएँ

- **दैनिक बैकलिंक लॉग (`/`)**: तेज़ लिंक एंट्री, बल्क CSV/Excel पेस्ट इम्पोर्ट और तुरंत फ़िल्टर।
- **स्वचालित Backlink QA और Lost-Link डिटेक्टर**: HTTP स्टेटस, एंकर टेक्स्ट, `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, कैनोनिकल चेक और 1-क्लिक Google `site:` बटन।
- **टीम परफॉर्मेंस (`/ranking`)**: सोमवार–शुक्रवार कार्यदिवस लक्ष्य ट्रैकिंग।
- **व्हाइट-लेबल क्लाइंट रिपोर्ट (`/report/[token]`)**: टोकन से सुरक्षित CSV, Excel (`.xlsx`) और PDF एक्सपोर्ट।
- **एडमिन कंसोल (`/admin`) और सुरक्षा**: प्रोडक्शन `JWT_SECRET` जांच, **AES-256-GCM एन्क्रिप्शन**, रेट लिमिटिंग (`429`), ऑफलाइन TOTP 2FA QR कोड और `/api/health` जांच।

## 1-कमांड आसान इंस्टॉलेशन

### आवश्यकताएँ
1. **Node.js 20+** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** या स्थानीय **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## पूरा ऑफलाइन (बिना इंटरनेट) PC इंस्टॉलेशन

1. इंटरनेट वाले PC पर एक बार `npm install` और `npm run build` चलाएँ।
2. पूरा `BMS` फ़ोल्डर (साथ में `node_modules/` और `.next/`), Node.js 20+ और PostgreSQL 17 इंस्टॉलर USB से ऑफलाइन PC में कॉपी करें।
3. `.env.example` को `.env` बनाएँ, `HTTP_WORKER_ENABLED=false` और 32+ अक्षरों का `JWT_SECRET` सेट करें।
4. PostgreSQL 17 शुरू करें और चलाएँ: `npm run start`

## पहली बार सेटअप विज़ार्ड (`/setup`)

ब्राउज़र में `http://localhost:3000/setup` खोलें:
1. **PostgreSQL 17 कनेक्शन**: होस्ट `localhost`, पोर्ट `5432`, डेटाबेस `bms_seo`, यूज़र `bms`, पासवर्ड `bms_password` (Docker के लिए) डालें और **Test Connection** दबाएँ।
2. **Transport Mode**: ऑफिस Wi-Fi/LAN के लिए **`http`** चुनें (डोमेन SSL के लिए **`https`**)।
3. **Primary Admin**: स्थायी एडमिन यूज़रनेम और मजबूत पासवर्ड सेट करें।

## ऑफिस Wi-Fi / LAN पर अन्य यूज़र्स कैसे जोड़ें

1. सर्वर चलाते समय टर्मिनल में `- Network: http://192.168.x.x:3000` दिखेगा (या Windows में `ipconfig` / Linux में `hostname -I` चलाएँ)।
2. सभी टीम मेंबर्स को उसी Wi-Fi पर ब्राउज़र में **`http://192.168.1.2:3000`** (अपना IPv4) खोलने दें।
3. **यदि अन्य डिवाइस पर पेज न खुले (Windows Firewall ब्लॉक)**: Admin PowerShell में चलाएँ:
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## IDE और AI टूल्स के साथ सेटअप

- **IDE**: VS Code, Google Antigravity, Cursor, Windsurf, WebStorm या Zed में `BMS` फ़ोल्डर खोलें और टर्मिनल में `.\install.ps1` / `./install.sh` चलाएँ।
- **AI टूल्स** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama): प्रॉम्प्ट दें — `.env` बनाएँ, PostgreSQL 17 शुरू करें, `npm install && npm test && npm run build && npm run start` चलाएँ और LAN URL दिखाएँ।

## v1.1.0 एंटरप्राइज़ और सुरक्षा विशेषताएँ

- **360° RBAC ग्रुप और DLP ऑडिट (`/admin`)**: एडमिन द्वारा पूर्णतः नियंत्रित कर्मचारी ग्रुप (प्रोजेक्ट/दिन सीमा, URL मास्किंग + दैनिक Reveal कोटा, कॉपी/चयन/एक्सपोर्ट नियंत्रण, DLP ऑडिट लॉग, IP और QR डिवाइस लॉक)।
- **1-क्लिक सेफ़ अपडेटर (Zero Data Loss)**: वास्तविक `%` प्रोग्रेस बार, अपडेट से पहले ऑटो-बैकअप (`backups/pre-update-*.json`), `.next-staging` बिल्ड, ऑटो `prestart.mjs` रिकवरी और सुरक्षित रीस्टार्ट।
- **वेब UI JSON बैकअप / रीस्टोर और एन्क्रिप्टेड क्लाउड**: पूर्ण PostgreSQL स्नैपशॉट डाउनलोड/रीस्टोर और AES-256 क्लाउड अपलोड।
- **PWA और ऑटो डेस्कटॉप ऐप इंस्टॉलर**: Windows (`.cmd`), macOS (`.command`) और Linux (`.desktop`) के लिए कस्टम SVG लोगो व favicon के साथ ऐप मोड।

- **v1.2.0 नेटिव Windows/macOS ऐप्स और LAN HTTPS (`bms.local:3443`)**: नेटिव `BMS-SEO-Portal.exe` व सेटअप विज़ार्ड (`BMS-Setup.cmd`), macOS `.app` / Swift मेनू बार / `.dmg` (`install-mac-host.sh`), `bms.local` mDNS HTTPS + 1-क्लिक CA सर्टिफ़िकेट (`/api/ca-cert`), और PostgreSQL कैश्ड `/api/icon` प्रॉक्सी।

## लाइसेंस

यह प्रोजेक्ट **MIT License** ([`LICENSE`](../../LICENSE)) के अंतर्गत है। सभी थर्ड-पार्टी लाइसेंस [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md) में सूचीबद्ध हैं।

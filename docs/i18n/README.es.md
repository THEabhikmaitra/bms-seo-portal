[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | **Español** | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Portal Autoalojado de SEO Off-Page y Backlinks

**BMS SEO Portal** es un **CRM de Link Building y Portal de Control QA de Backlinks** autoalojado, construido con **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM** y **PostgreSQL 17**. Funciona en tu propio PC o red Wi-Fi/LAN **sin costos mensuales** y **sin depender de internet en el uso diario**.

## Características Principales

- **Registro Diario de Backlinks (`/`)**: Carga rápida, importación masiva CSV/Excel y filtros instantáneos.
- **QA Automático y Detector de Enlaces Perdidos**: Verifica códigos HTTP, texto ancla, `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, canonical y botón `site:` de Google en 1 clic.
- **Rendimiento del Equipo (`/ranking`)**: Metas calculadas sobre días laborables (lunes a viernes).
- **Reportes Marca Blanca (`/report/[token]`)**: Enlaces de solo lectura con exportación CSV, Excel (`.xlsx`) y PDF.
- **Seguridad Empresarial (`/admin`)**: `JWT_SECRET` obligatorio en producción, cifrado **AES-256-GCM**, limitación de tasa (`429`), 2FA TOTP offline (QR SVG) y endpoint `GET /api/health`.

## Instalación Rápida en 1 Comando

### Requisitos Previos
1. **Node.js 20 LTS o superior** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** o **PostgreSQL 17** instalado localmente

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## Instalación 100% Offline (Sin Internet vía USB)

1. En un PC con internet temporal, ejecuta `npm install` y `npm run build`.
2. Copia toda la carpeta `BMS` (incluyendo `node_modules/` y `.next/`), el instalador de Node.js 20+ y PostgreSQL 17 al PC sin internet.
3. Crea `.env` desde `.env.example`, define `HTTP_WORKER_ENABLED=false` y un `JWT_SECRET` de 32+ caracteres.
4. Inicia PostgreSQL 17 y ejecuta `npm run start`.

## Asistente Inicial (`/setup`)

Abre `http://localhost:3000/setup`:
1. **PostgreSQL 17**: Usa Host `localhost`, Puerto `5432`, Base `bms_seo`, Usuario `bms`, Contraseña `bms_password` (Docker) y pulsa **Test Connection**.
2. **Modo de Transporte**: Elige **`http`** para oficina Wi-Fi/LAN, o **`https`** para dominio público con Caddy.
3. **Administrador Principal**: Crea tu usuario administrador permanente y contraseña segura.

## Conectar Usuarios en la Misma Red Wi-Fi / LAN

1. Revisa la línea `- Network: http://192.168.x.x:3000` en la terminal (o ejecuta `ipconfig` en Windows / `hostname -I` en Linux).
2. Comparte esa URL (`http://<TU-IPV4>:3000`) con tu equipo.
3. **Si el firewall bloquea el puerto `3000` en Windows** (PowerShell como Administrador):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Configuración con IDEs y Herramientas IA

- **IDEs**: Abre la carpeta `BMS` en **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm** o **Zed** y ejecuta `.\install.ps1` / `./install.sh` en la terminal integrada.
- **Asistentes IA** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama offline): Pídeles configurar `.env`, iniciar PostgreSQL 17, ejecutar `npm test && npm run build && npm run start` y verificar `/api/health`.

## Funciones Enterprise y Seguridad (v1.1.0)

- **Grupos RBAC 360° y Auditoría DLP (`/admin`)**: Grupos de empleados controlados por el administrador (límites de proyecto/días, enmascarado de URL + cuota diaria de revelado, control de copia/selección/exportación, registros DLP, bloqueo por IP y código QR).
- **Actualizador Seguro en 1 Clic (Cero Pérdida de Datos)**: Barra de progreso real con `%`, respaldo automático previo (`backups/pre-update-*.json`), compilación en `.next-staging`, recuperación automática `prestart.mjs` y reinicio seguro.
- **Respaldo/Restauración JSON en UI Web y Nube Cifrada**: Instantánea completa de PostgreSQL, restauración transaccional y subida cifrada con AES-256.
- **PWA e Instalador Automático de App de Escritorio**: Lanzadores nativos para Windows (`.cmd`), macOS (`.command`) y Linux (`.desktop`) con logotipo SVG y favicon propios.

- **v1.2.0 Apps Nativas Windows/macOS y LAN HTTPS (`bms.local:3443`)**: Ejecutable nativo `BMS-SEO-Portal.exe` e instalador (`BMS-Setup.cmd`), app macOS `.app` / barra Swift / `.dmg` (`install-mac-host.sh`), HTTPS `bms.local` con mDNS + CA (`/api/ca-cert`) y proxy de iconos `/api/icon`.

## Licencia

Licencia **MIT** ([`LICENSE`](../../LICENSE)). Lista completa de dependencias de terceros en [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

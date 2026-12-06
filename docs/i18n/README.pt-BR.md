[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | **Português** | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Sistema Auto-Hospedado de SEO Off-Page e Backlinks

**BMS SEO Portal** é um **CRM de Link Building e Portal de QA de Backlinks** auto-hospedado construído com **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM** e **PostgreSQL 17**. Roda localmente no seu PC ou rede Wi-Fi/LAN do escritório **sem taxas de SaaS** e **sem precisar de internet no uso diário**.

## Principais Recursos

- **Registro Diário (`/`)**: Cadastro rápido, importação em massa CSV/Excel e filtros instantâneos.
- **QA Automático e Detector de Links Perdidos**: Verifica status HTTP, texto âncora, `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, canonical e botão Google `site:` em 1 clique.
- **Desempenho da Equipe (`/ranking`)**: Metas por dias úteis (segunda a sexta).
- **Relatórios White-Label (`/report/[token]`)**: Links de leitura com exportação CSV, Excel (`.xlsx`) e PDF.
- **Segurança (`/admin`)**: Exigência de `JWT_SECRET` em produção, criptografia **AES-256-GCM**, rate limiting (`429`), 2FA TOTP offline (QR SVG) e `GET /api/health`.

## Instalação Rápida em 1 Comando

### Pré-requisitos
1. **Node.js 20 LTS+** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** ou **PostgreSQL 17** local

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## Instalação 100% Offline (Sem Internet via Pendrive)

1. Em um PC com internet temporária, execute `npm install` e `npm run build`.
2. Copie toda a pasta `BMS` (com `node_modules/` e `.next/`), além dos instaladores do Node.js 20+ e PostgreSQL 17, para o PC offline.
3. Crie `.env` a partir de `.env.example`, defina `HTTP_WORKER_ENABLED=false` e um `JWT_SECRET` com 32+ caracteres.
4. Inicie o PostgreSQL 17 e execute `npm run start`.

## Assistente de Configuração Inicial (`/setup`)

Acesse `http://localhost:3000/setup`:
1. **PostgreSQL 17**: Host `localhost`, Porta `5432`, Banco `bms_seo`, Usuário `bms`, Senha `bms_password` (Docker) e clique em **Test Connection**.
2. **Modo de Transporte**: Escolha **`http`** para Wi-Fi/LAN local, ou **`https`** para domínio público com Caddy.
3. **Administrador Principal**: Defina o usuário administrador permanente e uma senha forte.

## Conectando a Equipe no Mesmo Wi-Fi / LAN

1. Veja `- Network: http://192.168.x.x:3000` no terminal (ou `ipconfig` no Windows / `hostname -I` no Linux).
2. Compartilhe essa URL com a equipe na mesma rede.
3. **Se o Firewall do Windows bloquear a porta `3000`** (PowerShell como Administrador):
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Usando IDEs e Ferramentas de IA

- **IDEs**: Abra a pasta `BMS` no **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm** ou **Zed** e rode `.\install.ps1` / `./install.sh` no terminal integrado.
- **Assistentes de IA** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama offline): Cole o prompt único do `README.md` principal.

## Recursos Enterprise e Segurança (v1.1.0)

- **Grupos RBAC 360° e Auditoria DLP (`/admin`)**: Grupos de colaboradores geridos pelo admin (limites por projeto/dias, mascaramento de URL + cota diária de revelação, bloqueio de cópia/seleção/exportação, logs DLP, trava de IP e QR).
- **Atualizador Seguro em 1 Clique (Zero Perda de Dados)**: Barra de progresso real em `%`, backup automático prévio (`backups/pre-update-*.json`), build em `.next-staging`, recuperação `prestart.mjs` e reinício seguro.
- **Backup/Restauração JSON na UI Web e Nuvem Criptografada**: Snapshot completo do PostgreSQL, restauração transacional e envio criptografado AES-256.
- **PWA e Instalador Automático Desktop**: Lançadores nativos para Windows (`.cmd`), macOS (`.command`) e Linux (`.desktop`) com logotipo SVG e favicon próprios.

- **v1.2.0 Apps Nativos Windows/macOS e LAN HTTPS (`bms.local:3443`)**: Executável nativo `BMS-SEO-Portal.exe` e instalador (`BMS-Setup.cmd`), app macOS `.app` / barra Swift / `.dmg` (`install-mac-host.sh`), HTTPS `bms.local` mDNS + CA (`/api/ca-cert`) e cache de ícones `/api/icon`.

## Licença

Licenciado sob a **Licença MIT** ([`LICENSE`](../../LICENSE)). Lista completa de terceiros em [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

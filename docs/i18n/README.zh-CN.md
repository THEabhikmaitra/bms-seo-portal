[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | **简体中文**

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — 自托管站外 SEO 与外链管理系统

**BMS SEO Portal** 是一个基于 **Next.js 16**、**TypeScript**、**Tailwind CSS**、**Drizzle ORM** 与 **PostgreSQL 17** 构建的自托管 **外链建设 CRM 与反向链接 QA 门户系统**。支持直接部署在本地电脑或办公室 Wi-Fi/局域网中，**无需外部 SaaS 订阅费用**，**日常使用完全不依赖互联网**。

## 核心功能

- **日常外链台账 (`/`)**：快速录入、CSV/Excel 批量粘贴导入、即时多维筛选。
- **自动化外链 QA 与掉链检测**：检测 HTTP 状态码、锚文本、`rel` 属性（`dofollow`/`nofollow`/`sponsored`）、`noindex`、`robots.txt`、Canonical 一致性及一键 Google `site:` 收录检查。
- **团队绩效排行 (`/ranking`)**：按周一至周五工作日自动计算目标进度。
- **白标客户报告 (`/report/[token]`)**：Token 安全分享页面，支持导出 CSV、Excel (`.xlsx`) 和 PDF。
- **企业级安全 (`/admin`)**：生产环境强制校验 `JWT_SECRET`、**AES-256-GCM 静态加密**、接口限流 (`429`)、离线 TOTP 双因素认证（SVG 二维码）及 `GET /api/health` 健康探针。

## 一键快速安装

### 运行前提
1. **Node.js 20 LTS 及以上** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** 或本地 **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## 100% 离线 / 无网环境安装指南（U 盘迁移）

1. 在可短暂联网的电脑上运行一次 `npm install` 和 `npm run build`。
2. 将整个 `BMS` 文件夹（包含 `node_modules/` 和 `.next/`）连同 Node.js 20+ 与 PostgreSQL 17 安装包通过 U 盘拷贝到离线电脑。
3. 复制 `.env.example` 为 `.env`，设置 `HTTP_WORKER_ENABLED=false` 及 32 位以上随机 `JWT_SECRET`。
4. 启动 PostgreSQL 17 后运行 `npm run start` 即可离线访问。

## 首次配置向导 (`/setup`)

在浏览器打开 `http://localhost:3000/setup`：
1. **PostgreSQL 17 连接**：Host 填 `localhost`，端口 `5432`，数据库 `bms_seo`，用户 `bms`，密码 `bms_password`（Docker 默认值），点击 **Test Connection**。
2. **传输模式**：局域网/Wi-Fi 选 **`http`**；公网域名 TLS 选 **`https`**（可下载 `Caddyfile`）。
3. **主管理员账号**：设置永久管理员用户名和强密码。

## 局域网 / 办公室 Wi-Fi 共享访问

1. 查看终端启动日志 `- Network: http://192.168.x.x:3000`（或在 Windows 运行 `ipconfig` / Linux 运行 `hostname -I`）。
2. 同局域网设备在浏览器打开 **`http://<你的IPv4地址>:3000`** 即可登录。
3. **若 Windows 防火墙拦截导致超时**（管理员 PowerShell）：
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## 使用 IDE 与 AI 编程工具配置

- **IDE**：在 **VS Code**、**Google Antigravity**、**Cursor**、**Windsurf**、**WebStorm** 或 **Zed** 中打开 `BMS` 文件夹，在集成终端执行 `.\install.ps1` 或 `./install.sh`。
- **AI 工具**（Antigravity、Cursor、Claude Code、Codex CLI、Gemini CLI、GitHub Copilot、Cline / Continue + 本地离线 **Ollama**）：直接粘贴英文主 `README.md` 中的一键提示词即可自动完成配置与启动。

## v1.1.0 企业级与安全特性

- **360° RBAC 分组与 DLP 审计 (`/admin`)**：完全由管理员控制的员工分组（项目/天数范围、URL 脱敏 + 每日查看配额、禁用复制/选中/导出、DLP 审计日志、IP 与二维码设备锁定）。
- **一键安全更新（零数据丢失）**：实时 `%` 进度条、更新前自动备份 (`backups/pre-update-*.json`)、`.next-staging` 暂存构建、`prestart.mjs` 自动恢复与安全重启。
- **Web 界面 JSON 备份/恢复与加密云上传**：完整 PostgreSQL 快照下载、事务级恢复及 AES-256 加密云备份上传。
- **PWA 与跨平台桌面应用安装器**：支持 Windows (`.cmd`)、macOS (`.command`) 与 Linux (`.desktop`) 一键启动，配备专属 SVG 图标与 Favicon。

- **v1.2.0 原生 Windows/macOS 应用与局域网 HTTPS (`bms.local:3443`)**：原生 `BMS-SEO-Portal.exe` 与安装向导 (`BMS-Setup.cmd`)、macOS `.app` / Swift 菜单栏 / `.dmg` (`install-mac-host.sh`)、`bms.local` mDNS HTTPS + 一键 CA 证书 (`/api/ca-cert`) 及 PostgreSQL 缓存的 `/api/icon` 代理。

## 开源协议

本项目采用 **MIT License** ([`LICENSE`](../../LICENSE)) 开源。全部第三方依赖许可证清单见 [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md)。

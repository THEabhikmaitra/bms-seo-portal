[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | [Français](./README.fr.md) | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | **日本語** | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — セルフホスト型 オフページSEO・被リンク管理ポータル

**BMS SEO Portal** は **Next.js 16**、**TypeScript**、**Tailwind CSS**、**Drizzle ORM**、**PostgreSQL 17** で構築されたセルフホスト型 **被リンクCRM・品質(QA)チェックポータル** です。社内PCやオフィスWi-Fi/LAN上で**外部SaaS費用ゼロ**・**日常運用はインターネット不要**で稼働します。

## 主な機能

- **被リンク管理 (`/`)**: 高速登録、CSV/Excel一括インポート、即時フィルタリング。
- **自動被リンクQA＆リンク切れ検知**: HTTPステータス、アンカーテキスト、`rel`属性（`dofollow`/`nofollow`/`sponsored`）、`noindex`、`robots.txt`、canonical確認、Google `site:` ワンクリック検索。
- **チームKPI (`/ranking`)**: 営業日（月〜金）基準の目標進捗トラッキング。
- **ホワイトラベルレポート (`/report/[token]`)**: 閲覧専用トークンURL + CSV / Excel (`.xlsx`) / PDFエクスポート。
- **エンタープライズセキュリティ (`/admin`)**: 本番 `JWT_SECRET` 必須チェック、**AES-256-GCM暗号化**、レート制限 (`429`)、完全オフラインTOTP 2FA (SVG QR)、`GET /api/health`。

## 1コマンド簡単セットアップ

### 事前準備
1. **Node.js 20 LTS以上** ([nodejs.org](https://nodejs.org/))
2. **Docker Desktop** またはローカル **PostgreSQL 17**

### Windows (PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

### Linux / macOS
```bash
chmod +x install.sh && ./install.sh
```

## 完全オフライン環境への導入（USB移行ガイド）

1. ネット接続可能なPCで一度 `npm install` と `npm run build` を実行します。
2. `BMS` フォルダ全体（`node_modules/` と `.next/` を含む）と Node.js 20+ / PostgreSQL 17 インストーラをUSBでオフラインPCへコピーします。
3. `.env.example` を `.env` にコピーし、`HTTP_WORKER_ENABLED=false` と32文字以上の `JWT_SECRET` を設定します。
4. PostgreSQL 17 を起動し `npm run start` を実行します。

## 初期設定ウィザード (`/setup`)

ブラウザで `http://localhost:3000/setup` を開きます：
1. **PostgreSQL 17**: Host `localhost`、Port `5432`、DB `bms_seo`、User `bms`、Password `bms_password`（Docker利用時）を入力し **Test Connection**。
2. **通信モード**: 社内Wi-Fi/LANは **`http`**、公開ドメイン運用時は **`https`** を選択。
3. **プライマリ管理者**: 恒久的な管理者IDと強力なパスワードを設定。

## 同じWi-Fi / LAN内の他メンバー接続手順

1. 起動ログの `- Network: http://192.168.x.x:3000` を確認（Windowsは `ipconfig`、Linuxは `hostname -I`）。
2. 同じLAN内の端末から `http://<IPv4アドレス>:3000` にアクセスします。
3. **Windowsファイアウォールで遮断される場合**（管理者PowerShell）:
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## IDE・AIツールでのセットアップ

- **IDE**: **VS Code**、**Google Antigravity**、**Cursor**、**Windsurf**、**WebStorm**、**Zed** で `BMS` フォルダを開き、内蔵ターミナルから `.\install.ps1` / `./install.sh` を実行します。
- **AIエージェント**: Antigravity、Cursor、Claude Code、Codex CLI、Gemini CLI、GitHub Copilot、Cline / Continue + ローカル **Ollama** にメイン `README.md` のワンショットプロンプトを渡せます。

## v1.1.0 エンタープライズ＆セキュリティ機能

- **360° RBACグループ & DLP監査 (`/admin`)**: 管理者完全制御の従業員グループ（プロジェクト/日数制限、URLマスク＋日次Reveal上限、コピー/選択/エクスポート制御、DLP監査ログ、IP/QRデバイスロック）。
- **ワンクリック安全アップデータ (データ損失ゼロ)**: リアルタイム `%` 進捗バー、更新前自動バックアップ (`backups/pre-update-*.json`)、`.next-staging` ビルド、`prestart.mjs` 自動復旧、安全再起動。
- **Web UI JSONバックアップ・復元 & 暗号化クラウド**: PostgreSQL全量スナップショット出力・復元、AES-256暗号化クラウドアップロード。
- **PWA & 自動デスクトップアプリ導入**: Windows (`.cmd`)・macOS (`.command`)・Linux (`.desktop`) 向け専用SVGロゴ＆Favicon付きランチャー。

- **v1.2.0 ネイティブ Windows/macOS アプリ＆LAN HTTPS (`bms.local:3443`)**: ネイティブ `BMS-SEO-Portal.exe`＆インストーラー (`BMS-Setup.cmd`)、macOS `.app` / Swiftメニューバー / `.dmg` (`install-mac-host.sh`)、`bms.local` mDNS HTTPS + ルートCA (`/api/ca-cert`)、PostgreSQLキャッシュ対応 `/api/icon` プロキシ。

## ライセンス

**MIT License** ([`LICENSE`](../../LICENSE))。すべてのサードパーティ依存関係ライセンスは [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md) に記載されています。

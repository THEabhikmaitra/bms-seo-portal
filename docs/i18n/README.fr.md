[English](../../README.md) | [বাংলা](./README.bn.md) | [हिन्दी](./README.hi.md) | [اردو](./README.ur.md) | [العربية](./README.ar.md) | [Kiswahili](./README.sw.md) | [Hausa](./README.ha.md) | [Yorùbá](./README.yo.md) | [አማርኛ](./README.am.md) | [Español](./README.es.md) | **Français** | [Deutsch](./README.de.md) | [Português](./README.pt-BR.md) | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# <img src="../../public/logo.svg" alt="BMS SEO Portal Logo" width="28" height="28" align="center" /> BMS SEO Portal — Portail Auto-Hébergé de SEO Off-Page & Backlinks

**BMS SEO Portal** est un **CRM de Netlinking et Portail QA Backlinks** auto-hébergé basé sur **Next.js 16**, **TypeScript**, **Tailwind CSS**, **Drizzle ORM** et **PostgreSQL 17**. Il fonctionne sur votre PC ou réseau Wi-Fi/LAN local **sans frais SaaS** et **sans connexion Internet requise au quotidien**.

## Fonctionnalités Clés

- **Suivi Quotidien (`/`)** : Saisie rapide des backlinks, import CSV/Excel en masse et filtres instantanés.
- **Audit QA Automatique & Liens Perdus** : Statut HTTP, texte d'ancre, attribut `rel` (`dofollow`/`nofollow`/`sponsored`), `noindex`, `robots.txt`, canonique et vérification Google `site:` en 1 clic.
- **Classement & Objectifs (`/ranking`)** : Objectifs basés sur les jours ouvrés (lundi–vendredi).
- **Rapports Clients Marque Blanche (`/report/[token]`)** : Partage par jeton avec export CSV, Excel (`.xlsx`) et PDF.
- **Sécurité Renforcée (`/admin`)** : `JWT_SECRET` strict en production, chiffrement **AES-256-GCM**, limitation de débit (`429`), 2FA TOTP hors ligne (QR SVG) et sonde `GET /api/health`.

## Installation Rapide en 1 Commande

### Prérequis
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

## Installation 100% Hors Ligne (Sans Internet par Clé USB)

1. Sur un PC connecté temporairement, exécutez `npm install` puis `npm run build`.
2. Copiez tout le dossier `BMS` (`node_modules/` et `.next/` inclus) ainsi que les installateurs Node.js 20+ et PostgreSQL 17 vers le PC hors ligne.
3. Copiez `.env.example` vers `.env`, définissez `HTTP_WORKER_ENABLED=false` et un `JWT_SECRET` d'au moins 32 caractères.
4. Démarrez PostgreSQL 17 puis lancez `npm run start`.

## Assistant de Configuration (`/setup`)

Ouvrez `http://localhost:3000/setup` :
1. **PostgreSQL 17** : Hôte `localhost`, Port `5432`, Base `bms_seo`, Utilisateur `bms`, Mot de passe `bms_password` (Docker) puis **Test Connection**.
2. **Mode Transport** : Choisissez **`http`** pour le LAN Wi-Fi, ou **`https`** pour un domaine public avec Caddy.
3. **Admin Principal** : Définissez votre identifiant admin permanent et un mot de passe robuste.

## Accès pour les Collègues sur le Réseau Local (Wi-Fi / LAN)

1. Notez l'adresse `- Network: http://192.168.x.x:3000` dans le terminal (`ipconfig` sous Windows, `hostname -I` sous Linux).
2. Partagez cette URL avec les membres sur le même Wi-Fi.
3. **Si le pare-feu Windows bloque le port `3000`** (PowerShell Administrateur) :
   ```powershell
   New-NetFirewallRule -DisplayName "BMS SEO Portal 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
   ```

## Utilisation avec IDE et Outils d'IA

- **IDE** : Ouvrez `BMS` dans **VS Code**, **Google Antigravity**, **Cursor**, **Windsurf**, **WebStorm** ou **Zed** et lancez `.\install.ps1` / `./install.sh` dans le terminal intégré.
- **Agents IA** (Antigravity, Cursor, Claude Code, Codex CLI, Gemini CLI, Copilot, Cline/Ollama hors ligne) : Utilisez le prompt fourni dans le `README.md` principal pour automatiser `.env`, PostgreSQL 17, les tests et le démarrage.

## Fonctionnalités Enterprise & Sécurité (v1.1.0)

- **Groupes RBAC 360° & Audit DLP (`/admin`)** : Groupes d'employés gérés par l'admin (limites projets/jours, masquage d'URL + quota quotidien de révélation, contrôle copie/sélection/export, journaux d'audit DLP, verrouillage IP et QR).
- **Mise à jour sécurisée en 1 clic (Zéro perte de données)** : Barre de progression réelle en `%`, sauvegarde automatique (`backups/pre-update-*.json`), build `.next-staging`, reprise automatique `prestart.mjs` et redémarrage sûr.
- **Sauvegarde/Restauration JSON Web & Cloud Chiffré** : Export complet PostgreSQL, restauration transactionnelle et envoi cloud chiffré AES-256.
- **PWA & Installateur Bureau Automatique** : Lanceurs dédiés pour Windows (`.cmd`), macOS (`.command`) et Linux (`.desktop`) avec logo SVG et favicon personnalisés.

- **v1.2.0 Applications Natives Windows/macOS & HTTPS LAN (`bms.local:3443`)** : Exécutable `BMS-SEO-Portal.exe` & installateur (`BMS-Setup.cmd`), bundle macOS `.app` / barre Swift / `.dmg` (`install-mac-host.sh`), HTTPS `bms.local` mDNS + CA (`/api/ca-cert`) et cache d'icônes `/api/icon`.

## Licence

Sous **Licence MIT** ([`LICENSE`](../../LICENSE)). Détails des dépendances tierces dans [`THIRD_PARTY_LICENSES.md`](../../THIRD_PARTY_LICENSES.md).

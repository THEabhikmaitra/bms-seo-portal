import { db, pool } from "./index";
import { backlinkTypes, permissionGroups } from "./schema";

try {
  process.loadEnvFile?.();
} catch {
  // .env optional
}

export const DEFAULT_BACKLINK_TYPES = [
  { name: "Guest Post", color: "emerald" },
  { name: "Profile", color: "blue" },
  { name: "Web 2.0", color: "violet" },
  { name: "Directory", color: "amber" },
  { name: "Forum", color: "cyan" },
  { name: "Social Bookmark", color: "pink" },
  { name: "Article", color: "indigo" },
  { name: "Comment", color: "slate" },
  { name: "Press Release", color: "rose" },
  { name: "PDF Share", color: "orange" },
  { name: "Q&A", color: "teal" },
  { name: "Classified", color: "lime" },
] as const;

export const DEFAULT_PERMISSION_GROUPS = [
  {
    name: "Standard (Locked Export)",
    description: "Default employee group controlled by Admin. Export & bulk copy disabled.",
    canExport: false,
    canBulkCopy: false,
    canCopyRow: false,
    canBulkImport: true,
    rankingScope: "self_only",
    strictProjectIsolation: false,
    scopeDomainHints: true,
    maskUrls: false,
    maxPageSize: 50,
    historyDaysLimit: 30,
    readRateLimitPerMin: 30,
    revealQuotaPerMin: 15,
    watermarkEnabled: false,
    disablePrint: true,
    bindSessionToIp: false,
    allowedCidrs: null,
    autoRevokeOnScrape: false,
    canViewManage: true,
    canViewBacklinks: true,
    canViewContent: true,
    canViewProjectSecrets: false,
    canViewOutreach: false,
    canViewAgent: false,
    canViewExchange: false,
    canViewMarket: false,
    canViewAccount: true,
  },
  {
    name: "Restricted / Intern (Max Security)",
    description: "Strict isolation: masked URLs, 7d history, 25 rows/page, watermark & IP lock.",
    canExport: false,
    canBulkCopy: false,
    canCopyRow: false,
    canBulkImport: false,
    rankingScope: "off",
    strictProjectIsolation: true,
    scopeDomainHints: true,
    maskUrls: true,
    maxPageSize: 25,
    historyDaysLimit: 7,
    readRateLimitPerMin: 20,
    revealQuotaPerMin: 10,
    watermarkEnabled: true,
    disablePrint: true,
    bindSessionToIp: true,
    allowedCidrs: null,
    autoRevokeOnScrape: true,
    canViewManage: false,
    canViewBacklinks: true,
    canViewContent: false,
    canViewProjectSecrets: false,
    canViewOutreach: false,
    canViewAgent: false,
    canViewExchange: false,
    canViewMarket: false,
    canViewAccount: true,
  },
  {
    name: "Senior SEO Analyst",
    description: "Trusted team lead permissions with export, copy, and full KPI visibility.",
    canExport: true,
    canBulkCopy: true,
    canCopyRow: true,
    canBulkImport: true,
    rankingScope: "full",
    strictProjectIsolation: false,
    scopeDomainHints: false,
    maskUrls: false,
    maxPageSize: 200,
    historyDaysLimit: 0,
    readRateLimitPerMin: 120,
    revealQuotaPerMin: 60,
    watermarkEnabled: false,
    disablePrint: false,
    bindSessionToIp: false,
    allowedCidrs: null,
    autoRevokeOnScrape: false,
    canViewManage: true,
    canViewBacklinks: true,
    canViewContent: true,
    canViewProjectSecrets: true,
    canViewOutreach: false,
    canViewAgent: false,
    canViewExchange: false,
    canViewMarket: false,
    canViewAccount: true,
  },
] as const;

let seededFlag = false;

export function resetSeededCache(): void {
  seededFlag = false;
}

export async function ensureSeeded(): Promise<void> {
  if (seededFlag) return;

  await db
    .insert(backlinkTypes)
    .values(
      DEFAULT_BACKLINK_TYPES.map((t) => ({
        name: t.name,
        color: t.color,
        isActive: true,
      }))
    )
    .onConflictDoNothing({ target: backlinkTypes.name });

  await db
    .insert(permissionGroups)
    .values(
      DEFAULT_PERMISSION_GROUPS.map((g) => ({
        name: g.name,
        description: g.description,
        canExport: g.canExport,
        canBulkCopy: g.canBulkCopy,
        canCopyRow: g.canCopyRow,
        canBulkImport: g.canBulkImport,
        rankingScope: g.rankingScope,
        strictProjectIsolation: g.strictProjectIsolation,
        scopeDomainHints: g.scopeDomainHints,
        maskUrls: g.maskUrls,
        maxPageSize: g.maxPageSize,
        historyDaysLimit: g.historyDaysLimit,
        readRateLimitPerMin: g.readRateLimitPerMin,
        revealQuotaPerMin: g.revealQuotaPerMin,
        watermarkEnabled: g.watermarkEnabled,
        disablePrint: g.disablePrint,
        bindSessionToIp: g.bindSessionToIp,
        allowedCidrs: g.allowedCidrs,
        autoRevokeOnScrape: g.autoRevokeOnScrape,
        canViewManage: g.canViewManage,
        canViewBacklinks: g.canViewBacklinks,
        canViewContent: g.canViewContent,
        canViewProjectSecrets: g.canViewProjectSecrets,
        canViewOutreach: g.canViewOutreach,
        canViewAgent: g.canViewAgent,
        canViewExchange: g.canViewExchange,
        canViewMarket: g.canViewMarket,
        canViewAccount: g.canViewAccount,
      }))
    )
    .onConflictDoNothing({ target: permissionGroups.name });

  seededFlag = true;
}

async function main() {
  await ensureSeeded();
  console.log(
    "Backlink types seeded. Open /setup in your browser for first-time Admin & security configuration."
  );
  await pool.end();
}

if (require.main === module) {
  main().catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  });
}

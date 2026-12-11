export type RankingScope = "off" | "self_only" | "full";

export interface EmployeePermissions {
  canExport: boolean;
  canBulkCopy: boolean;
  canCopyRow: boolean;
  canBulkImport: boolean;
  rankingScope: RankingScope;
  strictProjectIsolation: boolean;
  scopeDomainHints: boolean;
  maskUrls: boolean;
  maxPageSize: number;
  historyDaysLimit: number;
  readRateLimitPerMin: number;
  revealQuotaPerMin: number;
  watermarkEnabled: boolean;
  disablePrint: boolean;
  bindSessionToIp: boolean;
  allowedCidrs: string | null;
  autoRevokeOnScrape: boolean;
  canViewManage: boolean;
  canViewBacklinks: boolean;
  canViewContent: boolean;
  canViewProjectSecrets: boolean;
  canViewOutreach: boolean;
  canViewAgent: boolean;
  canViewExchange: boolean;
  canViewMarket: boolean;
  canViewAccount: boolean;
}

export const ADMIN_FULL_PERMISSIONS: EmployeePermissions = {
  canExport: true,
  canBulkCopy: true,
  canCopyRow: true,
  canBulkImport: true,
  rankingScope: "full",
  strictProjectIsolation: false,
  scopeDomainHints: false,
  maskUrls: false,
  maxPageSize: 1000,
  historyDaysLimit: 0,
  readRateLimitPerMin: 0,
  revealQuotaPerMin: 0,
  watermarkEnabled: false,
  disablePrint: false,
  bindSessionToIp: false,
  allowedCidrs: null,
  autoRevokeOnScrape: false,
  canViewManage: true,
  canViewBacklinks: true,
  canViewContent: true,
  canViewProjectSecrets: true,
  canViewOutreach: true,
  canViewAgent: true,
  canViewExchange: true,
  canViewMarket: true,
  canViewAccount: true,
};

export const DEFAULT_EMPLOYEE_PERMISSIONS: EmployeePermissions = {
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
};

export const PERMISSION_OVERRIDE_KEYS: (keyof EmployeePermissions)[] = [
  "canExport",
  "canBulkCopy",
  "canCopyRow",
  "canBulkImport",
  "rankingScope",
  "strictProjectIsolation",
  "scopeDomainHints",
  "maskUrls",
  "maxPageSize",
  "historyDaysLimit",
  "readRateLimitPerMin",
  "revealQuotaPerMin",
  "watermarkEnabled",
  "disablePrint",
  "bindSessionToIp",
  "allowedCidrs",
  "autoRevokeOnScrape",
  "canViewManage",
  "canViewBacklinks",
  "canViewContent",
  "canViewProjectSecrets",
  "canViewOutreach",
  "canViewAgent",
  "canViewExchange",
  "canViewMarket",
  "canViewAccount",
];

export function resolveEffectivePermissions(
  role: "admin" | "employee",
  group?: Partial<EmployeePermissions> | null,
  overrides?: Partial<EmployeePermissions> | null
): EmployeePermissions {
  if (role === "admin") {
    return { ...ADMIN_FULL_PERMISSIONS };
  }

  const base: EmployeePermissions = { ...DEFAULT_EMPLOYEE_PERMISSIONS };
  for (const key of PERMISSION_OVERRIDE_KEYS) {
    if (group && group[key] !== undefined && group[key] !== null) {
      // @ts-expect-error assigned by shared key
      base[key] = group[key];
    }
    if (overrides && overrides[key] !== undefined && overrides[key] !== null) {
      // @ts-expect-error assigned by shared key
      base[key] = overrides[key];
    }
  }

  base.maxPageSize = clampPageSize(base.maxPageSize);
  base.historyDaysLimit = Math.max(0, Math.trunc(base.historyDaysLimit || 0));
  base.readRateLimitPerMin = Math.max(0, Math.trunc(base.readRateLimitPerMin || 0));
  base.revealQuotaPerMin = Math.max(1, Math.trunc(base.revealQuotaPerMin || 15));
  base.allowedCidrs = base.allowedCidrs?.trim() ? base.allowedCidrs.trim() : null;
  return base;
}

export function clampPageSize(requested: number, maxAllowed = 1000): number {
  const safeMax = [25, 50, 100, 200, 500, 1000].includes(maxAllowed)
    ? maxAllowed
    : 50;
  const normalized = Number.isFinite(requested) ? Math.trunc(requested) : 50;
  if (normalized <= 0) return Math.min(50, safeMax);
  return Math.min(normalized, safeMax);
}

export function maskUrlForDisplay(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const tailSource = `${parsed.pathname}${parsed.search}`;
    const tail = tailSource.length > 5 ? tailSource.slice(-4) : "";
    return `${parsed.origin}/••••${tail}`;
  } catch {
    return rawUrl.length > 16 ? `${rawUrl.slice(0, 10)}••••${rawUrl.slice(-4)}` : "••••";
  }
}

export function computeHistoryMinDate(
  todayYmd: string,
  historyDaysLimit: number
): string | null {
  if (!historyDaysLimit || historyDaysLimit <= 0) return null;
  const parts = todayYmd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return null;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  dt.setUTCDate(dt.getUTCDate() - Math.max(0, historyDaysLimit - 1));
  return dt.toISOString().slice(0, 10);
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let val = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    val = ((val << 8) | n) >>> 0;
  }
  return val;
}

function normalizeIp(ip: string): string {
  const trimmed = ip.trim().toLowerCase();
  if (trimmed.startsWith("::ffff:")) {
    return trimmed.slice(7);
  }
  if (trimmed === "::1") {
    return "127.0.0.1";
  }
  return trimmed;
}

export function isIpAllowedByCidrs(
  clientIp: string,
  allowedCidrs: string | null | undefined
): boolean {
  if (!allowedCidrs || !allowedCidrs.trim()) return true;
  const normalizedIp = normalizeIp(clientIp);
  const rules = allowedCidrs
    .split(/[,\s;]+/)
    .map((r) => r.trim())
    .filter(Boolean);
  if (rules.length === 0) return true;

  for (const rule of rules) {
    if (!rule.includes("/")) {
      if (normalizeIp(rule) === normalizedIp) return true;
      continue;
    }
    const [netStr, prefixStr] = rule.split("/");
    const prefix = Number(prefixStr);
    const clientV4 = ipv4ToInt(normalizedIp);
    const netV4 = ipv4ToInt(normalizeIp(netStr));
    if (
      clientV4 !== null &&
      netV4 !== null &&
      Number.isInteger(prefix) &&
      prefix >= 0 &&
      prefix <= 32
    ) {
      const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
      if ((clientV4 & mask) === (netV4 & mask)) {
        return true;
      }
      continue;
    }
    if (normalizedIp.includes(":") && normalizeIp(netStr) === normalizedIp) {
      return true;
    }
  }
  return false;
}

import { asc, eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import { dataAuditLogs, permissionGroups, projectAssignments, users } from "@/db/schema";
import { ensureSeeded } from "@/db/seed";
import {
  ADMIN_FULL_PERMISSIONS,
  EmployeePermissions,
  resolveEffectivePermissions,
} from "./rbac";

const globalRbac = globalThis as unknown as {
  bmsRbacSchemaV2Ready?: boolean;
  bmsRbacInitPromise?: Promise<void>;
};

const RBAC_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS permission_groups (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  description VARCHAR(255),
  can_export BOOLEAN NOT NULL DEFAULT FALSE,
  can_bulk_copy BOOLEAN NOT NULL DEFAULT FALSE,
  can_copy_row BOOLEAN NOT NULL DEFAULT FALSE,
  can_bulk_import BOOLEAN NOT NULL DEFAULT TRUE,
  ranking_scope VARCHAR(16) NOT NULL DEFAULT 'self_only',
  strict_project_isolation BOOLEAN NOT NULL DEFAULT FALSE,
  scope_domain_hints BOOLEAN NOT NULL DEFAULT TRUE,
  mask_urls BOOLEAN NOT NULL DEFAULT FALSE,
  max_page_size INTEGER NOT NULL DEFAULT 50,
  history_days_limit INTEGER NOT NULL DEFAULT 30,
  read_rate_limit_per_min INTEGER NOT NULL DEFAULT 30,
  reveal_quota_per_min INTEGER NOT NULL DEFAULT 15,
  watermark_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  disable_print BOOLEAN NOT NULL DEFAULT TRUE,
  bind_session_to_ip BOOLEAN NOT NULL DEFAULT FALSE,
  allowed_cidrs TEXT,
  auto_revoke_on_scrape BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_manage BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_backlinks BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_content BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_project_secrets BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_outreach BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_agent BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_exchange BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_market BOOLEAN NOT NULL DEFAULT FALSE,
  can_view_account BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_manage BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_backlinks BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_content BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_project_secrets BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_outreach BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_agent BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_exchange BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_market BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE permission_groups ADD COLUMN IF NOT EXISTS can_view_account BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS group_id INTEGER REFERENCES permission_groups(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS permission_overrides JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS data_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  username VARCHAR(64) NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  detail VARCHAR(300),
  ip_address VARCHAR(64) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_data_audit_logs_time ON data_audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_data_audit_logs_user_time ON data_audit_logs (user_id, created_at);
`;

export async function ensureRbacReady(): Promise<void> {
  if (globalRbac.bmsRbacSchemaV2Ready) return;
  if (!globalRbac.bmsRbacInitPromise) {
    globalRbac.bmsRbacInitPromise = (async () => {
      try {
        await pool.query(RBAC_MIGRATION_SQL);
        await ensureSeeded();
        globalRbac.bmsRbacSchemaV2Ready = true;
      } finally {
        globalRbac.bmsRbacInitPromise = undefined;
      }
    })();
  }
  await globalRbac.bmsRbacInitPromise;
}

export interface UserSecurityContext {
  isActive: boolean;
  sessionVersion: number;
  groupId: number | null;
  groupName: string | null;
  permissions: EmployeePermissions;
}

export async function getUserSecurityContext(
  userId: number,
  roleHint?: "admin" | "employee"
): Promise<UserSecurityContext | null> {
  await ensureRbacReady();

  const [userRow] = await db
    .select({
      id: users.id,
      role: users.role,
      isActive: users.isActive,
      sessionVersion: users.sessionVersion,
      groupId: users.groupId,
      permissionOverrides: users.permissionOverrides,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!userRow) return null;

  const role = userRow.role ?? roleHint ?? "employee";
  if (role === "admin") {
    return {
      isActive: userRow.isActive,
      sessionVersion: userRow.sessionVersion ?? 1,
      groupId: userRow.groupId,
      groupName: "Admin (Full Access)",
      permissions: { ...ADMIN_FULL_PERMISSIONS },
    };
  }

  let groupRow: (typeof permissionGroups.$inferSelect) | undefined;
  if (userRow.groupId) {
    [groupRow] = await db
      .select()
      .from(permissionGroups)
      .where(eq(permissionGroups.id, userRow.groupId))
      .limit(1);
  } else {
    [groupRow] = await db
      .select()
      .from(permissionGroups)
      .orderBy(asc(permissionGroups.id))
      .limit(1);
  }

  const groupPartial = groupRow
    ? {
        canExport: groupRow.canExport,
        canBulkCopy: groupRow.canBulkCopy,
        canCopyRow: groupRow.canCopyRow,
        canBulkImport: groupRow.canBulkImport,
        rankingScope: (groupRow.rankingScope as EmployeePermissions["rankingScope"]) || "self_only",
        strictProjectIsolation: groupRow.strictProjectIsolation,
        scopeDomainHints: groupRow.scopeDomainHints,
        maskUrls: groupRow.maskUrls,
        maxPageSize: groupRow.maxPageSize,
        historyDaysLimit: groupRow.historyDaysLimit,
        readRateLimitPerMin: groupRow.readRateLimitPerMin,
        revealQuotaPerMin: groupRow.revealQuotaPerMin,
        watermarkEnabled: groupRow.watermarkEnabled,
        disablePrint: groupRow.disablePrint,
        bindSessionToIp: groupRow.bindSessionToIp,
        allowedCidrs: groupRow.allowedCidrs,
        autoRevokeOnScrape: groupRow.autoRevokeOnScrape,
        canViewManage: groupRow.canViewManage,
        canViewBacklinks: groupRow.canViewBacklinks,
        canViewContent: groupRow.canViewContent,
        canViewProjectSecrets: groupRow.canViewProjectSecrets,
        canViewOutreach: groupRow.canViewOutreach,
        canViewAgent: groupRow.canViewAgent,
        canViewExchange: groupRow.canViewExchange,
        canViewMarket: groupRow.canViewMarket,
        canViewAccount: groupRow.canViewAccount,
      }
    : null;

  const effective = resolveEffectivePermissions(
    "employee",
    groupPartial,
    (userRow.permissionOverrides as Partial<EmployeePermissions> | null) ?? null
  );

  return {
    isActive: userRow.isActive,
    sessionVersion: userRow.sessionVersion ?? 1,
    groupId: groupRow?.id ?? userRow.groupId ?? null,
    groupName: groupRow?.name ?? "Standard (Locked Export)",
    permissions: effective,
  };
}

export async function getAssignedProjectIdsForUser(
  userId: number
): Promise<number[]> {
  const rows = await db
    .select({ projectId: projectAssignments.projectId })
    .from(projectAssignments)
    .where(eq(projectAssignments.userId, userId));
  return rows.map((r) => r.projectId);
}

export async function bumpUserSessionVersion(userId: number): Promise<void> {
  await ensureRbacReady();
  await db
    .update(users)
    .set({
      sessionVersion: sql`${users.sessionVersion} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function logDataAuditEvent(params: {
  userId: number | null;
  username: string;
  eventType:
    | "export_allowed"
    | "export_blocked"
    | "bulk_copy"
    | "url_reveal"
    | "scrape_throttle"
    | "session_revoked"
    | "ip_blocked"
    | "page_cap_clamped";
  detail?: string;
  ipAddress: string;
}): Promise<void> {
  try {
    await ensureRbacReady();
    await db.insert(dataAuditLogs).values({
      userId: params.userId,
      username: params.username.slice(0, 64),
      eventType: params.eventType.slice(0, 40),
      detail: params.detail ? params.detail.slice(0, 300) : null,
      ipAddress: params.ipAddress.slice(0, 64),
    });
  } catch {
    // Non-blocking audit logging should not crash primary responses
  }
}

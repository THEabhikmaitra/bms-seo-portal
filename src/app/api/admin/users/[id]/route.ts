import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { extractClientIp, requireAdmin } from "@/lib/auth";
import { ensureRbacReady, logDataAuditEvent } from "@/lib/rbac-server";

const overridesSchema = z
  .object({
    canExport: z.boolean().nullable().optional(),
    canBulkCopy: z.boolean().nullable().optional(),
    canCopyRow: z.boolean().nullable().optional(),
    canBulkImport: z.boolean().nullable().optional(),
    rankingScope: z.enum(["off", "self_only", "full"]).nullable().optional(),
    strictProjectIsolation: z.boolean().nullable().optional(),
    scopeDomainHints: z.boolean().nullable().optional(),
    maskUrls: z.boolean().nullable().optional(),
    maxPageSize: z.number().int().nullable().optional(),
    historyDaysLimit: z.number().int().min(0).max(3650).nullable().optional(),
    readRateLimitPerMin: z.number().int().min(0).max(1000).nullable().optional(),
    revealQuotaPerMin: z.number().int().min(1).max(500).nullable().optional(),
    watermarkEnabled: z.boolean().nullable().optional(),
    disablePrint: z.boolean().nullable().optional(),
    bindSessionToIp: z.boolean().nullable().optional(),
    allowedCidrs: z.string().max(500).nullable().optional(),
    autoRevokeOnScrape: z.boolean().nullable().optional(),
    canViewManage: z.boolean().nullable().optional(),
    canViewBacklinks: z.boolean().nullable().optional(),
    canViewContent: z.boolean().nullable().optional(),
    canViewProjectSecrets: z.boolean().nullable().optional(),
    canViewOutreach: z.boolean().nullable().optional(),
    canViewAgent: z.boolean().nullable().optional(),
    canViewExchange: z.boolean().nullable().optional(),
    canViewMarket: z.boolean().nullable().optional(),
    canViewAccount: z.boolean().nullable().optional(),
  })
  .nullable()
  .optional();

const updateUserSchema = z.object({
  username: z.string().optional(),
  displayName: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  role: z.enum(["admin", "employee"]).optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(4).max(200).optional(),
  twoFactorEnabled: z.boolean().optional(),
  twoFactorMethod: z.enum(["totp", "email"]).optional(),
  resetTwoFactor: z.boolean().optional(),
  groupId: z.number().int().positive().nullable().optional(),
  permissionOverrides: overridesSchema,
  revokeSessions: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  await ensureRbacReady();

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const [target] = await db
    .select()
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Primary Admin ID / Username / Role / Active state are permanently immutable
  if (parsed.data.username !== undefined && parsed.data.username.toLowerCase() !== target.username) {
    return NextResponse.json(
      { error: "User ID / username cannot be changed." },
      { status: 403 }
    );
  }

  if (target.isPrimaryAdmin) {
    if (
      (parsed.data.role !== undefined && parsed.data.role !== "admin") ||
      (parsed.data.isActive !== undefined && parsed.data.isActive === false)
    ) {
      return NextResponse.json(
        {
          error:
            "Primary Admin ID, role, and active status are permanently immutable.",
        },
        { status: 403 }
      );
    }
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.displayName !== undefined) {
    updates.displayName = parsed.data.displayName;
  }
  if (parsed.data.email !== undefined) {
    updates.email = parsed.data.email?.trim() || null;
  }
  if (parsed.data.role !== undefined) {
    updates.role = parsed.data.role;
  }
  if (parsed.data.isActive !== undefined) {
    updates.isActive = parsed.data.isActive;
  }
  if (parsed.data.newPassword !== undefined) {
    updates.passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
  }
  if (parsed.data.twoFactorEnabled !== undefined) {
    updates.twoFactorEnabled = parsed.data.twoFactorEnabled;
  }
  if (parsed.data.twoFactorMethod !== undefined) {
    updates.twoFactorMethod = parsed.data.twoFactorMethod;
  }
  if (parsed.data.resetTwoFactor) {
    updates.twoFactorEnabled = false;
    updates.totpSecret = null;
    updates.backupCodes = null;
  }
  if (parsed.data.groupId !== undefined) {
    updates.groupId = parsed.data.groupId;
  }
  if (parsed.data.permissionOverrides !== undefined) {
    if (parsed.data.permissionOverrides === null) {
      updates.permissionOverrides = null;
    } else {
      const cleaned: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(parsed.data.permissionOverrides)) {
        if (v !== undefined && v !== null) cleaned[k] = v;
      }
      updates.permissionOverrides = Object.keys(cleaned).length > 0 ? cleaned : null;
    }
  }
  if (parsed.data.revokeSessions) {
    updates.sessionVersion = sql`${users.sessionVersion} + 1`;
  }

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, id))
    .returning({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      role: users.role,
      isPrimaryAdmin: users.isPrimaryAdmin,
      isActive: users.isActive,
      twoFactorEnabled: users.twoFactorEnabled,
      twoFactorMethod: users.twoFactorMethod,
      groupId: users.groupId,
      permissionOverrides: users.permissionOverrides,
      sessionVersion: users.sessionVersion,
      updatedAt: users.updatedAt,
    });

  if (parsed.data.revokeSessions && updated) {
    await logDataAuditEvent({
      userId: updated.id,
      username: updated.username,
      eventType: "session_revoked",
      detail: `Admin @${auth.user.username} revoked active sessions`,
      ipAddress: extractClientIp(request),
    });
  }

  return NextResponse.json({ user: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  await ensureRbacReady();

  const { id: rawId } = await context.params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "Cannot delete your own logged-in admin account" },
      { status: 400 }
    );
  }

  const [target] = await db
    .select({ id: users.id, isPrimaryAdmin: users.isPrimaryAdmin })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (!target) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  if (target.isPrimaryAdmin) {
    return NextResponse.json(
      { error: "Primary Admin account is immutable and cannot be deleted." },
      { status: 403 }
    );
  }

  await db.delete(users).where(eq(users.id, id));
  return NextResponse.json({ deletedId: id });
}

import { NextResponse } from "next/server";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { permissionGroups, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ensureRbacReady } from "@/lib/rbac-server";

const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(255).nullable().optional(),
  canExport: z.boolean().optional(),
  canBulkCopy: z.boolean().optional(),
  canCopyRow: z.boolean().optional(),
  canBulkImport: z.boolean().optional(),
  rankingScope: z.enum(["off", "self_only", "full"]).optional(),
  strictProjectIsolation: z.boolean().optional(),
  scopeDomainHints: z.boolean().optional(),
  maskUrls: z.boolean().optional(),
  maxPageSize: z.coerce
    .number()
    .int()
    .refine((n) => [25, 50, 100, 200, 500, 1000].includes(n), "Invalid page cap")
    .optional(),
  historyDaysLimit: z.coerce.number().int().min(0).max(3650).optional(),
  readRateLimitPerMin: z.coerce.number().int().min(0).max(1000).optional(),
  revealQuotaPerMin: z.coerce.number().int().min(1).max(500).optional(),
  watermarkEnabled: z.boolean().optional(),
  disablePrint: z.boolean().optional(),
  bindSessionToIp: z.boolean().optional(),
  allowedCidrs: z.string().trim().max(500).nullable().optional(),
  autoRevokeOnScrape: z.boolean().optional(),
  canViewManage: z.boolean().optional(),
  canViewBacklinks: z.boolean().optional(),
  canViewContent: z.boolean().optional(),
  canViewProjectSecrets: z.boolean().optional(),
  canViewOutreach: z.boolean().optional(),
  canViewAgent: z.boolean().optional(),
  canViewExchange: z.boolean().optional(),
  canViewMarket: z.boolean().optional(),
  canViewAccount: z.boolean().optional(),
  assignUserIds: z.array(z.number().int().positive()).optional(),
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
    return NextResponse.json({ error: "Invalid group ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = updateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (d.name !== undefined) updates.name = d.name;
  if (d.description !== undefined) updates.description = d.description?.trim() || null;
  if (d.canExport !== undefined) updates.canExport = d.canExport;
  if (d.canBulkCopy !== undefined) updates.canBulkCopy = d.canBulkCopy;
  if (d.canCopyRow !== undefined) updates.canCopyRow = d.canCopyRow;
  if (d.canBulkImport !== undefined) updates.canBulkImport = d.canBulkImport;
  if (d.rankingScope !== undefined) updates.rankingScope = d.rankingScope;
  if (d.strictProjectIsolation !== undefined) updates.strictProjectIsolation = d.strictProjectIsolation;
  if (d.scopeDomainHints !== undefined) updates.scopeDomainHints = d.scopeDomainHints;
  if (d.maskUrls !== undefined) updates.maskUrls = d.maskUrls;
  if (d.maxPageSize !== undefined) updates.maxPageSize = d.maxPageSize;
  if (d.historyDaysLimit !== undefined) updates.historyDaysLimit = d.historyDaysLimit;
  if (d.readRateLimitPerMin !== undefined) updates.readRateLimitPerMin = d.readRateLimitPerMin;
  if (d.revealQuotaPerMin !== undefined) updates.revealQuotaPerMin = d.revealQuotaPerMin;
  if (d.watermarkEnabled !== undefined) updates.watermarkEnabled = d.watermarkEnabled;
  if (d.disablePrint !== undefined) updates.disablePrint = d.disablePrint;
  if (d.bindSessionToIp !== undefined) updates.bindSessionToIp = d.bindSessionToIp;
  if (d.allowedCidrs !== undefined) updates.allowedCidrs = d.allowedCidrs?.trim() || null;
  if (d.autoRevokeOnScrape !== undefined) updates.autoRevokeOnScrape = d.autoRevokeOnScrape;
  if (d.canViewManage !== undefined) updates.canViewManage = d.canViewManage;
  if (d.canViewBacklinks !== undefined) updates.canViewBacklinks = d.canViewBacklinks;
  if (d.canViewContent !== undefined) updates.canViewContent = d.canViewContent;
  if (d.canViewProjectSecrets !== undefined) updates.canViewProjectSecrets = d.canViewProjectSecrets;
  if (d.canViewOutreach !== undefined) updates.canViewOutreach = d.canViewOutreach;
  if (d.canViewAgent !== undefined) updates.canViewAgent = d.canViewAgent;
  if (d.canViewExchange !== undefined) updates.canViewExchange = d.canViewExchange;
  if (d.canViewMarket !== undefined) updates.canViewMarket = d.canViewMarket;
  if (d.canViewAccount !== undefined) updates.canViewAccount = d.canViewAccount;

  const [updated] = await db
    .update(permissionGroups)
    .set(updates)
    .where(eq(permissionGroups.id, id))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Permission group not found" }, { status: 404 });
  }

  if (d.assignUserIds !== undefined) {
    await db
      .update(users)
      .set({ groupId: null, updatedAt: new Date() })
      .where(eq(users.groupId, id));
    if (d.assignUserIds.length > 0) {
      await db
        .update(users)
        .set({ groupId: id, updatedAt: new Date() })
        .where(inArray(users.id, d.assignUserIds));
    }
  }

  return NextResponse.json({ group: updated });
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
    return NextResponse.json({ error: "Invalid group ID" }, { status: 400 });
  }

  const [deleted] = await db
    .delete(permissionGroups)
    .where(eq(permissionGroups.id, id))
    .returning({ id: permissionGroups.id });

  if (!deleted) {
    return NextResponse.json({ error: "Group not found" }, { status: 404 });
  }

  return NextResponse.json({ deletedId: deleted.id });
}

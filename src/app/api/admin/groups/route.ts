import { NextResponse } from "next/server";
import { asc, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { permissionGroups, users } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { ensureRbacReady } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

const groupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(255).nullable().optional(),
  canExport: z.boolean().default(false),
  canBulkCopy: z.boolean().default(false),
  canCopyRow: z.boolean().default(false),
  canBulkImport: z.boolean().default(true),
  rankingScope: z.enum(["off", "self_only", "full"]).default("self_only"),
  strictProjectIsolation: z.boolean().default(false),
  scopeDomainHints: z.boolean().default(true),
  maskUrls: z.boolean().default(false),
  maxPageSize: z.coerce
    .number()
    .int()
    .refine((n) => [25, 50, 100, 200, 500, 1000].includes(n), "Invalid page cap")
    .default(50),
  historyDaysLimit: z.coerce.number().int().min(0).max(3650).default(30),
  readRateLimitPerMin: z.coerce.number().int().min(0).max(1000).default(30),
  revealQuotaPerMin: z.coerce.number().int().min(1).max(500).default(15),
  watermarkEnabled: z.boolean().default(false),
  disablePrint: z.boolean().default(true),
  bindSessionToIp: z.boolean().default(false),
  allowedCidrs: z.string().trim().max(500).nullable().optional(),
  autoRevokeOnScrape: z.boolean().default(false),
  canViewManage: z.boolean().default(true),
  canViewBacklinks: z.boolean().default(true),
  canViewContent: z.boolean().default(true),
  canViewProjectSecrets: z.boolean().default(false),
  canViewOutreach: z.boolean().default(false),
  canViewAgent: z.boolean().default(false),
  canViewExchange: z.boolean().default(false),
  canViewMarket: z.boolean().default(false),
  canViewAccount: z.boolean().default(true),
  assignUserIds: z.array(z.number().int().positive()).optional(),
});

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureRbacReady();

  const [groups, memberCounts] = await Promise.all([
    db.select().from(permissionGroups).orderBy(asc(permissionGroups.id)),
    db
      .select({
        groupId: users.groupId,
        cnt: sql<number>`COUNT(*)::int`,
      })
      .from(users)
      .groupBy(users.groupId),
  ]);

  const countMap = new Map<number, number>();
  for (const m of memberCounts) {
    if (m.groupId !== null) countMap.set(m.groupId, m.cnt);
  }

  return NextResponse.json({
    groups: groups.map((g) => ({
      ...g,
      memberCount: countMap.get(g.id) ?? 0,
    })),
  });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  await ensureRbacReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = groupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid permission group input", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const inserted = await db
    .insert(permissionGroups)
    .values({
      name: d.name,
      description: d.description?.trim() || null,
      canExport: d.canExport,
      canBulkCopy: d.canBulkCopy,
      canCopyRow: d.canCopyRow,
      canBulkImport: d.canBulkImport,
      rankingScope: d.rankingScope,
      strictProjectIsolation: d.strictProjectIsolation,
      scopeDomainHints: d.scopeDomainHints,
      maskUrls: d.maskUrls,
      maxPageSize: d.maxPageSize,
      historyDaysLimit: d.historyDaysLimit,
      readRateLimitPerMin: d.readRateLimitPerMin,
      revealQuotaPerMin: d.revealQuotaPerMin,
      watermarkEnabled: d.watermarkEnabled,
      disablePrint: d.disablePrint,
      bindSessionToIp: d.bindSessionToIp,
      allowedCidrs: d.allowedCidrs?.trim() || null,
      autoRevokeOnScrape: d.autoRevokeOnScrape,
      canViewManage: d.canViewManage,
      canViewBacklinks: d.canViewBacklinks,
      canViewContent: d.canViewContent,
      canViewProjectSecrets: d.canViewProjectSecrets,
      canViewOutreach: d.canViewOutreach,
      canViewAgent: d.canViewAgent,
      canViewExchange: d.canViewExchange,
      canViewMarket: d.canViewMarket,
      canViewAccount: d.canViewAccount,
    })
    .onConflictDoNothing({ target: permissionGroups.name })
    .returning();

  if (inserted.length === 0) {
    return NextResponse.json(
      { error: "A permission group with this name already exists." },
      { status: 409 }
    );
  }

  const created = inserted[0];
  if (d.assignUserIds && d.assignUserIds.length > 0) {
    await db
      .update(users)
      .set({ groupId: created.id, updatedAt: new Date() })
      .where(inArray(users.id, d.assignUserIds));
  }

  return NextResponse.json({ group: created }, { status: 201 });
}

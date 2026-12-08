import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { agentLogs, agentWorkers, backlinks } from "@/db/schema";
import { runHttpStatusBatch } from "@/lib/http-checker";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const patchWorkerSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  enabled: z.boolean().optional(),
  zeroHitl: z.boolean().optional(),
  riskThreshold: z.coerce.number().int().min(50).max(99).optional(),
});

const runPlaybookSchema = z.object({
  playbook: z.string().trim().min(1).max(120),
  zeroHitl: z.boolean().default(true),
  riskThreshold: z.coerce.number().int().min(50).max(99).default(92),
});

export async function GET() {
  const auth = await requireModuleApi("canViewAgent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const [workers, logs, [qaSummary]] = await Promise.all([
    db.select().from(agentWorkers),
    db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50),
    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        pending: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'pending')::int`,
        verified: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'verified')::int`,
      })
      .from(backlinks),
  ]);

  return NextResponse.json({
    workers,
    logs,
    qaSummary: {
      total: qaSummary?.total ?? 0,
      pending: qaSummary?.pending ?? 0,
      verified: qaSummary?.verified ?? 0,
    },
  });
}

export async function PATCH(request: Request) {
  const auth = await requireModuleApi("canViewAgent");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`agent-patch:${auth.user.id}`, 40, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = patchWorkerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid worker config" }, { status: 400 });
  }

  const d = parsed.data;
  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (d.enabled !== undefined) updates.enabled = d.enabled;
  if (d.zeroHitl !== undefined) updates.zeroHitl = d.zeroHitl;
  if (d.riskThreshold !== undefined) updates.riskThreshold = d.riskThreshold;

  if (d.id) {
    await db.update(agentWorkers).set(updates).where(eq(agentWorkers.id, d.id));
  } else {
    await db.update(agentWorkers).set(updates);
  }

  const workers = await db.select().from(agentWorkers);
  return NextResponse.json({ workers });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewAgent");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`agent-run:${auth.user.id}`, 12, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = runPlaybookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid playbook request" }, { status: 400 });
  }

  const d = parsed.data;
  const mode = d.zeroHitl ? "0-HITL-AUTO" : "HITL-ESCALATE";
  const workers = await db.select().from(agentWorkers);
  const onlineCount = workers.filter((w) => w.enabled).length;

  let checkedCount = 0;
  try {
    checkedCount = await runHttpStatusBatch(5, { forcePendingOnly: true });
  } catch {
    checkedCount = 0;
  }

  await db.insert(agentLogs).values([
    {
      userId: auth.user.id,
      username: auth.user.username,
      playbook: d.playbook,
      mode,
      level: "info",
      message: `Dispatched "${d.playbook}" (${onlineCount}/${workers.length} connectors enabled, minConf=${d.riskThreshold}%).`,
    },
    {
      userId: auth.user.id,
      username: auth.user.username,
      playbook: d.playbook,
      mode,
      level: "ok",
      message: `HTTP QA verification sweep processed ${checkedCount} backlink targets under advisory lock.`,
    },
  ]);

  const logs = await db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50);
  return NextResponse.json({ checkedCount, logs });
}

export async function DELETE() {
  const auth = await requireModuleApi("canViewAgent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  await db.delete(agentLogs);
  await db.insert(agentLogs).values({
    userId: auth.user.id,
    username: auth.user.username,
    playbook: "console-reset",
    mode: "SYSTEM",
    level: "info",
    message: `Log stream cleared by @${auth.user.username}.`,
  });

  const logs = await db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50);
  return NextResponse.json({ logs });
}

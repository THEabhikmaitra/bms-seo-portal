import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { agentLogs, agentWorkers, backlinks } from "@/db/schema";
import { logBacklinkFromModule } from "@/lib/backlink-sync";
import { runHttpStatusBatch } from "@/lib/http-checker";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import {
  createNdjsonStream,
  encodeAgentTelemetrySbe,
  encodeMsgpack,
  encodeTelemetryProtobuf,
  resolveWireFormat,
  WIRE_MIME,
} from "@/lib/wire";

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

const agentLogBacklinkSchema = z.object({
  action: z.literal("log_backlink"),
  publishedUrl: z.string().trim().min(5).max(1000),
  targetUrlHint: z.string().trim().max(500).optional(),
  playbook: z.string().trim().max(120).optional(),
});

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewAgent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const format = resolveWireFormat(request);

  if (format === "sbe" || format === "protobuf") {
    const recentChecked = await db
      .select({
        id: backlinks.id,
        httpStatus: backlinks.httpStatus,
        qaStatus: backlinks.qaStatus,
        linkRel: backlinks.linkRel,
        domain: backlinks.backlinkDomain,
        checkedAt: backlinks.httpStatusCheckedAt,
      })
      .from(backlinks)
      .orderBy(desc(backlinks.httpStatusCheckedAt))
      .limit(200);

    const events = recentChecked.map((r) => ({
      id: r.id,
      httpStatus: r.httpStatus ?? 0,
      qaStatus: r.qaStatus,
      linkRel: r.linkRel ?? undefined,
      domain: r.domain,
      checkedAtMs: r.checkedAt ? r.checkedAt.getTime() : Date.now(),
    }));

    const payload =
      format === "sbe"
        ? encodeAgentTelemetrySbe(events)
        : encodeTelemetryProtobuf(events);

    return new NextResponse(Buffer.from(payload), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME[format],
        "X-Wire-Format": format,
      },
    });
  }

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

  const data = {
    workers,
    logs,
    qaSummary: {
      total: qaSummary?.total ?? 0,
      pending: qaSummary?.pending ?? 0,
      verified: qaSummary?.verified ?? 0,
    },
  };

  if (format === "msgpack") {
    return new NextResponse(Buffer.from(encodeMsgpack(data)), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.msgpack,
        "X-Wire-Format": "msgpack",
      },
    });
  }

  return NextResponse.json(data);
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

  if (
    typeof body === "object" &&
    body !== null &&
    (body as { action?: string }).action === "log_backlink"
  ) {
    const lb = agentLogBacklinkSchema.safeParse(body);
    if (!lb.success) {
      return NextResponse.json({ error: "Enter valid live URL" }, { status: 400 });
    }
    const synced = await logBacklinkFromModule({
      employeeId: auth.user.id,
      publishedUrl: lb.data.publishedUrl,
      targetUrlHint: lb.data.targetUrlHint,
      preferredTypeName: "Citations",
    });
    if (!synced.ok) {
      return NextResponse.json({ error: synced.error }, { status: 400 });
    }
    await db.insert(agentLogs).values({
      userId: auth.user.id,
      username: auth.user.username,
      playbook: lb.data.playbook || "Agent Sync",
      mode: "0-HITL-AUTO",
      level: "ok",
      message: synced.duplicate
        ? `Duplicate skipped (#${synced.backlinkId}): ${lb.data.publishedUrl}`
        : `Logged created backlink (#${synced.backlinkId}): ${lb.data.publishedUrl}`,
    });
    const logs = await db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50);
    return NextResponse.json({ logs, backlinkId: synced.backlinkId, duplicate: synced.duplicate });
  }

  const parsed = runPlaybookSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid playbook request" }, { status: 400 });
  }

  const d = parsed.data;
  const mode = d.zeroHitl ? "0-HITL-AUTO" : "HITL-ESCALATE";
  const format = resolveWireFormat(request);

  if (format === "ndjson") {
    const stream = createNdjsonStream(async (emit) => {
      emit({ step: "init", playbook: d.playbook, mode });
      const workers = await db.select().from(agentWorkers);
      const onlineCount = workers.filter((w) => w.enabled).length;
      emit({ step: "connectors", onlineCount, total: workers.length });

      let checkedCount = 0;
      try {
        checkedCount = await runHttpStatusBatch(5, { forcePendingOnly: true });
      } catch {
        checkedCount = 0;
      }
      emit({ step: "sweep", checkedCount });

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
          message: `HTTP QA verification sweep processed ${checkedCount} backlink targets.`,
        },
      ]);

      const logs = await db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50);
      emit({ step: "done", checkedCount, logs });
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.ndjson,
        "X-Wire-Format": "ndjson",
      },
    });
  }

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

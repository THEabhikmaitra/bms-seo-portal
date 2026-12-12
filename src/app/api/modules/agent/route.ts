import { NextResponse } from "next/server";
import { asc, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { agentLogs, agentRagPlaybooks, agentWorkers, backlinks, projects } from "@/db/schema";
import {
  checkBrowserSidecarHealth,
  deleteAgentSiteAccount,
  getBrowserSidecarLogs,
  listAgentRagPlaybooks,
  listAgentSiteAccounts,
  openLoginBrowserOnSidecar,
  runAutonomousBacklinkTask,
  saveAgentSiteAccount,
  teachAgentRagPatch,
} from "@/lib/agent-runtime";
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

const executeTargetSchema = z.object({
  action: z.literal("execute_target"),
  projectId: z.coerce.number().int().positive().nullable().optional(),
  siteAccountId: z.coerce.number().int().positive().nullable().optional(),
  targetSiteUrl: z.string().trim().min(4).max(800),
  clientTargetUrl: z.string().trim().min(2).max(500),
  anchorText: z.string().trim().max(200).optional(),
  companyName: z.string().trim().max(120).optional(),
  bioText: z.string().trim().max(1000).optional(),
  backlinkType: z.string().trim().max(48).default("citation"),
  zeroHitl: z.boolean().default(true),
});

const saveSiteAccountSchema = z.object({
  action: z.literal("save_site_account"),
  id: z.coerce.number().int().positive().optional(),
  projectId: z.coerce.number().int().positive().nullable().optional(),
  domain: z.string().trim().min(3).max(255),
  loginUrl: z.string().trim().max(500).nullable().optional(),
  label: z.string().trim().max(100).nullable().optional(),
  username: z.string().trim().min(1).max(255),
  password: z.string().max(300).optional(),
});

const teachPatchSchema = z.object({
  action: z.literal("learn_patch"),
  domainPattern: z.string().trim().min(1).max(255).default("default"),
  cmsSignature: z.string().trim().min(1).max(48).default("generic"),
  moduleScope: z.enum(["agent", "outreach"]).default("agent"),
  backlinkType: z.string().trim().min(1).max(48).default("citation"),
  errorSignature: z.string().trim().max(255).default("none"),
  title: z.string().trim().min(2).max(160),
  fixPatch: z.string().trim().min(3).max(2000),
  verifiedLive200: z.boolean().default(true),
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

  const [workers, logs, [qaSummary], ragPlaybooks, sidecar, sidecarLogs, siteAccounts, projectRows] = await Promise.all([
    db.select().from(agentWorkers),
    db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50),
    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        pending: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'pending')::int`,
        verified: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} = 'verified')::int`,
      })
      .from(backlinks),
    listAgentRagPlaybooks(30),
    checkBrowserSidecarHealth(),
    getBrowserSidecarLogs(40),
    listAgentSiteAccounts(auth.user.id),
    db
      .select({ id: projects.id, name: projects.name, domain: projects.domain })
      .from(projects)
      .orderBy(asc(projects.name)),
  ]);

  const data = {
    workers,
    logs,
    qaSummary: {
      total: qaSummary?.total ?? 0,
      pending: qaSummary?.pending ?? 0,
      verified: qaSummary?.verified ?? 0,
    },
    ragPlaybooks,
    sidecar,
    sidecarLogs,
    siteAccounts,
    projects: projectRows,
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
    (body as { action?: string }).action === "save_site_account"
  ) {
    const sp = saveSiteAccountSchema.safeParse(body);
    if (!sp.success) {
      return NextResponse.json({ error: "Enter valid domain, username and password" }, { status: 400 });
    }
    try {
      const saved = await saveAgentSiteAccount({
        userId: auth.user.id,
        ...sp.data,
      });
      const siteAccounts = await listAgentSiteAccounts(auth.user.id);
      return NextResponse.json({ account: saved, siteAccounts }, { status: 201 });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Could not save login" },
        { status: 400 }
      );
    }
  }

  if (
    typeof body === "object" &&
    body !== null &&
    (body as { action?: string }).action === "open_login"
  ) {
    const payload = body as { url?: string; projectId?: number | null; siteAccountId?: number | null };
    const rawUrl = String(payload.url || "").trim();
    if (!rawUrl || rawUrl.length < 3) {
      return NextResponse.json({ error: "Enter site URL first" }, { status: 400 });
    }
    const res = await openLoginBrowserOnSidecar(rawUrl, {
      userId: auth.user.id,
      projectId: payload.projectId ? Number(payload.projectId) : null,
      siteAccountId: payload.siteAccountId ? Number(payload.siteAccountId) : null,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  if (
    typeof body === "object" &&
    body !== null &&
    (body as { action?: string }).action === "execute_target"
  ) {
    const ep = executeTargetSchema.safeParse(body);
    if (!ep.success) {
      return NextResponse.json({ error: "Enter valid target site URL and client link" }, { status: 400 });
    }
    const cleanSite = ep.data.targetSiteUrl.trim().replace(/^https?:\/\//i, "").split("/")[0] || ep.data.targetSiteUrl;
    const [runningRow] = await db
      .insert(agentLogs)
      .values({
        userId: auth.user.id,
        username: auth.user.username,
        playbook: cleanSite.slice(0, 100),
        mode: ep.data.zeroHitl ? "AUTO" : "HITL",
        level: "running",
        message: "Bot running in Chrome — checking page, forms & saved fixes...",
      })
      .returning();

    void (async () => {
      try {
        const outcome = await runAutonomousBacklinkTask({
          userId: auth.user.id,
          username: auth.user.username,
          ...ep.data,
        });
        await db
          .update(agentLogs)
          .set({
            level: outcome.status === "verified_live" ? "ok" : "warn",
            mode: outcome.status.toUpperCase().slice(0, 32),
            message: outcome.publishedUrl
              ? `${outcome.publishedUrl} — ${outcome.advice}`
              : outcome.advice,
          })
          .where(eq(agentLogs.id, runningRow.id));
      } catch (err) {
        await db
          .update(agentLogs)
          .set({
            level: "warn",
            mode: "FAILED",
            message: err instanceof Error ? err.message.slice(0, 200) : "Bot task failed",
          })
          .where(eq(agentLogs.id, runningRow.id));
      }
    })();

    const logs = await db.select().from(agentLogs).orderBy(desc(agentLogs.id)).limit(50);
    return NextResponse.json({ started: true, runningLogId: runningRow.id, logs }, { status: 202 });
  }

  if (
    typeof body === "object" &&
    body !== null &&
    (body as { action?: string }).action === "learn_patch"
  ) {
    const tp = teachPatchSchema.safeParse(body);
    if (!tp.success) {
      return NextResponse.json({ error: "Enter title and fix patch note" }, { status: 400 });
    }
    const saved = await teachAgentRagPatch({
      domainPattern: tp.data.domainPattern,
      cmsSignature: tp.data.cmsSignature,
      moduleScope: tp.data.moduleScope,
      backlinkType: tp.data.backlinkType,
      errorSignature: tp.data.errorSignature,
      title: tp.data.title,
      fixPatch: tp.data.fixPatch,
      verifiedLive200: tp.data.verifiedLive200,
    });
    const ragPlaybooks = await listAgentRagPlaybooks(30);
    return NextResponse.json({ playbook: saved, ragPlaybooks }, { status: 201 });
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

export async function DELETE(request: Request) {
  const auth = await requireModuleApi("canViewAgent");
  if (auth.error) return auth.error;

  await ensureModulesReady();
  const { searchParams } = new URL(request.url);
  const accountId = Number(searchParams.get("accountId"));
  if (Number.isInteger(accountId) && accountId > 0) {
    await deleteAgentSiteAccount(auth.user.id, accountId);
    const siteAccounts = await listAgentSiteAccounts(auth.user.id);
    return NextResponse.json({ siteAccounts });
  }
  const playbookId = Number(searchParams.get("playbookId"));
  if (Number.isInteger(playbookId) && playbookId > 0) {
    await db.delete(agentRagPlaybooks).where(eq(agentRagPlaybooks.id, playbookId));
    const ragPlaybooks = await listAgentRagPlaybooks(30);
    return NextResponse.json({ ragPlaybooks });
  }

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

import { NextResponse } from "next/server";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  keywordRankDates,
  keywordRankHistory,
  keywordRankings,
  projectKeywords,
  projectLocations,
  projects,
} from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { fetchGscSearchAnalytics, fetchGscSites } from "@/lib/free-seo-apis";
import { getValidGoogleAccessToken } from "@/lib/integration-store";
import {
  computeNextRankTransition,
  getDefaultEngineForChannel,
  isValidChannelEngine,
  isValidCheckDate,
  normalizeRankingChannels,
  type RankingChannelId,
} from "@/lib/ranking-channels";
import { loadRankingsWorkspaceData } from "@/lib/rankings-data";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

const channelEnum = z.enum(["map", "seo", "aeo", "geo", "aao"]);

const rankingsActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_location"),
    projectId: z.coerce.number().int().positive(),
    label: z.string().trim().min(1).max(120),
    city: z.string().trim().max(80).nullable().optional(),
    country: z.string().trim().min(1).max(24).default("US"),
  }),
  z.object({
    action: z.literal("delete_location"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
  }),
  z.object({
    action: z.literal("add_check_date"),
    projectId: z.coerce.number().int().positive().nullable().default(null),
    checkDate: z.string().trim().refine(isValidCheckDate, "Invalid YYYY-MM-DD date"),
  }),
  z.object({
    action: z.literal("delete_check_date"),
    projectId: z.coerce.number().int().positive().nullable().default(null),
    checkDate: z.string().trim().refine(isValidCheckDate, "Invalid YYYY-MM-DD date"),
  }),
  z.object({
    action: z.literal("upsert_history_rank"),
    keywordId: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
    locationId: z.coerce.number().int().positive().nullable().default(null),
    channel: channelEnum,
    engine: z.string().trim().min(1).max(32),
    checkDate: z.string().trim().refine(isValidCheckDate, "Invalid YYYY-MM-DD date"),
    pos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    cited: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("upsert_rank"),
    keywordId: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
    locationId: z.coerce.number().int().positive().nullable().default(null),
    channel: channelEnum,
    engine: z.string().trim().min(1).max(32),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    cited: z.boolean().optional(),
    citedUrl: z.string().trim().max(500).nullable().optional(),
  }),
  z.object({
    action: z.literal("add_keyword"),
    projectId: z.coerce.number().int().positive(),
    keyword: z.string().trim().min(1).max(200),
    targetUrl: z.string().trim().min(1).max(500).default("/"),
    country: z.string().trim().min(1).max(24).default("US"),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    channels: z.array(channelEnum).min(1).max(5).optional(),
    channel: channelEnum.default("seo"),
    engine: z.string().trim().min(1).max(32).default("google"),
    locationId: z.coerce.number().int().positive().nullable().default(null),
    checkDate: z.string().trim().refine(isValidCheckDate, "Invalid date").optional(),
    priority: z.enum(["High", "Normal"]).default("Normal"),
  }),
  z.object({
    action: z.literal("bulk_keywords"),
    projectId: z.coerce.number().int().positive(),
    rawLines: z.string().min(1).max(20000),
    country: z.string().trim().min(1).max(24).default("US"),
    channels: z.array(channelEnum).min(1).max(5).optional(),
    channel: channelEnum.default("seo"),
    engine: z.string().trim().min(1).max(32).default("google"),
    locationId: z.coerce.number().int().positive().nullable().default(null),
    checkDate: z.string().trim().refine(isValidCheckDate, "Invalid date").optional(),
  }),
  z.object({
    action: z.literal("update_keyword"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
    keyword: z.string().trim().min(1).max(200).optional(),
    targetUrl: z.string().trim().min(1).max(500).optional(),
    channels: z.array(channelEnum).min(1).max(5).optional(),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    gscClicks: z.coerce.number().int().min(0).optional(),
    gscImpressions: z.coerce.number().int().min(0).optional(),
    priority: z.enum(["High", "Normal"]).optional(),
    country: z.string().trim().min(1).max(24).optional(),
  }),
  z.object({
    action: z.literal("delete_keyword"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
  }),
  z.object({
    action: z.literal("bulk_update_channels"),
    keywordIds: z.array(z.coerce.number().int().positive()).min(1).max(500),
    channels: z.array(channelEnum).min(1).max(5),
    mode: z.enum(["replace", "add", "remove"]).default("replace"),
  }),
  z.object({
    action: z.literal("bulk_delete_keywords"),
    keywordIds: z.array(z.coerce.number().int().positive()).min(1).max(500),
  }),
  z.object({
    action: z.literal("bulk_set_date_rank"),
    items: z
      .array(
        z.object({
          keywordId: z.coerce.number().int().positive(),
          projectId: z.coerce.number().int().positive(),
          locationId: z.coerce.number().int().positive().nullable().default(null),
          channel: channelEnum,
          engine: z.string().trim().min(1).max(32),
        })
      )
      .min(1)
      .max(500),
    checkDate: z.string().trim().refine(isValidCheckDate, "Invalid YYYY-MM-DD date"),
    pos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    cited: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("bulk_paste_grid"),
    projectId: z.coerce.number().int().positive(),
    rows: z
      .array(
        z.object({
          keywordId: z.coerce.number().int().positive(),
          locationId: z.coerce.number().int().positive().nullable().default(null),
          channel: channelEnum,
          engine: z.string().trim().min(1).max(32),
          cells: z
            .array(
              z.object({
                checkDate: z.string().trim().refine(isValidCheckDate, "Invalid YYYY-MM-DD date"),
                pos: z.coerce.number().int().min(1).max(200).nullable(),
              })
            )
            .min(1)
            .max(31),
        })
      )
      .min(1)
      .max(500),
  }),
  z.object({
    action: z.literal("sync_gsc"),
    projectId: z.coerce.number().int().positive(),
    rowLimit: z.coerce.number().int().min(5).max(100).default(30),
  }),
]);

async function checkProjectsAllowed(
  userId: number,
  role: "admin" | "employee",
  strictIsolation: boolean | undefined,
  projectIds: number[]
): Promise<boolean> {
  if (role === "admin" || !strictIsolation) return true;
  const assigned = new Set(await getAssignedProjectIdsForUser(userId));
  return projectIds.every((id) => assigned.has(id));
}

async function ensureCheckDateRow(
  projectId: number | null,
  checkDate: string
): Promise<{ id: number; projectId: number | null; checkDate: string }> {
  const [existing] = await db
    .select({
      id: keywordRankDates.id,
      projectId: keywordRankDates.projectId,
      checkDate: keywordRankDates.checkDate,
    })
    .from(keywordRankDates)
    .where(
      and(
        projectId === null
          ? isNull(keywordRankDates.projectId)
          : eq(keywordRankDates.projectId, projectId),
        eq(keywordRankDates.checkDate, checkDate)
      )
    )
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(keywordRankDates)
    .values({ projectId, checkDate })
    .onConflictDoNothing()
    .returning({
      id: keywordRankDates.id,
      projectId: keywordRankDates.projectId,
      checkDate: keywordRankDates.checkDate,
    });
  if (created) return created;

  const [refetched] = await db
    .select({
      id: keywordRankDates.id,
      projectId: keywordRankDates.projectId,
      checkDate: keywordRankDates.checkDate,
    })
    .from(keywordRankDates)
    .where(
      and(
        projectId === null
          ? isNull(keywordRankDates.projectId)
          : eq(keywordRankDates.projectId, projectId),
        eq(keywordRankDates.checkDate, checkDate)
      )
    )
    .limit(1);
  return refetched;
}

async function upsertHistoryCell(params: {
  keywordId: number;
  projectId: number;
  locationId: number | null;
  channel: RankingChannelId;
  engine: string;
  checkDate: string;
  pos?: number | null;
  cited?: boolean;
}) {
  const { keywordId, projectId, locationId, channel, engine, checkDate } = params;
  await ensureCheckDateRow(projectId, checkDate);

  const [existing] = await db
    .select()
    .from(keywordRankHistory)
    .where(
      and(
        eq(keywordRankHistory.keywordId, keywordId),
        locationId === null
          ? isNull(keywordRankHistory.locationId)
          : eq(keywordRankHistory.locationId, locationId),
        eq(keywordRankHistory.channel, channel),
        eq(keywordRankHistory.engine, engine),
        eq(keywordRankHistory.checkDate, checkDate)
      )
    )
    .limit(1);

  const nextPos = params.pos !== undefined ? params.pos : existing?.pos ?? null;
  const nextCited =
    params.cited !== undefined ? params.cited : existing?.cited ?? false;

  if (existing) {
    const [upd] = await db
      .update(keywordRankHistory)
      .set({ pos: nextPos, cited: nextCited, updatedAt: new Date() })
      .where(eq(keywordRankHistory.id, existing.id))
      .returning();
    return upd;
  }

  const [ins] = await db
    .insert(keywordRankHistory)
    .values({
      keywordId,
      projectId,
      locationId,
      channel,
      engine,
      checkDate,
      pos: nextPos,
      cited: nextCited,
      updatedAt: new Date(),
    })
    .returning();
  return ins;
}

async function syncSlotSummaryFromHistory(params: {
  keywordId: number;
  projectId: number;
  locationId: number | null;
  channel: RankingChannelId;
  engine: string;
  citedUrl?: string | null;
}) {
  const { keywordId, projectId, locationId, channel, engine } = params;
  const hist = await db
    .select()
    .from(keywordRankHistory)
    .where(
      and(
        eq(keywordRankHistory.keywordId, keywordId),
        locationId === null
          ? isNull(keywordRankHistory.locationId)
          : eq(keywordRankHistory.locationId, locationId),
        eq(keywordRankHistory.channel, channel),
        eq(keywordRankHistory.engine, engine)
      )
    )
    .orderBy(desc(keywordRankHistory.checkDate));

  const rankedEntries = hist.filter((h) => h.pos !== null);
  const currentPos = hist[0]?.pos ?? rankedEntries[0]?.pos ?? null;
  const previousPos =
    hist.length > 1 && hist[1]?.pos !== null
      ? hist[1].pos
      : rankedEntries[1]?.pos ?? null;
  const bestPos =
    rankedEntries.length > 0
      ? Math.min(...rankedEntries.map((r) => r.pos!))
      : null;
  const cited = hist[0]?.cited ?? hist.some((h) => h.cited);

  const [existing] = await db
    .select()
    .from(keywordRankings)
    .where(
      and(
        eq(keywordRankings.keywordId, keywordId),
        locationId === null
          ? isNull(keywordRankings.locationId)
          : eq(keywordRankings.locationId, locationId),
        eq(keywordRankings.channel, channel),
        eq(keywordRankings.engine, engine)
      )
    )
    .limit(1);

  let rankingRow;
  if (existing) {
    const [upd] = await db
      .update(keywordRankings)
      .set({
        currentPos,
        previousPos,
        bestPos,
        cited,
        citedUrl:
          params.citedUrl !== undefined
            ? params.citedUrl?.trim() || null
            : existing.citedUrl,
        checkedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(keywordRankings.id, existing.id))
      .returning();
    rankingRow = upd;
  } else {
    const [ins] = await db
      .insert(keywordRankings)
      .values({
        keywordId,
        projectId,
        locationId,
        channel,
        engine,
        currentPos,
        previousPos,
        bestPos,
        cited,
        citedUrl: params.citedUrl?.trim() || null,
        checkedAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    rankingRow = ins;
  }

  if (locationId === null && channel === "seo" && engine === "google") {
    await db
      .update(projectKeywords)
      .set({
        currentPos,
        previousPos,
        bestPos,
        lastCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(projectKeywords.id, keywordId));
  }

  return rankingRow;
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const requestedPid = Number(searchParams.get("projectId"));

  if (
    Number.isInteger(requestedPid) &&
    requestedPid > 0 &&
    auth.user.role === "employee" &&
    auth.user.permissions?.strictProjectIsolation
  ) {
    const allowed = await checkProjectsAllowed(
      auth.user.id,
      auth.user.role,
      true,
      [requestedPid]
    );
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden project access" },
        { status: 403 }
      );
    }
  }

  const data = await loadRankingsWorkspaceData(
    auth.user,
    Number.isInteger(requestedPid) && requestedPid > 0 ? requestedPid : null
  );
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`rankings-kw:${auth.user.id}`, 120, 60_000);
  if (!rl.allowed) return rateLimitResponse(rl);

  await ensureModulesReady();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const parsed = rankingsActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid rankings input" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const todayStr = new Date().toISOString().slice(0, 10);

  if (d.action === "sync_gsc") {
    const allowed = await checkProjectsAllowed(
      auth.user.id,
      auth.user.role,
      auth.user.permissions?.strictProjectIsolation,
      [d.projectId]
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden project access" }, { status: 403 });
    }
    const [proj] = await db
      .select({ id: projects.id, name: projects.name, domain: projects.domain })
      .from(projects)
      .where(eq(projects.id, d.projectId))
      .limit(1);
    if (!proj) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    const token = await getValidGoogleAccessToken();
    if (!token) {
      return NextResponse.json(
        { error: "Connect Google Search Console first in Admin -> Connects." },
        { status: 400 }
      );
    }
    const sites = await fetchGscSites(token);
    const cleanDomain = proj.domain.toLowerCase().replace(/^www\./, "");
    const matched = sites.find((s) => {
      const su = s.siteUrl.toLowerCase();
      return (
        su === `sc-domain:${cleanDomain}` ||
        su.includes(`://${cleanDomain}`) ||
        su.includes(`://www.${cleanDomain}`)
      );
    });
    if (!matched) {
      return NextResponse.json(
        {
          error: `Property ${cleanDomain} not found in connected GSC (${sites.map((s) => s.siteUrl).join(", ") || "0 properties"})`,
        },
        { status: 404 }
      );
    }
    const gscRows = await fetchGscSearchAnalytics({
      accessToken: token,
      siteUrl: matched.siteUrl,
      days: 28,
      rowLimit: d.rowLimit * 2,
    });
    const byQuery = new Map<
      string,
      { query: string; page: string; clicks: number; impressions: number; weightedPos: number }
    >();
    for (const r of gscRows) {
      const q = r.query.trim();
      if (!q) continue;
      const key = q.toLowerCase();
      const cur = byQuery.get(key) ?? {
        query: q,
        page: r.page,
        clicks: 0,
        impressions: 0,
        weightedPos: 0,
      };
      const weight = Math.max(1, r.impressions);
      cur.weightedPos += r.position * weight;
      cur.clicks += r.clicks;
      cur.impressions += r.impressions;
      if (!cur.page && r.page) cur.page = r.page;
      byQuery.set(key, cur);
    }
    const topQueries = Array.from(byQuery.values())
      .sort((a, b) => b.impressions - a.impressions)
      .slice(0, d.rowLimit);

    const existingKws = await db
      .select()
      .from(projectKeywords)
      .where(eq(projectKeywords.projectId, d.projectId));
    const existingByKw = new Map(existingKws.map((k) => [k.keyword.toLowerCase(), k]));

    let syncedCount = 0;
    for (const item of topQueries) {
      const avgPosRaw = Math.round(item.weightedPos / Math.max(1, item.impressions));
      const avgPos = Math.max(1, Math.min(200, avgPosRaw));
      let kwId: number;
      const prevRow = existingByKw.get(item.query.toLowerCase());
      if (prevRow) {
        kwId = prevRow.id;
        const mergedChannels = normalizeRankingChannels(prevRow.channels, ["seo"]);
        if (!mergedChannels.includes("seo")) mergedChannels.unshift("seo");
        await db
          .update(projectKeywords)
          .set({
            gscClicks: item.clicks,
            gscImpressions: item.impressions,
            previousPos:
              prevRow.currentPos !== null && prevRow.currentPos !== avgPos
                ? prevRow.currentPos
                : prevRow.previousPos,
            currentPos: avgPos,
            bestPos: prevRow.bestPos !== null ? Math.min(prevRow.bestPos, avgPos) : avgPos,
            channels: mergedChannels,
            lastCheckedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(projectKeywords.id, prevRow.id));
      } else {
        const [inserted] = await db
          .insert(projectKeywords)
          .values({
            projectId: d.projectId,
            keyword: item.query.slice(0, 200),
            targetUrl: (item.page || `https://${proj.domain}/`).slice(0, 500),
            country: "US",
            channels: ["seo"],
            currentPos: avgPos,
            bestPos: avgPos,
            gscClicks: item.clicks,
            gscImpressions: item.impressions,
            priority: "Normal",
            lastCheckedAt: new Date(),
          })
          .returning({ id: projectKeywords.id });
        kwId = inserted.id;
      }
      await upsertHistoryCell({
        keywordId: kwId,
        projectId: d.projectId,
        locationId: null,
        channel: "seo",
        engine: "google",
        checkDate: todayStr,
        pos: avgPos,
      });
      await syncSlotSummaryFromHistory({
        keywordId: kwId,
        projectId: d.projectId,
        locationId: null,
        channel: "seo",
        engine: "google",
      });
      syncedCount += 1;
    }

    const workspace = await loadRankingsWorkspaceData(auth.user, d.projectId);
    return NextResponse.json({
      syncedCount,
      matchedSiteUrl: matched.siteUrl,
      workspace,
    });
  }

  if (d.action === "add_check_date") {
    if (d.projectId !== null) {
      const allowed = await checkProjectsAllowed(
        auth.user.id,
        auth.user.role,
        auth.user.permissions?.strictProjectIsolation,
        [d.projectId]
      );
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }
    const row = await ensureCheckDateRow(d.projectId, d.checkDate);
    return NextResponse.json({ rankDate: row }, { status: 201 });
  }

  if (d.action === "delete_check_date") {
    if (d.projectId !== null) {
      const allowed = await checkProjectsAllowed(
        auth.user.id,
        auth.user.role,
        auth.user.permissions?.strictProjectIsolation,
        [d.projectId]
      );
      if (!allowed) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      await db
        .delete(keywordRankDates)
        .where(
          and(
            eq(keywordRankDates.projectId, d.projectId),
            eq(keywordRankDates.checkDate, d.checkDate)
          )
        );
      await db
        .delete(keywordRankHistory)
        .where(
          and(
            eq(keywordRankHistory.projectId, d.projectId),
            eq(keywordRankHistory.checkDate, d.checkDate)
          )
        );
    } else {
      if (
        auth.user.role === "employee" &&
        auth.user.permissions?.strictProjectIsolation
      ) {
        const assigned = await getAssignedProjectIdsForUser(auth.user.id);
        if (assigned.length > 0) {
          await db
            .delete(keywordRankDates)
            .where(
              and(
                inArray(keywordRankDates.projectId, assigned),
                eq(keywordRankDates.checkDate, d.checkDate)
              )
            );
          await db
            .delete(keywordRankHistory)
            .where(
              and(
                inArray(keywordRankHistory.projectId, assigned),
                eq(keywordRankHistory.checkDate, d.checkDate)
              )
            );
        }
      } else {
        await db
          .delete(keywordRankDates)
          .where(eq(keywordRankDates.checkDate, d.checkDate));
        await db
          .delete(keywordRankHistory)
          .where(eq(keywordRankHistory.checkDate, d.checkDate));
      }
    }
    return NextResponse.json({ deletedDate: d.checkDate });
  }

  if (d.action === "bulk_update_channels") {
    const kws = await db
      .select({
        id: projectKeywords.id,
        projectId: projectKeywords.projectId,
        channels: projectKeywords.channels,
      })
      .from(projectKeywords)
      .where(inArray(projectKeywords.id, d.keywordIds));
    if (kws.length === 0) {
      return NextResponse.json({ error: "No keywords found" }, { status: 404 });
    }
    const allowed = await checkProjectsAllowed(
      auth.user.id,
      auth.user.role,
      auth.user.permissions?.strictProjectIsolation,
      Array.from(new Set(kws.map((k) => k.projectId)))
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updatedKeywords: Array<{ id: number; channels: RankingChannelId[] }> = [];
    for (const kw of kws) {
      const cur = normalizeRankingChannels(kw.channels);
      let nextSet: RankingChannelId[];
      if (d.mode === "replace") {
        nextSet = normalizeRankingChannels(d.channels);
      } else if (d.mode === "add") {
        nextSet = normalizeRankingChannels([...cur, ...d.channels]);
      } else {
        const drop = new Set(d.channels);
        const filtered = cur.filter((c) => !drop.has(c));
        nextSet = filtered.length > 0 ? filtered : cur;
      }
      await db
        .update(projectKeywords)
        .set({ channels: nextSet, updatedAt: new Date() })
        .where(eq(projectKeywords.id, kw.id));
      updatedKeywords.push({ id: kw.id, channels: nextSet });
    }
    return NextResponse.json({ updatedKeywords });
  }

  if (d.action === "bulk_delete_keywords") {
    const kws = await db
      .select({ id: projectKeywords.id, projectId: projectKeywords.projectId })
      .from(projectKeywords)
      .where(inArray(projectKeywords.id, d.keywordIds));
    const allowed = await checkProjectsAllowed(
      auth.user.id,
      auth.user.role,
      auth.user.permissions?.strictProjectIsolation,
      Array.from(new Set(kws.map((k) => k.projectId)))
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    await db
      .delete(projectKeywords)
      .where(inArray(projectKeywords.id, d.keywordIds));
    return NextResponse.json({ deletedIds: d.keywordIds });
  }

  if (d.action === "bulk_set_date_rank") {
    const pids = Array.from(new Set(d.items.map((it) => it.projectId)));
    const allowed = await checkProjectsAllowed(
      auth.user.id,
      auth.user.role,
      auth.user.permissions?.strictProjectIsolation,
      pids
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const historyRows = [];
    const rankingRows = [];
    for (const it of d.items) {
      if (!isValidChannelEngine(it.channel, it.engine)) continue;
      const h = await upsertHistoryCell({
        keywordId: it.keywordId,
        projectId: it.projectId,
        locationId: it.locationId,
        channel: it.channel,
        engine: it.engine,
        checkDate: d.checkDate,
        pos: d.pos,
        cited: d.cited,
      });
      const r = await syncSlotSummaryFromHistory({
        keywordId: it.keywordId,
        projectId: it.projectId,
        locationId: it.locationId,
        channel: it.channel,
        engine: it.engine,
      });
      historyRows.push(h);
      rankingRows.push(r);
    }
    return NextResponse.json({ historyRows, rankingRows });
  }

  if (d.action === "bulk_paste_grid") {
    const allowed = await checkProjectsAllowed(
      auth.user.id,
      auth.user.role,
      auth.user.permissions?.strictProjectIsolation,
      [d.projectId]
    );
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const kwIds = Array.from(new Set(d.rows.map((r) => r.keywordId)));
    const validKws = await db
      .select({ id: projectKeywords.id })
      .from(projectKeywords)
      .where(
        and(eq(projectKeywords.projectId, d.projectId), inArray(projectKeywords.id, kwIds))
      );
    const validKwSet = new Set(validKws.map((k) => k.id));

    const historyRows = [];
    const rankingRows = [];
    for (const r of d.rows) {
      if (!validKwSet.has(r.keywordId) || !isValidChannelEngine(r.channel, r.engine)) continue;
      for (const cell of r.cells) {
        const h = await upsertHistoryCell({
          keywordId: r.keywordId,
          projectId: d.projectId,
          locationId: r.locationId,
          channel: r.channel,
          engine: r.engine,
          checkDate: cell.checkDate,
          pos: cell.pos,
        });
        historyRows.push(h);
      }
      const summary = await syncSlotSummaryFromHistory({
        keywordId: r.keywordId,
        projectId: d.projectId,
        locationId: r.locationId,
        channel: r.channel,
        engine: r.engine,
      });
      rankingRows.push(summary);
    }
    return NextResponse.json({ historyRows, rankingRows });
  }

  // Remaining actions all operate on single d.projectId
  const allowed = await checkProjectsAllowed(
    auth.user.id,
    auth.user.role,
    auth.user.permissions?.strictProjectIsolation,
    [d.projectId]
  );
  if (!allowed) {
    return NextResponse.json(
      { error: "Forbidden project access" },
      { status: 403 }
    );
  }

  const [proj] = await db
    .select({ id: projects.id, name: projects.name, domain: projects.domain })
    .from(projects)
    .where(eq(projects.id, d.projectId))
    .limit(1);
  if (!proj) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  if (d.action === "add_location") {
    const [existing] = await db
      .select()
      .from(projectLocations)
      .where(
        and(
          eq(projectLocations.projectId, d.projectId),
          eq(projectLocations.label, d.label)
        )
      )
      .limit(1);
    if (existing) {
      return NextResponse.json({ location: existing });
    }
    const [created] = await db
      .insert(projectLocations)
      .values({
        projectId: d.projectId,
        label: d.label,
        city: d.city?.trim() || null,
        country: d.country,
      })
      .returning();
    return NextResponse.json({ location: created }, { status: 201 });
  }

  if (d.action === "delete_location") {
    await db
      .delete(projectLocations)
      .where(
        and(
          eq(projectLocations.id, d.id),
          eq(projectLocations.projectId, d.projectId)
        )
      );
    return NextResponse.json({ deletedLocationId: d.id });
  }

  if (d.action === "upsert_history_rank") {
    if (!isValidChannelEngine(d.channel, d.engine)) {
      return NextResponse.json(
        { error: "Invalid channel or engine" },
        { status: 400 }
      );
    }
    const [kwRow] = await db
      .select({ id: projectKeywords.id, channels: projectKeywords.channels })
      .from(projectKeywords)
      .where(
        and(
          eq(projectKeywords.id, d.keywordId),
          eq(projectKeywords.projectId, d.projectId)
        )
      )
      .limit(1);
    if (!kwRow) {
      return NextResponse.json({ error: "Keyword not found" }, { status: 404 });
    }
    if (d.locationId !== null) {
      const [locRow] = await db
        .select({ id: projectLocations.id })
        .from(projectLocations)
        .where(
          and(
            eq(projectLocations.id, d.locationId),
            eq(projectLocations.projectId, d.projectId)
          )
        )
        .limit(1);
      if (!locRow) {
        return NextResponse.json({ error: "Location not found" }, { status: 404 });
      }
    }

    const historyRow = await upsertHistoryCell({
      keywordId: d.keywordId,
      projectId: d.projectId,
      locationId: d.locationId,
      channel: d.channel,
      engine: d.engine,
      checkDate: d.checkDate,
      pos: d.pos,
      cited: d.cited,
    });
    const rankingRow = await syncSlotSummaryFromHistory({
      keywordId: d.keywordId,
      projectId: d.projectId,
      locationId: d.locationId,
      channel: d.channel,
      engine: d.engine,
    });
    return NextResponse.json({ historyRow, ranking: rankingRow });
  }

  if (d.action === "upsert_rank") {
    if (!isValidChannelEngine(d.channel, d.engine)) {
      return NextResponse.json(
        { error: "Invalid channel or engine" },
        { status: 400 }
      );
    }
    const [kwRow] = await db
      .select()
      .from(projectKeywords)
      .where(
        and(
          eq(projectKeywords.id, d.keywordId),
          eq(projectKeywords.projectId, d.projectId)
        )
      )
      .limit(1);
    if (!kwRow) {
      return NextResponse.json({ error: "Keyword not found" }, { status: 404 });
    }
    if (d.locationId !== null) {
      const [locRow] = await db
        .select({ id: projectLocations.id })
        .from(projectLocations)
        .where(
          and(
            eq(projectLocations.id, d.locationId),
            eq(projectLocations.projectId, d.projectId)
          )
        )
        .limit(1);
      if (!locRow) {
        return NextResponse.json({ error: "Location not found" }, { status: 404 });
      }
    }

    const historyRow = await upsertHistoryCell({
      keywordId: d.keywordId,
      projectId: d.projectId,
      locationId: d.locationId,
      channel: d.channel,
      engine: d.engine,
      checkDate: todayStr,
      pos: d.currentPos,
      cited: d.cited,
    });

    const [existing] = await db
      .select()
      .from(keywordRankings)
      .where(
        and(
          eq(keywordRankings.keywordId, d.keywordId),
          d.locationId === null
            ? isNull(keywordRankings.locationId)
            : eq(keywordRankings.locationId, d.locationId),
          eq(keywordRankings.channel, d.channel),
          eq(keywordRankings.engine, d.engine)
        )
      )
      .limit(1);

    const nextState = computeNextRankTransition(
      existing
        ? {
            currentPos: existing.currentPos,
            previousPos: existing.previousPos,
            bestPos: existing.bestPos,
            cited: existing.cited,
          }
        : null,
      { currentPos: d.currentPos, cited: d.cited }
    );

    const rankingRow = await syncSlotSummaryFromHistory({
      keywordId: d.keywordId,
      projectId: d.projectId,
      locationId: d.locationId,
      channel: d.channel,
      engine: d.engine,
      citedUrl: d.citedUrl,
    });

    return NextResponse.json({
      ranking: { ...rankingRow, currentPos: nextState.currentPos },
      historyRow,
    });
  }

  if (d.action === "delete_keyword") {
    await db
      .delete(projectKeywords)
      .where(
        and(
          eq(projectKeywords.id, d.id),
          eq(projectKeywords.projectId, d.projectId)
        )
      );
    return NextResponse.json({ deletedId: d.id });
  }

  if (d.action === "update_keyword") {
    const [cur] = await db
      .select()
      .from(projectKeywords)
      .where(
        and(
          eq(projectKeywords.id, d.id),
          eq(projectKeywords.projectId, d.projectId)
        )
      )
      .limit(1);
    if (!cur) {
      return NextResponse.json({ error: "Keyword not found" }, { status: 404 });
    }

    const nextPos = d.currentPos !== undefined ? d.currentPos : cur.currentPos;
    const prevPos =
      d.currentPos !== undefined &&
      cur.currentPos !== null &&
      d.currentPos !== cur.currentPos
        ? cur.currentPos
        : cur.previousPos;
    const nextBest =
      nextPos !== null
        ? cur.bestPos !== null
          ? Math.min(cur.bestPos, nextPos)
          : nextPos
        : cur.bestPos;
    const nextChannels = d.channels
      ? normalizeRankingChannels(d.channels)
      : normalizeRankingChannels(cur.channels);

    const [updated] = await db
      .update(projectKeywords)
      .set({
        keyword: d.keyword ?? cur.keyword,
        targetUrl: d.targetUrl ?? cur.targetUrl,
        channels: nextChannels,
        currentPos: nextPos,
        previousPos: prevPos,
        bestPos: nextBest,
        gscClicks: d.gscClicks ?? cur.gscClicks,
        gscImpressions: d.gscImpressions ?? cur.gscImpressions,
        priority: d.priority ?? cur.priority,
        country: d.country ?? cur.country,
        lastCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(projectKeywords.id, d.id))
      .returning();

    return NextResponse.json({
      keyword: {
        ...updated,
        channels: nextChannels,
        projectName: proj.name,
        projectDomain: proj.domain,
      },
    });
  }

  if (d.action === "bulk_keywords") {
    const defaultUrl = `https://${proj.domain}/`;
    const channels = normalizeRankingChannels(d.channels, [d.channel]);
    const checkDate = d.checkDate ?? todayStr;
    const primaryCh = channels.includes(d.channel) ? d.channel : channels[0];
    const targetEngine = isValidChannelEngine(primaryCh, d.engine)
      ? d.engine
      : getDefaultEngineForChannel(primaryCh);

    const lines = d.rawLines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 200);

    const rowsToInsert = lines
      .map((line) => {
        const parts = line.split(/[,\t|]/).map((s) => s.trim());
        const kw = (parts[0] || "").slice(0, 200);
        const url = parts[1] || defaultUrl;
        const posNum = parts[2] ? Number(parts[2]) : NaN;
        const pos =
          Number.isInteger(posNum) && posNum >= 1 && posNum <= 200
            ? posNum
            : null;
        return {
          projectId: d.projectId,
          keyword: kw,
          targetUrl: url,
          country: d.country,
          channels,
          currentPos: pos,
          bestPos: pos,
          lastCheckedAt: pos !== null ? new Date() : null,
        };
      })
      .filter((r) => r.keyword.length > 0);

    if (rowsToInsert.length === 0) {
      return NextResponse.json(
        { error: "No valid keywords found" },
        { status: 400 }
      );
    }

    const inserted = await db
      .insert(projectKeywords)
      .values(rowsToInsert)
      .returning();

    const insertedRanks = [];
    const historyRows = [];
    if (targetEngine) {
      for (const k of inserted) {
        if (k.currentPos !== null) {
          const h = await upsertHistoryCell({
            keywordId: k.id,
            projectId: d.projectId,
            locationId: d.locationId,
            channel: primaryCh,
            engine: targetEngine,
            checkDate,
            pos: k.currentPos,
          });
          const r = await syncSlotSummaryFromHistory({
            keywordId: k.id,
            projectId: d.projectId,
            locationId: d.locationId,
            channel: primaryCh,
            engine: targetEngine,
          });
          historyRows.push(h);
          insertedRanks.push(r);
        }
      }
    }

    return NextResponse.json(
      {
        keywords: inserted.map((k) => ({
          ...k,
          channels,
          projectName: proj.name,
          projectDomain: proj.domain,
        })),
        rankings: insertedRanks,
        historyRows,
        checkDate,
      },
      { status: 201 }
    );
  }

  // add_keyword
  const channels = normalizeRankingChannels(d.channels, [d.channel]);
  const primaryCh = channels.includes(d.channel) ? d.channel : channels[0];
  const seedEngine = isValidChannelEngine(primaryCh, d.engine)
    ? d.engine
    : getDefaultEngineForChannel(primaryCh);
  const checkDate = d.checkDate ?? todayStr;
  const [created] = await db
    .insert(projectKeywords)
    .values({
      projectId: d.projectId,
      keyword: d.keyword,
      targetUrl: d.targetUrl,
      country: d.country,
      channels,
      currentPos: d.currentPos ?? null,
      bestPos: d.currentPos ?? null,
      priority: d.priority,
      lastCheckedAt: d.currentPos ? new Date() : null,
    })
    .returning();

  let createdRank = null;
  let createdHistory = null;
  if (d.currentPos !== null && d.currentPos !== undefined) {
    createdHistory = await upsertHistoryCell({
      keywordId: created.id,
      projectId: d.projectId,
      locationId: d.locationId,
      channel: primaryCh,
      engine: seedEngine,
      checkDate,
      pos: d.currentPos,
    });
    createdRank = await syncSlotSummaryFromHistory({
      keywordId: created.id,
      projectId: d.projectId,
      locationId: d.locationId,
      channel: primaryCh,
      engine: seedEngine,
    });
  }

  return NextResponse.json(
    {
      keyword: {
        ...created,
        channels,
        projectName: proj.name,
        projectDomain: proj.domain,
      },
      ranking: createdRank,
      historyRow: createdHistory,
      checkDate: createdHistory ? checkDate : null,
    },
    { status: 201 }
  );
}

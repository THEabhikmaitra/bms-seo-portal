import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  keywordRankings,
  projectKeywords,
  projectLocations,
  projects,
} from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import {
  computeNextRankTransition,
  isValidChannelEngine,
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
    channel: channelEnum.default("seo"),
    engine: z.string().trim().min(1).max(32).default("google"),
    locationId: z.coerce.number().int().positive().nullable().default(null),
    priority: z.enum(["High", "Normal"]).default("Normal"),
  }),
  z.object({
    action: z.literal("bulk_keywords"),
    projectId: z.coerce.number().int().positive(),
    rawLines: z.string().min(1).max(20000),
    country: z.string().trim().min(1).max(24).default("US"),
  }),
  z.object({
    action: z.literal("update_keyword"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
    gscClicks: z.coerce.number().int().min(0).optional(),
    gscImpressions: z.coerce.number().int().min(0).optional(),
    priority: z.enum(["High", "Normal"]).optional(),
    targetUrl: z.string().trim().min(1).max(500).optional(),
    country: z.string().trim().min(1).max(24).optional(),
  }),
  z.object({
    action: z.literal("delete_keyword"),
    id: z.coerce.number().int().positive(),
    projectId: z.coerce.number().int().positive(),
  }),
]);

async function checkProjectAllowed(
  userId: number,
  role: "admin" | "employee",
  strictIsolation: boolean | undefined,
  projectId: number
): Promise<boolean> {
  if (role === "admin" || !strictIsolation) return true;
  const assigned = await getAssignedProjectIdsForUser(userId);
  return assigned.includes(projectId);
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
    const allowed = await checkProjectAllowed(
      auth.user.id,
      auth.user.role,
      true,
      requestedPid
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

  const rl = consumeRateLimit(`rankings-kw:${auth.user.id}`, 80, 60_000);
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
  const allowed = await checkProjectAllowed(
    auth.user.id,
    auth.user.role,
    auth.user.permissions?.strictProjectIsolation,
    d.projectId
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
        return NextResponse.json(
          { error: "Location not found" },
          { status: 404 }
        );
      }
    }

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

    const nextCitedUrl =
      d.citedUrl !== undefined
        ? d.citedUrl?.trim() || null
        : existing?.citedUrl ?? null;

    let rankingRow;
    if (existing) {
      const [upd] = await db
        .update(keywordRankings)
        .set({
          currentPos: nextState.currentPos,
          previousPos: nextState.previousPos,
          bestPos: nextState.bestPos,
          cited: nextState.cited,
          citedUrl: nextCitedUrl,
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
          keywordId: d.keywordId,
          projectId: d.projectId,
          locationId: d.locationId,
          channel: d.channel,
          engine: d.engine,
          currentPos: nextState.currentPos,
          previousPos: nextState.previousPos,
          bestPos: nextState.bestPos,
          cited: nextState.cited,
          citedUrl: nextCitedUrl,
          checkedAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();
      rankingRow = ins;
    }

    // Sync primary Global Google SEO position to project_keywords for Manage/Overview alerts
    if (d.locationId === null && d.channel === "seo" && d.engine === "google") {
      await db
        .update(projectKeywords)
        .set({
          currentPos: nextState.currentPos,
          previousPos: nextState.previousPos,
          bestPos: nextState.bestPos,
          lastCheckedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(projectKeywords.id, d.keywordId));
    }

    return NextResponse.json({ ranking: rankingRow });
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

    const [updated] = await db
      .update(projectKeywords)
      .set({
        currentPos: nextPos,
        previousPos: prevPos,
        bestPos: nextBest,
        gscClicks: d.gscClicks ?? cur.gscClicks,
        gscImpressions: d.gscImpressions ?? cur.gscImpressions,
        priority: d.priority ?? cur.priority,
        targetUrl: d.targetUrl ?? cur.targetUrl,
        country: d.country ?? cur.country,
        lastCheckedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(projectKeywords.id, d.id))
      .returning();

    return NextResponse.json({
      keyword: {
        ...updated,
        projectName: proj.name,
        projectDomain: proj.domain,
      },
    });
  }

  if (d.action === "bulk_keywords") {
    const defaultUrl = `https://${proj.domain}/`;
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

    const seedRanks = inserted
      .filter((k) => k.currentPos !== null)
      .map((k) => ({
        keywordId: k.id,
        projectId: d.projectId,
        locationId: null,
        channel: "seo",
        engine: "google",
        currentPos: k.currentPos,
        bestPos: k.bestPos,
        cited: false,
        checkedAt: new Date(),
      }));

    const insertedRanks =
      seedRanks.length > 0
        ? await db.insert(keywordRankings).values(seedRanks).returning()
        : [];

    return NextResponse.json(
      {
        keywords: inserted.map((k) => ({
          ...k,
          projectName: proj.name,
          projectDomain: proj.domain,
        })),
        rankings: insertedRanks,
      },
      { status: 201 }
    );
  }

  // add_keyword
  const [created] = await db
    .insert(projectKeywords)
    .values({
      projectId: d.projectId,
      keyword: d.keyword,
      targetUrl: d.targetUrl,
      country: d.country,
      currentPos: d.currentPos ?? null,
      bestPos: d.currentPos ?? null,
      priority: d.priority,
      lastCheckedAt: d.currentPos ? new Date() : null,
    })
    .returning();

  let createdRank = null;
  if (
    d.currentPos !== null &&
    d.currentPos !== undefined &&
    isValidChannelEngine(d.channel, d.engine)
  ) {
    const [r] = await db
      .insert(keywordRankings)
      .values({
        keywordId: created.id,
        projectId: d.projectId,
        locationId: d.locationId,
        channel: d.channel,
        engine: d.engine,
        currentPos: d.currentPos,
        bestPos: d.currentPos,
        cited: false,
        checkedAt: new Date(),
      })
      .returning();
    createdRank = r;
  }

  return NextResponse.json(
    {
      keyword: {
        ...created,
        projectName: proj.name,
        projectDomain: proj.domain,
      },
      ranking: createdRank,
    },
    { status: 201 }
  );
}

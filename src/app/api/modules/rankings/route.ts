import { NextResponse } from "next/server";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { projectKeywords, projectProfiles, projects } from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { parseProjectTags } from "@/lib/project-tags";
import { consumeRateLimit, rateLimitResponse } from "@/lib/rate-limit";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";

export const dynamic = "force-dynamic";

const rankingsActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_keyword"),
    projectId: z.coerce.number().int().positive(),
    keyword: z.string().trim().min(1).max(200),
    targetUrl: z.string().trim().min(1).max(500).default("/"),
    country: z.string().trim().min(1).max(24).default("US"),
    currentPos: z.coerce.number().int().min(1).max(200).nullable().optional(),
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

  await ensureModulesReady();
  const { searchParams } = new URL(request.url);
  const requestedPid = Number(searchParams.get("projectId"));

  let allowedIds: number[] | null = null;
  if (
    auth.user.role === "employee" &&
    auth.user.permissions?.strictProjectIsolation
  ) {
    allowedIds = await getAssignedProjectIdsForUser(auth.user.id);
    if (allowedIds.length === 0) {
      return NextResponse.json({ projects: [], keywords: [] });
    }
  }

  if (
    Number.isInteger(requestedPid) &&
    requestedPid > 0 &&
    allowedIds &&
    !allowedIds.includes(requestedPid)
  ) {
    return NextResponse.json(
      { error: "Forbidden project access" },
      { status: 403 }
    );
  }

  const filterPid =
    Number.isInteger(requestedPid) && requestedPid > 0 ? requestedPid : null;

  const [projectRows, profileRows, kwAgg, kwRows] = await Promise.all([
    allowedIds
      ? db
          .select({
            id: projects.id,
            name: projects.name,
            domain: projects.domain,
            faviconData: projects.faviconData,
            groupName: projects.groupName,
            tags: projects.tags,
          })
          .from(projects)
          .where(inArray(projects.id, allowedIds))
          .orderBy(asc(projects.name))
      : db
          .select({
            id: projects.id,
            name: projects.name,
            domain: projects.domain,
            faviconData: projects.faviconData,
            groupName: projects.groupName,
            tags: projects.tags,
          })
          .from(projects)
          .orderBy(asc(projects.name)),
    db
      .select({
        projectId: projectProfiles.projectId,
        country: projectProfiles.country,
      })
      .from(projectProfiles),
    db
      .select({
        projectId: projectKeywords.projectId,
        kwCount: sql<number>`COUNT(*)::int`,
        top10Count: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.currentPos} IS NOT NULL AND ${projectKeywords.currentPos} <= 10)::int`,
        droppedCount: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.previousPos} IS NOT NULL AND ${projectKeywords.currentPos} > ${projectKeywords.previousPos} + 5)::int`,
      })
      .from(projectKeywords)
      .groupBy(projectKeywords.projectId),
    db
      .select({
        id: projectKeywords.id,
        projectId: projectKeywords.projectId,
        keyword: projectKeywords.keyword,
        targetUrl: projectKeywords.targetUrl,
        country: projectKeywords.country,
        currentPos: projectKeywords.currentPos,
        previousPos: projectKeywords.previousPos,
        bestPos: projectKeywords.bestPos,
        gscClicks: projectKeywords.gscClicks,
        gscImpressions: projectKeywords.gscImpressions,
        priority: projectKeywords.priority,
        lastCheckedAt: projectKeywords.lastCheckedAt,
      })
      .from(projectKeywords)
      .where(
        filterPid
          ? eq(projectKeywords.projectId, filterPid)
          : allowedIds
          ? inArray(projectKeywords.projectId, allowedIds)
          : undefined
      )
      .orderBy(
        sql`${projectKeywords.currentPos} ASC NULLS LAST`,
        desc(projectKeywords.id)
      )
      .limit(1000),
  ]);

  const countryMap = new Map(profileRows.map((p) => [p.projectId, p.country]));
  const aggMap = new Map(kwAgg.map((a) => [a.projectId, a]));
  const projMap = new Map(projectRows.map((p) => [p.id, p]));

  return NextResponse.json({
    projects: projectRows.map((p) => {
      const a = aggMap.get(p.id);
      return {
        id: p.id,
        name: p.name,
        domain: p.domain,
        faviconData: p.faviconData,
        groupName: p.groupName ?? null,
        tags: parseProjectTags(p.tags),
        country: countryMap.get(p.id) ?? "US",
        kwCount: a?.kwCount ?? 0,
        top10Count: a?.top10Count ?? 0,
        droppedCount: a?.droppedCount ?? 0,
      };
    }),
    keywords: kwRows.map((k) => {
      const p = projMap.get(k.projectId);
      return {
        ...k,
        projectName: p?.name ?? `#${k.projectId}`,
        projectDomain: p?.domain ?? "",
      };
    }),
  });
}

export async function POST(request: Request) {
  const auth = await requireModuleApi("canViewManage");
  if (auth.error) return auth.error;

  const rl = consumeRateLimit(`rankings-kw:${auth.user.id}`, 60, 60_000);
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
      { error: "Invalid keyword input" },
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

    return NextResponse.json(
      {
        keywords: inserted.map((k) => ({
          ...k,
          projectName: proj.name,
          projectDomain: proj.domain,
        })),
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

  return NextResponse.json(
    {
      keyword: {
        ...created,
        projectName: proj.name,
        projectDomain: proj.domain,
      },
    },
    { status: 201 }
  );
}

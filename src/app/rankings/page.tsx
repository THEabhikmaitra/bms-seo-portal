import { asc, desc, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { projectKeywords, projectProfiles, projects } from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { parseProjectTags } from "@/lib/project-tags";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import {
  type RankingKeywordRow,
  type RankingProjectRow,
  RankingsWorkspace,
} from "@/components/RankingsWorkspace";

export const dynamic = "force-dynamic";

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const user = await requireModuleSession("canViewManage");
  await ensureModulesReady();

  const sp = await searchParams;
  const reqPid = Number(sp?.projectId);

  let allowedIds: number[] | null = null;
  if (user.role === "employee" && user.permissions?.strictProjectIsolation) {
    allowedIds = await getAssignedProjectIdsForUser(user.id);
  }

  const [projectRows, profileRows, kwAgg, kwRows] = await Promise.all([
    allowedIds && allowedIds.length === 0
      ? Promise.resolve([])
      : allowedIds
      ? db
          .select({
            id: projects.id,
            name: projects.name,
            domain: projects.domain,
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
    allowedIds && allowedIds.length === 0
      ? Promise.resolve([])
      : db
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
          })
          .from(projectKeywords)
          .where(
            allowedIds ? inArray(projectKeywords.projectId, allowedIds) : undefined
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

  const initialProjects: RankingProjectRow[] = projectRows.map((p) => {
    const a = aggMap.get(p.id);
    return {
      id: p.id,
      name: p.name,
      domain: p.domain,
      groupName: p.groupName ?? null,
      tags: parseProjectTags(p.tags),
      country: countryMap.get(p.id) ?? "US",
      kwCount: a?.kwCount ?? 0,
      top10Count: a?.top10Count ?? 0,
      droppedCount: a?.droppedCount ?? 0,
    };
  });

  const initialKeywords: RankingKeywordRow[] = kwRows.map((k) => {
    const p = projMap.get(k.projectId);
    return {
      ...k,
      projectName: p?.name ?? `#${k.projectId}`,
      projectDomain: p?.domain ?? "",
    };
  });

  const validInitialPid =
    Number.isInteger(reqPid) &&
    reqPid > 0 &&
    initialProjects.some((p) => p.id === reqPid)
      ? reqPid
      : 0;

  return (
    <RankingsWorkspace
      user={user}
      initialProjects={initialProjects}
      initialKeywords={initialKeywords}
      initialProjectId={validInitialPid}
    />
  );
}

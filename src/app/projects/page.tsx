import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinks,
  projectKeywords,
  projectProfiles,
  projects,
  users,
} from "@/db/schema";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { parseProjectTags } from "@/lib/project-tags";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import {
  ManageWorkspace,
  type ManageProjectSummary,
} from "@/components/ManageWorkspace";

export const dynamic = "force-dynamic";

export default async function ProjectsPage({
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

  const [projectRows, profileRows, linkAgg, kwAgg, staffRows] = await Promise.all([
    allowedIds && allowedIds.length === 0
      ? Promise.resolve([])
      : allowedIds
      ? db
          .select()
          .from(projects)
          .where(inArray(projects.id, allowedIds))
          .orderBy(asc(projects.name))
      : db.select().from(projects).orderBy(asc(projects.name)),
    db.select().from(projectProfiles),
    db
      .select({
        projectId: backlinks.projectId,
        totalLinks: sql<number>`COUNT(*)::int`,
        brokenLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} IN ('broken','lost'))::int`,
        lastLinkDate: sql<string | null>`MAX(${backlinks.publishDate})::text`,
      })
      .from(backlinks)
      .groupBy(backlinks.projectId),
    db
      .select({
        projectId: projectKeywords.projectId,
        totalKws: sql<number>`COUNT(*)::int`,
        droppedKws: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.previousPos} IS NOT NULL AND ${projectKeywords.currentPos} > ${projectKeywords.previousPos} + 5)::int`,
      })
      .from(projectKeywords)
      .groupBy(projectKeywords.projectId),
    db
      .select({
        id: users.id,
        displayName: users.displayName,
        role: users.role,
      })
      .from(users)
      .where(eq(users.isActive, true))
      .orderBy(asc(users.displayName)),
  ]);

  const profMap = new Map(profileRows.map((p) => [p.projectId, p]));
  const linkMap = new Map(linkAgg.map((l) => [l.projectId, l]));
  const kwMap = new Map(kwAgg.map((k) => [k.projectId, k]));

  const initialProjects: ManageProjectSummary[] = projectRows.map((p) => {
    const prof = profMap.get(p.id);
    const lStats = linkMap.get(p.id);
    const kStats = kwMap.get(p.id);
    const broken = lStats?.brokenLinks ?? 0;
    const drops = kStats?.droppedKws ?? 0;
    const totalLinks = lStats?.totalLinks ?? 0;
    return {
      id: p.id,
      name: p.name,
      domain: p.domain,
      isActive: p.isActive,
      reportToken: p.reportToken,
      groupName: p.groupName ?? null,
      tags: parseProjectTags(p.tags),
      tier: prof?.tier ?? "B",
      country: prof?.country ?? "US",
      niche: prof?.niche ?? "",
      leadUserId: prof?.leadUserId ?? null,
      totalLinks,
      brokenLinks: broken,
      lastLinkDate: lStats?.lastLinkDate ?? null,
      totalKeywords: kStats?.totalKws ?? 0,
      droppedKeywords: drops,
      hasAlert: broken > 0 || drops > 0 || totalLinks === 0,
    };
  });

  return (
    <ManageWorkspace
      user={user}
      initialProjects={initialProjects}
      staff={staffRows}
      initialProjectId={
        Number.isInteger(reqPid) && reqPid > 0 ? reqPid : undefined
      }
    />
  );
}

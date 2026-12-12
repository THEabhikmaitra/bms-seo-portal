import { asc, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinks,
  contentItems,
  projectKeywords,
  projectProfiles,
  projects,
  users,
} from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import { getMonthBounds, getTodayDateString, parseDateParts } from "@/lib/dates";
import { ensureModulesReady } from "@/lib/modules-db";
import { parseProjectTags } from "@/lib/project-tags";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";
import type { OverviewSiteRow } from "@/components/OverviewWorkspace";

export async function loadOverviewSites(user: SessionUser): Promise<{
  sites: OverviewSiteRow[];
  today: string;
}> {
  await ensureModulesReady();

  const today = getTodayDateString();
  const todayParts = parseDateParts(today)!;
  const monthBounds = getMonthBounds(todayParts.year, todayParts.month);

  let allowedIds: number[] | null = null;
  if (user.role === "employee" && user.permissions?.strictProjectIsolation) {
    allowedIds = await getAssignedProjectIdsForUser(user.id);
  }

  const [projectRows, profileRows, staffRows, linkAgg, kwAgg, contentAgg] =
    await Promise.all([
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
        .select({ id: users.id, displayName: users.displayName })
        .from(users),
      db
        .select({
          projectId: backlinks.projectId,
          linksToday: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} = ${today})::int`,
          linksMonth: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${monthBounds.start} AND ${backlinks.publishDate} <= ${monthBounds.end})::int`,
          linksTotal: sql<number>`COUNT(*)::int`,
          brokenLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.qaStatus} IN ('broken','lost'))::int`,
        })
        .from(backlinks)
        .groupBy(backlinks.projectId),
      db
        .select({
          projectId: projectKeywords.projectId,
          kwTotal: sql<number>`COUNT(*)::int`,
          kwTop10: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.currentPos} IS NOT NULL AND ${projectKeywords.currentPos} <= 10)::int`,
          kwDrops: sql<number>`COUNT(*) FILTER (WHERE ${projectKeywords.previousPos} IS NOT NULL AND ${projectKeywords.currentPos} > ${projectKeywords.previousPos} + 5)::int`,
          gscClicksTotal: sql<number>`COALESCE(SUM(${projectKeywords.gscClicks}), 0)::int`,
          gscImpressionsTotal: sql<number>`COALESCE(SUM(${projectKeywords.gscImpressions}), 0)::int`,
        })
        .from(projectKeywords)
        .groupBy(projectKeywords.projectId),
      db
        .select({
          projectId: contentItems.projectId,
          contentPending: sql<number>`COUNT(*) FILTER (WHERE ${contentItems.stage} <> 'published')::int`,
          contentPublished: sql<number>`COUNT(*) FILTER (WHERE ${contentItems.stage} = 'published')::int`,
        })
        .from(contentItems)
        .groupBy(contentItems.projectId),
    ]);

  const profMap = new Map(profileRows.map((p) => [p.projectId, p]));
  const staffMap = new Map(staffRows.map((s) => [s.id, s.displayName]));
  const linkMap = new Map(linkAgg.map((l) => [l.projectId, l]));
  const kwMap = new Map(kwAgg.map((k) => [k.projectId, k]));
  const contentMap = new Map(contentAgg.map((c) => [c.projectId, c]));

  const sites: OverviewSiteRow[] = projectRows.map((p) => {
    const prof = profMap.get(p.id);
    const l = linkMap.get(p.id);
    const k = kwMap.get(p.id);
    const c = contentMap.get(p.id);

    const checklist = prof?.checklist ?? {
      gsc: false,
      ga4: false,
      sitemap: false,
      meta: false,
      schema: false,
    };
    const setupKeys = Object.keys(checklist);
    const setupDone = setupKeys.filter((key) => checklist[key]).length;
    const setupTotal = setupKeys.length || 5;

    const linksTotal = l?.linksTotal ?? 0;
    const brokenLinks = l?.brokenLinks ?? 0;
    const kwDrops = k?.kwDrops ?? 0;

    return {
      id: p.id,
      name: p.name,
      domain: p.domain,
      groupName: p.groupName ?? null,
      tags: parseProjectTags(p.tags),
      tier: prof?.tier ?? "B",
      country: prof?.country ?? "US",
      niche: prof?.niche ?? "",
      monthlyLinksQuota: prof?.monthlyLinksQuota ?? 20,
      monthlyArticlesQuota: prof?.monthlyArticlesQuota ?? 4,
      status: (p.status as "active" | "paused" | "archived") || (p.isActive ? "active" : "archived"),
      leadName: prof?.leadUserId
        ? staffMap.get(prof.leadUserId) ?? "Unassigned"
        : "Unassigned",
      reportToken: p.reportToken,
      linksToday: l?.linksToday ?? 0,
      linksMonth: l?.linksMonth ?? 0,
      linksTotal,
      brokenLinks,
      kwTotal: k?.kwTotal ?? 0,
      kwTop10: k?.kwTop10 ?? 0,
      kwDrops,
      gscClicks: k?.gscClicksTotal ?? 0,
      gscImpressions: k?.gscImpressionsTotal ?? 0,
      contentPending: c?.contentPending ?? 0,
      contentPublished: c?.contentPublished ?? 0,
      setupDone,
      setupTotal,
      needsAction: brokenLinks > 0 || kwDrops > 0 || linksTotal === 0,
    };
  });

  return { sites, today };
}

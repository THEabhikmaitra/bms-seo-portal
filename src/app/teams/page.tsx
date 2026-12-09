import { and, asc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinks,
  contentItems,
  permissionGroups,
  projectAssignments,
  projectProfiles,
  projects,
  targets,
  users,
} from "@/db/schema";
import {
  countWorkingDaysMonFri,
  getMonthBounds,
  getTodayDateString,
  getWeekBoundsMonSun,
  parseDateParts,
} from "@/lib/dates";
import { requireModuleSession } from "@/lib/module-guard";
import { ensureModulesReady } from "@/lib/modules-db";
import { resolveScopedTargetRules } from "@/lib/targets-rules";
import {
  type TeamMemberRow,
  TeamsWorkspace,
} from "@/components/TeamsWorkspace";

export const dynamic = "force-dynamic";

export default async function TeamsPage() {
  const user = await requireModuleSession("canViewManage");
  await ensureModulesReady();

  const canSeeAll =
    user.role === "admin" || user.permissions?.rankingScope === "full";

  const today = getTodayDateString();
  const parts = parseDateParts(today)!;
  const weekBounds = getWeekBoundsMonSun(today);
  const monthBounds = getMonthBounds(parts.year, parts.month);
  const workingDays = {
    today: 1,
    week: 5,
    month: countWorkingDaysMonFri(monthBounds.start, monthBounds.end),
  };
  const scanStart =
    weekBounds.start < monthBounds.start ? weekBounds.start : monthBounds.start;
  const scanEnd =
    weekBounds.end > monthBounds.end ? weekBounds.end : monthBounds.end;

  const [
    userRows,
    groupRows,
    targetRows,
    linkAgg,
    contentAgg,
    assignRows,
    leadRows,
    projectRows,
  ] = await Promise.all([
    db
      .select({
        id: users.id,
        username: users.username,
        displayName: users.displayName,
        role: users.role,
        groupId: users.groupId,
        avatarData: users.avatarData,
      })
      .from(users)
      .where(
        canSeeAll
          ? eq(users.isActive, true)
          : eq(users.id, user.id)
      )
      .orderBy(asc(users.displayName)),
    db
      .select({ id: permissionGroups.id, name: permissionGroups.name })
      .from(permissionGroups),
    db.select().from(targets),
    db
      .select({
        employeeId: backlinks.employeeId,
        linksToday: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} = ${today})::int`,
        linksWeek: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${weekBounds.start} AND ${backlinks.publishDate} <= ${weekBounds.end})::int`,
        linksMonth: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.publishDate} >= ${monthBounds.start} AND ${backlinks.publishDate} <= ${monthBounds.end})::int`,
        liveLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.httpStatus} >= 200 AND ${backlinks.httpStatus} < 300)::int`,
        deadLinks: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.httpStatus} >= 400 OR ${backlinks.httpStatus} = 0)::int`,
        uniqueDomains: sql<number>`COUNT(DISTINCT ${backlinks.backlinkDomain})::int`,
      })
      .from(backlinks)
      .where(
        and(
          gte(backlinks.publishDate, scanStart),
          lte(backlinks.publishDate, scanEnd)
        )
      )
      .groupBy(backlinks.employeeId),
    db
      .select({
        authorUserId: contentItems.authorUserId,
        contentOpen: sql<number>`COUNT(*) FILTER (WHERE ${contentItems.stage} <> 'published')::int`,
        contentPublished: sql<number>`COUNT(*) FILTER (WHERE ${contentItems.stage} = 'published')::int`,
      })
      .from(contentItems)
      .groupBy(contentItems.authorUserId),
    db
      .select({
        userId: projectAssignments.userId,
        projectId: projectAssignments.projectId,
      })
      .from(projectAssignments),
    db
      .select({
        leadUserId: projectProfiles.leadUserId,
        projectId: projectProfiles.projectId,
      })
      .from(projectProfiles),
    db
      .select({
        id: projects.id,
        name: projects.name,
        domain: projects.domain,
      })
      .from(projects),
  ]);

  const groupMap = new Map(groupRows.map((g) => [g.id, g.name]));
  const linkMap = new Map(linkAgg.map((l) => [l.employeeId, l]));
  const contentMap = new Map(
    contentAgg
      .filter((c) => c.authorUserId !== null)
      .map((c) => [c.authorUserId!, c])
  );
  const projMap = new Map(projectRows.map((p) => [p.id, p]));

  const members: TeamMemberRow[] = userRows.map((u) => {
    const l = linkMap.get(u.id);
    const c = contentMap.get(u.id);
    const { dailyTarget } = resolveScopedTargetRules(targetRows, {
      employeeId: u.id,
    });

    const leadProjIds = new Set(
      leadRows.filter((r) => r.leadUserId === u.id).map((r) => r.projectId)
    );
    const assignedProjIds = new Set(
      assignRows.filter((a) => a.userId === u.id).map((a) => a.projectId)
    );
    const unionIds = Array.from(new Set([...leadProjIds, ...assignedProjIds]));
    const userProjects = unionIds
      .map((pid) => {
        const p = projMap.get(pid);
        if (!p) return null;
        return {
          id: p.id,
          name: p.name,
          domain: p.domain,
          isLead: leadProjIds.has(pid),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => Number(b.isLead) - Number(a.isLead) || a.name.localeCompare(b.name));

    return {
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      role: u.role,
      groupName: u.groupId ? groupMap.get(u.groupId) ?? "Default" : "Default",
      avatarData: u.avatarData,
      leadingSitesCount: leadProjIds.size,
      assignedSitesCount: assignedProjIds.size,
      dailyTarget,
      linksToday: l?.linksToday ?? 0,
      linksWeek: l?.linksWeek ?? 0,
      linksMonth: l?.linksMonth ?? 0,
      liveLinks: l?.liveLinks ?? 0,
      deadLinks: l?.deadLinks ?? 0,
      uniqueDomains: l?.uniqueDomains ?? 0,
      contentOpen: c?.contentOpen ?? 0,
      contentPublished: c?.contentPublished ?? 0,
      projects: userProjects,
    };
  });

  return (
    <TeamsWorkspace
      user={user}
      members={members}
      workingDays={workingDays}
      isAdmin={user.role === "admin"}
    />
  );
}

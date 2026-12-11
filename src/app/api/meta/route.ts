import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { and, asc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  domainBacklinkTypes,
  domainMetadata,
  projectAssignments,
  projectProfiles,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { getRecentDomainCooldownsForProjects } from "@/lib/backlink-sync";
import { getTodayDateString } from "@/lib/dates";
import { ensureHttpWorkerStarted } from "@/lib/http-checker";
import { toDomainIconSrc, toProjectIconSrc } from "@/lib/icon-url";
import { ensureModulesReady } from "@/lib/modules-db";
import { parseProjectTags } from "@/lib/project-tags";
import { ADMIN_FULL_PERMISSIONS } from "@/lib/rbac";
import { getMaintenanceMessage } from "@/lib/updater";

export async function GET(request: Request) {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  ensureHttpWorkerStarted();
  await ensureModulesReady();

  const perms = auth.user.permissions ?? ADMIN_FULL_PERMISSIONS;
  const scopeDomainsOnly = auth.user.role === "employee" && perms.scopeDomainHints;
  const strictProjectsOnly = auth.user.role === "employee" && perms.strictProjectIsolation;

  const [
    allProjectsRows,
    assignedCounts,
    myAssignments,
    typeRows,
    employeeRows,
    domainRows,
    domainMetaRows,
    domainJoinRows,
    observedDomainTypes,
    alertsCountRows,
  ] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        domain: projects.domain,
        siteName: projects.siteName,
        faviconData: projects.faviconData,
        metaFetchedAt: projects.metaFetchedAt,
        groupName: projects.groupName,
        tags: projects.tags,
        status: projects.status,
        isActive: projects.isActive,
      })
      .from(projects)
      .orderBy(asc(projects.name)),
    db
      .select({
        projectId: projectAssignments.projectId,
        cnt: sql<number>`COUNT(*)::int`,
      })
      .from(projectAssignments)
      .groupBy(projectAssignments.projectId),
    db
      .select({ projectId: projectAssignments.projectId })
      .from(projectAssignments)
      .where(eq(projectAssignments.userId, auth.user.id)),
    db
      .select({
        id: backlinkTypes.id,
        name: backlinkTypes.name,
        color: backlinkTypes.color,
        isActive: backlinkTypes.isActive,
      })
      .from(backlinkTypes)
      .where(eq(backlinkTypes.isActive, true))
      .orderBy(asc(backlinkTypes.name)),
    auth.user.role === "admin"
      ? db
          .select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            role: users.role,
            isActive: users.isActive,
          })
          .from(users)
          .orderBy(asc(users.displayName))
      : Promise.resolve([
          {
            id: auth.user.id,
            username: auth.user.username,
            displayName: auth.user.displayName,
            role: auth.user.role,
            isActive: true,
          },
        ]),
    db
      .selectDistinct({ domain: backlinks.backlinkDomain })
      .from(backlinks)
      .where(
        auth.user.role === "employee"
          ? eq(backlinks.employeeId, auth.user.id)
          : undefined
      )
      .orderBy(asc(backlinks.backlinkDomain))
      .limit(500),
    db
      .select({
        domain: domainMetadata.domain,
        backlinkTypeId: domainMetadata.backlinkTypeId,
        siteName: domainMetadata.siteName,
        faviconData: domainMetadata.faviconData,
      })
      .from(domainMetadata)
      .orderBy(asc(domainMetadata.domain))
      .limit(1000),
    db
      .select({
        domain: domainBacklinkTypes.domain,
        backlinkTypeId: domainBacklinkTypes.backlinkTypeId,
      })
      .from(domainBacklinkTypes)
      .limit(2000),
    db
      .selectDistinct({
        domain: backlinks.backlinkDomain,
        backlinkTypeId: backlinkLinkTypes.backlinkTypeId,
      })
      .from(backlinks)
      .innerJoin(
        backlinkLinkTypes,
        eq(backlinks.id, backlinkLinkTypes.backlinkId)
      )
      .limit(2000),
    db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(backlinks)
      .where(
        and(
          inArray(backlinks.qaStatus, [
            "lost",
            "broken",
            "link_missing",
            "noindex",
            "robots_blocked",
            "canonical_mismatch",
          ]),
          eq(backlinks.alertDismissed, false),
          auth.user.role === "employee"
            ? eq(backlinks.employeeId, auth.user.id)
            : undefined
        )
      ),
  ]);

  const hasAssignmentsSet = new Set<number>();
  for (const r of assignedCounts) {
    if (r.cnt > 0) hasAssignmentsSet.add(r.projectId);
  }
  const allActiveProjects = allProjectsRows.filter((p) => p.isActive);
  const myAssignedSet = new Set<number>(myAssignments.map((a) => a.projectId));

  const visibleProjects =
    auth.user.role === "admin"
      ? allActiveProjects
      : strictProjectsOnly
      ? allActiveProjects.filter((p) => myAssignedSet.has(p.id))
      : allActiveProjects.filter(
          (p) => !hasAssignmentsSet.has(p.id) || myAssignedSet.has(p.id)
        );

  const visibleProjectIds = visibleProjects.map((p) => p.id);
  const todayStr = getTodayDateString();
  const monthStartYmd = `${todayStr.slice(0, 7)}-01`;
  const cooldownDate = new Date();
  cooldownDate.setUTCDate(cooldownDate.getUTCDate() - 90);
  const minCooldownYmd = cooldownDate.toISOString().slice(0, 10);

  const [targetRows, profileQuotaRows, monthLinkCountRows, domainCooldowns] =
    visibleProjectIds.length > 0
      ? await Promise.all([
          db
            .select({
              id: targetLinks.id,
              projectId: targetLinks.projectId,
              url: targetLinks.url,
              label: targetLinks.label,
            })
            .from(targetLinks)
            .where(
              and(
                eq(targetLinks.isActive, true),
                inArray(targetLinks.projectId, visibleProjectIds)
              )
            )
            .orderBy(asc(targetLinks.url)),
          db
            .select({
              projectId: projectProfiles.projectId,
              monthlyLinksQuota: projectProfiles.monthlyLinksQuota,
            })
            .from(projectProfiles)
            .where(inArray(projectProfiles.projectId, visibleProjectIds)),
          db
            .select({
              projectId: backlinks.projectId,
              cnt: sql<number>`COUNT(*)::int`,
            })
            .from(backlinks)
            .where(
              and(
                inArray(backlinks.projectId, visibleProjectIds),
                gte(backlinks.publishDate, monthStartYmd)
              )
            )
            .groupBy(backlinks.projectId),
          getRecentDomainCooldownsForProjects(visibleProjectIds, minCooldownYmd),
        ])
      : [[], [], [], []];

  const quotaByProj = new Map<number, number>();
  for (const qp of profileQuotaRows) {
    quotaByProj.set(qp.projectId, Math.max(1, qp.monthlyLinksQuota || 20));
  }
  const monthDoneByProj = new Map<number, number>();
  for (const mc of monthLinkCountRows) {
    monthDoneByProj.set(mc.projectId, mc.cnt);
  }
  let nextQuotaProjectId: number | null = null;
  let lowestRatio = Infinity;
  for (const p of visibleProjects) {
    const qVal = quotaByProj.get(p.id) ?? 20;
    const doneVal = monthDoneByProj.get(p.id) ?? 0;
    if (doneVal >= qVal) continue;
    const ratio = doneVal / qVal;
    if (ratio < lowestRatio) {
      lowestRatio = ratio;
      nextQuotaProjectId = p.id;
    }
  }

  const domainTypeMap = new Map<
    string,
    {
      domain: string;
      backlinkTypeId: number | null;
      typeIds: number[];
      siteName: string | null;
      faviconData: string | null;
    }
  >();

  const ensureEntry = (dom: string) => {
    let e = domainTypeMap.get(dom);
    if (!e) {
      e = {
        domain: dom,
        backlinkTypeId: null,
        typeIds: [],
        siteName: null,
        faviconData: null,
      };
      domainTypeMap.set(dom, e);
    }
    return e;
  };

  const scopedDomainSet = scopeDomainsOnly
    ? new Set(domainRows.map((d) => d.domain))
    : null;

  for (const dm of domainMetaRows) {
    if (scopedDomainSet && !scopedDomainSet.has(dm.domain)) continue;
    const e = ensureEntry(dm.domain);
    e.backlinkTypeId = dm.backlinkTypeId;
    e.siteName = dm.siteName;
    e.faviconData = toDomainIconSrc(dm.domain, dm.faviconData);
    if (dm.backlinkTypeId && !e.typeIds.includes(dm.backlinkTypeId)) {
      e.typeIds.push(dm.backlinkTypeId);
    }
  }

  for (const dj of domainJoinRows) {
    if (scopedDomainSet && !scopedDomainSet.has(dj.domain)) continue;
    const e = ensureEntry(dj.domain);
    if (!e.typeIds.includes(dj.backlinkTypeId)) {
      e.typeIds.push(dj.backlinkTypeId);
    }
    if (!e.backlinkTypeId) e.backlinkTypeId = dj.backlinkTypeId;
  }

  for (const obs of observedDomainTypes) {
    if (scopedDomainSet && !scopedDomainSet.has(obs.domain)) continue;
    const e = ensureEntry(obs.domain);
    if (!e.typeIds.includes(obs.backlinkTypeId)) {
      e.typeIds.push(obs.backlinkTypeId);
    }
    if (!e.backlinkTypeId) e.backlinkTypeId = obs.backlinkTypeId;
  }

  const allDomains = scopeDomainsOnly
    ? Array.from(scopedDomainSet ?? []).sort()
    : Array.from(
        new Set([
          ...domainRows.map((d) => d.domain),
          ...domainMetaRows.map((d) => d.domain),
        ])
      ).sort();

  const mapProj = (p: (typeof allProjectsRows)[number]) => ({
    id: p.id,
    name: p.name,
    domain: p.domain,
    siteName: p.siteName,
    faviconData: toProjectIconSrc(p.id, p.faviconData, p.metaFetchedAt),
    groupName: p.groupName ?? null,
    tags: parseProjectTags(p.tags),
    status: (p.status as "active" | "paused" | "archived") || (p.isActive ? "active" : "archived"),
    isActive: p.isActive,
  });

  const projectsPayload = visibleProjects.map(mapProj);
  const managedProjectsPayload =
    auth.user.role === "admin" ? allProjectsRows.map(mapProj) : undefined;

  const payloadJson = JSON.stringify({
    today: getTodayDateString(),
    projects: projectsPayload,
    ...(managedProjectsPayload ? { managedProjects: managedProjectsPayload } : {}),
    backlinkTypes: typeRows,
    targetLinks: targetRows,
    employees: employeeRows,
    domains: allDomains,
    domainMappings: Array.from(domainTypeMap.values()),
    nextQuotaProjectId,
    domainCooldowns,
    alertsCount: alertsCountRows[0]?.cnt ?? 0,
    permissions: perms,
    maintenanceMessage: getMaintenanceMessage(),
  });

  const etag = `"${crypto.createHash("sha256").update(payloadJson).digest("hex")}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "private, no-cache",
      },
    });
  }

  return new NextResponse(payloadJson, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ETag: etag,
      "Cache-Control": "private, no-cache",
    },
  });
}

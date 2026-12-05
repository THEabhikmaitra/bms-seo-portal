import { NextResponse } from "next/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkTypes,
  backlinks,
  domainMetadata,
  projectAssignments,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { getTodayDateString } from "@/lib/dates";
import { ensureHttpWorkerStarted } from "@/lib/http-checker";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  ensureHttpWorkerStarted();

  const [
    allActiveProjects,
    assignedCounts,
    myAssignments,
    typeRows,
    employeeRows,
    domainRows,
    domainMetaRows,
    observedDomainTypes,
  ] = await Promise.all([
    db
      .select({
        id: projects.id,
        name: projects.name,
        domain: projects.domain,
        siteName: projects.siteName,
        faviconData: projects.faviconData,
        isActive: projects.isActive,
      })
      .from(projects)
      .where(eq(projects.isActive, true))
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
      .selectDistinct({
        domain: backlinks.backlinkDomain,
        backlinkTypeId: backlinks.backlinkTypeId,
      })
      .from(backlinks)
      .limit(1000),
  ]);

  const hasAssignmentsSet = new Set<number>();
  for (const r of assignedCounts) {
    if (r.cnt > 0) hasAssignmentsSet.add(r.projectId);
  }
  const myAssignedSet = new Set<number>(myAssignments.map((a) => a.projectId));

  const visibleProjects =
    auth.user.role === "admin"
      ? allActiveProjects
      : allActiveProjects.filter(
          (p) => !hasAssignmentsSet.has(p.id) || myAssignedSet.has(p.id)
        );

  const visibleProjectIds = visibleProjects.map((p) => p.id);
  const targetRows =
    visibleProjectIds.length > 0
      ? await db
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
          .orderBy(asc(targetLinks.url))
      : [];

  // Merge explicit domain_metadata mappings with observed domain->type pairs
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

  for (const dm of domainMetaRows) {
    domainTypeMap.set(dm.domain, {
      domain: dm.domain,
      backlinkTypeId: dm.backlinkTypeId,
      typeIds: dm.backlinkTypeId ? [dm.backlinkTypeId] : [],
      siteName: dm.siteName,
      faviconData: dm.faviconData,
    });
  }

  for (const obs of observedDomainTypes) {
    const entry = domainTypeMap.get(obs.domain);
    if (entry) {
      if (!entry.typeIds.includes(obs.backlinkTypeId)) {
        entry.typeIds.push(obs.backlinkTypeId);
      }
      if (!entry.backlinkTypeId) {
        entry.backlinkTypeId = obs.backlinkTypeId;
      }
    } else {
      domainTypeMap.set(obs.domain, {
        domain: obs.domain,
        backlinkTypeId: obs.backlinkTypeId,
        typeIds: [obs.backlinkTypeId],
        siteName: null,
        faviconData: null,
      });
    }
  }

  const allDomains = Array.from(
    new Set([
      ...domainRows.map((d) => d.domain),
      ...domainMetaRows.map((d) => d.domain),
    ])
  ).sort();

  return NextResponse.json({
    today: getTodayDateString(),
    projects: visibleProjects,
    backlinkTypes: typeRows,
    targetLinks: targetRows,
    employees: employeeRows,
    domains: allDomains,
    domainMappings: Array.from(domainTypeMap.values()),
  });
}

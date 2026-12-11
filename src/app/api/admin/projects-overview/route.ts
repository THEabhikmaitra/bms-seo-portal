import { NextResponse } from "next/server";
import { and, asc, eq, gte, ilike, lte, or, sql, SQL } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  domainMetadata,
  projectAssignments,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { resolveDatePresetRange } from "@/lib/dates";
import { toDomainIconSrc, toProjectIconSrc } from "@/lib/icon-url";

function parseIntOrNull(val: string | null): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const projectId = parseIntOrNull(searchParams.get("projectId"));
  const employeeId = parseIntOrNull(searchParams.get("employeeId"));
  const backlinkTypeId = parseIntOrNull(searchParams.get("backlinkTypeId"));
  const domain = searchParams.get("domain")?.trim().toLowerCase() || "";
  const sortMode = searchParams.get("sortMode") || "freq_desc";

  const dateRange = resolveDatePresetRange({
    preset: searchParams.get("preset") || "all",
    day: searchParams.get("day"),
    week: searchParams.get("week"),
    month: searchParams.get("month"),
    lastDays: parseIntOrNull(searchParams.get("lastDays")),
    startDate: searchParams.get("startDate"),
    endDate: searchParams.get("endDate"),
  });

  const projConds: SQL[] = [];
  if (projectId) projConds.push(eq(projects.id, projectId));
  if (q) {
    projConds.push(
      or(
        ilike(projects.name, `%${q}%`),
        ilike(projects.domain, `%${q}%`),
        ilike(projects.siteName, `%${q}%`)
      )!
    );
  }

  const linkConds: SQL[] = [];
  if (projectId) linkConds.push(eq(backlinks.projectId, projectId));
  if (employeeId) linkConds.push(eq(backlinks.employeeId, employeeId));
  if (domain) linkConds.push(eq(backlinks.backlinkDomain, domain));
  if (backlinkTypeId) {
    linkConds.push(
      or(
        eq(backlinks.backlinkTypeId, backlinkTypeId),
        sql`EXISTS (SELECT 1 FROM backlink_link_types blt WHERE blt.backlink_id = ${backlinks.id} AND blt.backlink_type_id = ${backlinkTypeId})`
      )!
    );
  }
  if (dateRange.startDate) {
    linkConds.push(gte(backlinks.publishDate, dateRange.startDate));
  }
  if (dateRange.endDate) {
    linkConds.push(lte(backlinks.publishDate, dateRange.endDate));
  }
  const linkWhere = linkConds.length > 0 ? and(...linkConds) : undefined;

  const [
    projRows,
    targetRows,
    assignRows,
    contribRows,
    domainAggRows,
    domainTypeRows,
  ] = await Promise.all([
    db
      .select()
      .from(projects)
      .where(projConds.length > 0 ? and(...projConds) : undefined)
      .orderBy(asc(projects.name)),
    db
      .select({
        id: targetLinks.id,
        projectId: targetLinks.projectId,
        url: targetLinks.url,
        label: targetLinks.label,
        isActive: targetLinks.isActive,
        createdAt: targetLinks.createdAt,
      })
      .from(targetLinks)
      .orderBy(asc(targetLinks.url)),
    db
      .select({
        projectId: projectAssignments.projectId,
        userId: users.id,
        username: users.username,
        displayName: users.displayName,
        assignedAt: projectAssignments.assignedAt,
      })
      .from(projectAssignments)
      .innerJoin(users, eq(projectAssignments.userId, users.id)),
    db
      .select({
        projectId: backlinks.projectId,
        employeeId: users.id,
        username: users.username,
        displayName: users.displayName,
        linksCount: sql<number>`COUNT(*)::int`,
        lastAddedAt: sql<string>`MAX(${backlinks.createdAt})`,
      })
      .from(backlinks)
      .innerJoin(users, eq(backlinks.employeeId, users.id))
      .where(linkWhere)
      .groupBy(
        backlinks.projectId,
        users.id,
        users.username,
        users.displayName
      ),
    db
      .select({
        projectId: backlinks.projectId,
        domain: backlinks.backlinkDomain,
        faviconData: domainMetadata.faviconData,
        siteName: domainMetadata.siteName,
        linksCount: sql<number>`COUNT(*)::int`,
        liveCount: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.httpStatus} >= 200 AND ${backlinks.httpStatus} < 300)::int`,
        firstAddedAt: sql<string>`MIN(${backlinks.createdAt})`,
        lastAddedAt: sql<string>`MAX(${backlinks.createdAt})`,
      })
      .from(backlinks)
      .leftJoin(
        domainMetadata,
        eq(backlinks.backlinkDomain, domainMetadata.domain)
      )
      .where(linkWhere)
      .groupBy(
        backlinks.projectId,
        backlinks.backlinkDomain,
        domainMetadata.faviconData,
        domainMetadata.siteName
      ),
    db
      .select({
        projectId: backlinks.projectId,
        domain: backlinks.backlinkDomain,
        typeId: backlinkTypes.id,
        typeName: backlinkTypes.name,
        typeColor: backlinkTypes.color,
      })
      .from(backlinks)
      .innerJoin(backlinkLinkTypes, eq(backlinks.id, backlinkLinkTypes.backlinkId))
      .innerJoin(
        backlinkTypes,
        eq(backlinkLinkTypes.backlinkTypeId, backlinkTypes.id)
      )
      .where(linkWhere)
      .groupBy(
        backlinks.projectId,
        backlinks.backlinkDomain,
        backlinkTypes.id,
        backlinkTypes.name,
        backlinkTypes.color
      ),
  ]);

  const targetsByProj = new Map<number, typeof targetRows>();
  for (const t of targetRows) {
    const list = targetsByProj.get(t.projectId) ?? [];
    list.push(t);
    targetsByProj.set(t.projectId, list);
  }

  const assignsByProj = new Map<number, typeof assignRows>();
  for (const a of assignRows) {
    const list = assignsByProj.get(a.projectId) ?? [];
    list.push(a);
    assignsByProj.set(a.projectId, list);
  }

  const contribsByProj = new Map<number, typeof contribRows>();
  for (const c of contribRows) {
    const list = contribsByProj.get(c.projectId) ?? [];
    list.push(c);
    contribsByProj.set(c.projectId, list);
  }

  const domTypesMap = new Map<
    string,
    Array<{ id: number; name: string; color: string }>
  >();
  for (const dt of domainTypeRows) {
    const key = `${dt.projectId}:${dt.domain}`;
    const list = domTypesMap.get(key) ?? [];
    list.push({ id: dt.typeId, name: dt.typeName, color: dt.typeColor });
    domTypesMap.set(key, list);
  }

  const domainsByProj = new Map<
    number,
    Array<{
      domain: string;
      faviconData: string | null;
      siteName: string | null;
      linksCount: number;
      liveCount: number;
      firstAddedAt: string;
      lastAddedAt: string;
      types: Array<{ id: number; name: string; color: string }>;
    }>
  >();

  for (const da of domainAggRows) {
    const list = domainsByProj.get(da.projectId) ?? [];
    list.push({
      domain: da.domain,
      faviconData: toDomainIconSrc(da.domain, da.faviconData),
      siteName: da.siteName,
      linksCount: da.linksCount,
      liveCount: da.liveCount,
      firstAddedAt: da.firstAddedAt,
      lastAddedAt: da.lastAddedAt,
      types: domTypesMap.get(`${da.projectId}:${da.domain}`) ?? [],
    });
    domainsByProj.set(da.projectId, list);
  }

  let items = projRows.map((p) => {
    const doms = (domainsByProj.get(p.id) ?? []).sort(
      (a, b) => b.linksCount - a.linksCount
    );
    const totalLinks = doms.reduce((acc, d) => acc + d.linksCount, 0);
    const lastBacklinkAt =
      doms.length > 0
        ? doms.reduce(
            (max, d) =>
              new Date(d.lastAddedAt) > new Date(max) ? d.lastAddedAt : max,
            doms[0].lastAddedAt
          )
        : null;

    return {
      id: p.id,
      name: p.name,
      domain: p.domain,
      siteName: p.siteName,
      faviconData: toProjectIconSrc(p.id, p.faviconData),
      groupName: p.groupName ?? null,
      tags: Array.isArray(p.tags) ? p.tags : [],
      status: p.status ?? (p.isActive ? "active" : "archived"),
      isActive: p.isActive,
      createdAt: p.createdAt,
      targetLinks: targetsByProj.get(p.id) ?? [],
      assignedUsers: assignsByProj.get(p.id) ?? [],
      contributors: (contribsByProj.get(p.id) ?? []).sort(
        (a, b) => b.linksCount - a.linksCount
      ),
      domainsBreakdown: doms,
      uniqueDomainsCount: doms.length,
      totalLinks,
      lastBacklinkAt,
    };
  });

  // When filtering by employee/type/domain/date, optionally hide projects with 0 matching links
  if (
    employeeId ||
    backlinkTypeId ||
    domain ||
    dateRange.startDate ||
    dateRange.endDate
  ) {
    items = items.filter((it) => it.totalLinks > 0);
  }

  items.sort((a, b) => {
    if (sortMode === "az") return a.name.localeCompare(b.name);
    if (sortMode === "za") return b.name.localeCompare(a.name);
    if (sortMode === "oldest") {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    }
    if (sortMode === "newest") {
      const ta = a.lastBacklinkAt ? new Date(a.lastBacklinkAt).getTime() : 0;
      const tb = b.lastBacklinkAt ? new Date(b.lastBacklinkAt).getTime() : 0;
      return tb - ta || b.id - a.id;
    }
    if (sortMode === "freq_asc") {
      return a.totalLinks - b.totalLinks || a.name.localeCompare(b.name);
    }
    return b.totalLinks - a.totalLinks || a.name.localeCompare(b.name);
  });

  return NextResponse.json({
    projects: items,
    totals: {
      totalProjects: items.length,
      totalLinks: items.reduce((acc, i) => acc + i.totalLinks, 0),
    },
  });
}

import { NextResponse } from "next/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  backlinkLinkTypes,
  backlinkTypes,
  backlinks,
  domainMetadata,
  projects,
  targetLinks,
  users,
} from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import {
  BacklinkFilterParams,
  buildBacklinkConditions,
} from "@/lib/backlinks-query";
import { toDomainIconSrc } from "@/lib/icon-url";
import { encodeMsgpack, resolveWireFormat, WIRE_MIME } from "@/lib/wire";

function parseIntOrNull(val: string | null): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const filters: BacklinkFilterParams = {
    projectId: parseIntOrNull(searchParams.get("projectId")),
    employeeId: parseIntOrNull(searchParams.get("employeeId")),
    backlinkTypeId: parseIntOrNull(searchParams.get("backlinkTypeId")),
    targetLinkId: parseIntOrNull(searchParams.get("targetLinkId")),
    domain: searchParams.get("domain"),
    q: searchParams.get("q"),
    httpStatusGroup:
      (searchParams.get("httpStatusGroup") as BacklinkFilterParams["httpStatusGroup"]) ||
      "all",
    preset: searchParams.get("preset") || "all",
    day: searchParams.get("day"),
    week: searchParams.get("week"),
    month: searchParams.get("month"),
    lastDays: parseIntOrNull(searchParams.get("lastDays")),
    startDate: searchParams.get("startDate"),
    endDate: searchParams.get("endDate"),
  };

  const sortMode = searchParams.get("sortMode") || "freq_desc";
  const { conditions } = buildBacklinkConditions(auth.user, filters);
  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  // Query matching rows aggregated by domain + employee + project
  const [domainAgg, empProjAgg, latestRows] = await Promise.all([
    db
      .select({
        domain: backlinks.backlinkDomain,
        faviconData: domainMetadata.faviconData,
        siteName: domainMetadata.siteName,
        linksCount: sql<number>`COUNT(*)::int`,
        liveCount: sql<number>`COUNT(*) FILTER (WHERE ${backlinks.httpStatus} >= 200 AND ${backlinks.httpStatus} < 300)::int`,
        firstAddedAt: sql<string>`MIN(${backlinks.createdAt})`,
        lastAddedAt: sql<string>`MAX(${backlinks.createdAt})`,
      })
      .from(backlinks)
      .innerJoin(projects, eq(backlinks.projectId, projects.id))
      .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
      .leftJoin(
        domainMetadata,
        eq(backlinks.backlinkDomain, domainMetadata.domain)
      )
      .where(whereClause)
      .groupBy(
        backlinks.backlinkDomain,
        domainMetadata.faviconData,
        domainMetadata.siteName
      ),
    db
      .select({
        domain: backlinks.backlinkDomain,
        employeeId: users.id,
        employeeName: users.displayName,
        employeeUsername: users.username,
        projectId: projects.id,
        projectName: projects.name,
        projectDomain: projects.domain,
        count: sql<number>`COUNT(*)::int`,
        lastAddedAt: sql<string>`MAX(${backlinks.createdAt})`,
      })
      .from(backlinks)
      .innerJoin(users, eq(backlinks.employeeId, users.id))
      .innerJoin(projects, eq(backlinks.projectId, projects.id))
      .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
      .where(whereClause)
      .groupBy(
        backlinks.backlinkDomain,
        users.id,
        users.displayName,
        users.username,
        projects.id,
        projects.name,
        projects.domain
      ),
    db
      .select({
        id: backlinks.id,
        domain: backlinks.backlinkDomain,
        publishedUrl: backlinks.publishedUrl,
        createdAt: backlinks.createdAt,
      })
      .from(backlinks)
      .innerJoin(projects, eq(backlinks.projectId, projects.id))
      .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
      .where(whereClause)
      .orderBy(sql`${backlinks.createdAt} DESC, ${backlinks.id} DESC`)
      .limit(2000),
  ]);

  const domains = domainAgg.map((d) => d.domain);
  const domainTypesMap = new Map<
    string,
    Array<{ id: number; name: string; color: string; count: number }>
  >();

  if (domains.length > 0) {
    const typeCounts = await db
      .select({
        domain: backlinks.backlinkDomain,
        typeId: backlinkTypes.id,
        typeName: backlinkTypes.name,
        typeColor: backlinkTypes.color,
        cnt: sql<number>`COUNT(*)::int`,
      })
      .from(backlinks)
      .innerJoin(projects, eq(backlinks.projectId, projects.id))
      .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
      .innerJoin(backlinkLinkTypes, eq(backlinks.id, backlinkLinkTypes.backlinkId))
      .innerJoin(
        backlinkTypes,
        eq(backlinkLinkTypes.backlinkTypeId, backlinkTypes.id)
      )
      .where(
        and(
          ...(whereClause ? [whereClause] : []),
          inArray(backlinks.backlinkDomain, domains)
        )
      )
      .groupBy(
        backlinks.backlinkDomain,
        backlinkTypes.id,
        backlinkTypes.name,
        backlinkTypes.color
      );

    for (const tc of typeCounts) {
      const list = domainTypesMap.get(tc.domain) ?? [];
      list.push({
        id: tc.typeId,
        name: tc.typeName,
        color: tc.typeColor,
        count: tc.cnt,
      });
      domainTypesMap.set(tc.domain, list);
    }
  }

  const latestByDomain = new Map<
    string,
    { id: number; publishedUrl: string; createdAt: Date }
  >();
  for (const r of latestRows) {
    if (!latestByDomain.has(r.domain)) {
      latestByDomain.set(r.domain, r);
    }
  }

  const breakdownMap = new Map<
    string,
    Array<{
      employeeId: number;
      employeeName: string;
      employeeUsername: string;
      projectId: number;
      projectName: string;
      projectDomain: string;
      count: number;
      lastAddedAt: string;
    }>
  >();
  for (const row of empProjAgg) {
    const list = breakdownMap.get(row.domain) ?? [];
    list.push({
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      employeeUsername: row.employeeUsername,
      projectId: row.projectId,
      projectName: row.projectName,
      projectDomain: row.projectDomain,
      count: row.count,
      lastAddedAt: row.lastAddedAt,
    });
    breakdownMap.set(row.domain, list);
  }

  const combined = domainAgg.map((d) => {
    const latest = latestByDomain.get(d.domain);
    const breakdown = (breakdownMap.get(d.domain) ?? []).sort(
      (a, b) => b.count - a.count
    );
    return {
      domain: d.domain,
      faviconData: toDomainIconSrc(d.domain, d.faviconData),
      siteName: d.siteName,
      linksCount: d.linksCount,
      liveCount: d.liveCount,
      firstAddedAt: d.firstAddedAt,
      lastAddedAt: d.lastAddedAt,
      lastBacklinkUrl: latest?.publishedUrl ?? null,
      lastBacklinkId: latest?.id ?? null,
      types: (domainTypesMap.get(d.domain) ?? []).sort((a, b) => b.count - a.count),
      breakdown,
    };
  });

  combined.sort((a, b) => {
    if (sortMode === "az") return a.domain.localeCompare(b.domain);
    if (sortMode === "za") return b.domain.localeCompare(a.domain);
    if (sortMode === "oldest") {
      return new Date(a.firstAddedAt).getTime() - new Date(b.firstAddedAt).getTime();
    }
    if (sortMode === "newest") {
      return new Date(b.lastAddedAt).getTime() - new Date(a.lastAddedAt).getTime();
    }
    if (sortMode === "freq_asc") {
      return a.linksCount - b.linksCount || a.domain.localeCompare(b.domain);
    }
    // freq_desc default
    return b.linksCount - a.linksCount || a.domain.localeCompare(b.domain);
  });

  const totalLinks = combined.reduce((acc, c) => acc + c.linksCount, 0);

  const payload = {
    domainSummary: combined,
    totals: {
      uniqueDomains: combined.length,
      totalLinks,
    },
  };

  if (resolveWireFormat(request) === "msgpack") {
    return new NextResponse(Buffer.from(encodeMsgpack(payload)), {
      status: 200,
      headers: {
        "Content-Type": WIRE_MIME.msgpack,
        "X-Wire-Format": "msgpack",
      },
    });
  }

  return NextResponse.json(payload);
}

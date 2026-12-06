import { and, eq, gte, ilike, inArray, lte, or, sql, SQL } from "drizzle-orm";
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
import { resolveDatePresetRange } from "./dates";
import { toDomainIconSrc, toProjectIconSrc } from "./icon-url";
import { maskUrlForDisplay } from "./rbac";
import { SessionUser } from "./auth";

export interface BacklinkFilterParams {
  projectId?: number | null;
  employeeId?: number | null;
  backlinkTypeId?: number | null;
  targetLinkId?: number | null;
  domain?: string | null;
  q?: string | null;
  httpStatusGroup?: "all" | "2xx" | "3xx" | "4xx_5xx" | "error" | "pending";
  qaStatus?: string | null;
  preset?: string | null;
  day?: string | null;
  week?: string | null;
  month?: string | null;
  lastDays?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  visibleOnly?: boolean;
  allowedProjectIds?: number[] | null;
  minHistoryDate?: string | null;
}

export type SortMode = "newest" | "oldest" | "az" | "za" | "freq_desc" | "freq_asc";
export type SortColumn =
  | "publish_date"
  | "published_url"
  | "backlink_domain"
  | "project"
  | "backlink_type"
  | "target_link"
  | "employee"
  | "http_status"
  | "created_at";

export function buildBacklinkConditions(
  session: SessionUser,
  filters: BacklinkFilterParams,
  options?: { overrideStartDate?: string | null; overrideEndDate?: string | null; skipDates?: boolean }
): {
  conditions: SQL[];
  nonDateConditions: SQL[];
  dateRange: ReturnType<typeof resolveDatePresetRange>;
} {
  const nonDateConditions: SQL[] = [];

  // Employee scope: view & edit only own rows; Admin views all
  if (session.role === "employee") {
    nonDateConditions.push(eq(backlinks.employeeId, session.id));
  } else if (filters.employeeId && filters.employeeId > 0) {
    nonDateConditions.push(eq(backlinks.employeeId, filters.employeeId));
  }

  if (filters.projectId && filters.projectId > 0) {
    nonDateConditions.push(eq(backlinks.projectId, filters.projectId));
  }
  if (filters.allowedProjectIds !== undefined && filters.allowedProjectIds !== null) {
    if (filters.allowedProjectIds.length === 0) {
      nonDateConditions.push(sql`1 = 0`);
    } else {
      nonDateConditions.push(inArray(backlinks.projectId, filters.allowedProjectIds));
    }
  }
  if (filters.backlinkTypeId && filters.backlinkTypeId > 0) {
    const typeId = filters.backlinkTypeId;
    nonDateConditions.push(
      or(
        eq(backlinks.backlinkTypeId, typeId),
        sql`EXISTS (SELECT 1 FROM backlink_link_types blt WHERE blt.backlink_id = ${backlinks.id} AND blt.backlink_type_id = ${typeId})`
      )!
    );
  }
  if (filters.targetLinkId && filters.targetLinkId > 0) {
    nonDateConditions.push(eq(backlinks.targetLinkId, filters.targetLinkId));
  }
  if (filters.domain && filters.domain.trim()) {
    nonDateConditions.push(eq(backlinks.backlinkDomain, filters.domain.trim().toLowerCase()));
  }
  if (filters.visibleOnly) {
    nonDateConditions.push(eq(backlinks.isVisibleInReport, true));
  }

  if (filters.httpStatusGroup === "2xx") {
    nonDateConditions.push(and(gte(backlinks.httpStatus, 200), lte(backlinks.httpStatus, 299))!);
  } else if (filters.httpStatusGroup === "3xx") {
    nonDateConditions.push(and(gte(backlinks.httpStatus, 300), lte(backlinks.httpStatus, 399))!);
  } else if (filters.httpStatusGroup === "4xx_5xx") {
    nonDateConditions.push(gte(backlinks.httpStatus, 400));
  } else if (filters.httpStatusGroup === "error") {
    nonDateConditions.push(eq(backlinks.httpStatus, 0));
  } else if (filters.httpStatusGroup === "pending") {
    nonDateConditions.push(sql`${backlinks.httpStatus} IS NULL`);
  }

  if (filters.qaStatus && filters.qaStatus !== "all") {
    if (filters.qaStatus === "alerts") {
      nonDateConditions.push(
        and(
          inArray(backlinks.qaStatus, [
            "lost",
            "broken",
            "link_missing",
            "noindex",
            "robots_blocked",
            "canonical_mismatch",
          ]),
          eq(backlinks.alertDismissed, false)
        )!
      );
    } else {
      nonDateConditions.push(eq(backlinks.qaStatus, filters.qaStatus));
    }
  }

  if (filters.q && filters.q.trim()) {
    const pattern = `%${filters.q.trim()}%`;
    nonDateConditions.push(
      or(
        ilike(backlinks.publishedUrl, pattern),
        ilike(backlinks.backlinkDomain, pattern),
        ilike(targetLinks.url, pattern),
        ilike(projects.name, pattern),
        ilike(backlinks.anchorText, pattern)
      )!
    );
  }

  const dateRange = resolveDatePresetRange({
    preset: filters.preset,
    day: filters.day,
    week: filters.week,
    month: filters.month,
    lastDays: filters.lastDays,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });

  const conditions = [...nonDateConditions];
  if (!options?.skipDates) {
    const rawStart =
      options?.overrideStartDate !== undefined ? options.overrideStartDate : dateRange.startDate;
    const effStart =
      filters.minHistoryDate && (!rawStart || rawStart < filters.minHistoryDate)
        ? filters.minHistoryDate
        : rawStart;
    const effEnd =
      options?.overrideEndDate !== undefined ? options.overrideEndDate : dateRange.endDate;

    if (effStart) {
      conditions.push(gte(backlinks.publishDate, effStart));
    }
    if (effEnd) {
      conditions.push(lte(backlinks.publishDate, effEnd));
    }
  }

  return { conditions, nonDateConditions, dateRange };
}

export function getSortOrderSql(sortMode: SortMode, sortCol: SortColumn) {
  const colExprMap: Record<SortColumn, SQL> = {
    publish_date: sql`${backlinks.publishDate}`,
    published_url: sql`LOWER(${backlinks.publishedUrl})`,
    backlink_domain: sql`${backlinks.backlinkDomain}`,
    project: sql`LOWER(${projects.name})`,
    backlink_type: sql`LOWER(${backlinkTypes.name})`,
    target_link: sql`LOWER(${targetLinks.url})`,
    employee: sql`LOWER(${users.displayName})`,
    http_status: sql`COALESCE(${backlinks.httpStatus}, -1)`,
    created_at: sql`${backlinks.createdAt}`,
  };

  const expr = Object.hasOwn(colExprMap, sortCol)
    ? colExprMap[sortCol]
    : colExprMap.publish_date;

  if (sortMode === "newest") {
    return sql`${backlinks.publishDate} DESC, ${backlinks.id} DESC`;
  }
  if (sortMode === "oldest") {
    return sql`${backlinks.publishDate} ASC, ${backlinks.id} ASC`;
  }
  if (sortMode === "az") {
    return sql`${expr} ASC, ${backlinks.id} DESC`;
  }
  if (sortMode === "za") {
    return sql`${expr} DESC, ${backlinks.id} DESC`;
  }
  if (sortMode === "freq_asc") {
    return sql`COUNT(*) OVER (PARTITION BY ${expr}) ASC, ${expr} ASC, ${backlinks.id} DESC`;
  }
  // freq_desc
  return sql`COUNT(*) OVER (PARTITION BY ${expr}) DESC, ${expr} ASC, ${backlinks.id} DESC`;
}

const ALLOWED_PAGE_SIZES = new Set([25, 50, 100, 200, 500, 1000]);

export async function queryBacklinksPage(params: {
  session: SessionUser;
  filters: BacklinkFilterParams;
  sortMode: SortMode;
  sortCol: SortColumn;
  page: number;
  pageSize?: number;
  cursorDate?: string | null;
  cursorId?: number | null;
  compare?: boolean;
  maskUrls?: boolean;
}) {
  const requestedSize = Number(params.pageSize ?? 50);
  const pageSize = ALLOWED_PAGE_SIZES.has(requestedSize)
    ? requestedSize
    : Math.min(1000, Math.max(1, requestedSize || 50));
  const page = Math.max(1, params.page);

  const { conditions, nonDateConditions, dateRange } = buildBacklinkConditions(
    params.session,
    params.filters
  );

  // Total count (respecting role visibility scope only)
  const totalScopeCond =
    params.session.role === "employee"
      ? eq(backlinks.employeeId, params.session.id)
      : undefined;

  const totalCountPromise = db
    .select({ cnt: sql<number>`COUNT(*)::int` })
    .from(backlinks)
    .where(totalScopeCond);

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const filteredCountPromise = db
    .select({ cnt: sql<number>`COUNT(*)::int` })
    .from(backlinks)
    .innerJoin(projects, eq(backlinks.projectId, projects.id))
    .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
    .where(whereClause);

  let prevCountPromise: Promise<{ cnt: number }[]> | null = null;
  if (params.compare && dateRange.prevStartDate && dateRange.prevEndDate) {
    const prevConds = [
      ...nonDateConditions,
      gte(backlinks.publishDate, dateRange.prevStartDate),
      lte(backlinks.publishDate, dateRange.prevEndDate),
    ];
    prevCountPromise = db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(backlinks)
      .innerJoin(projects, eq(backlinks.projectId, projects.id))
      .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
      .where(and(...prevConds));
  }

  // Keyset optimization for newest/oldest when cursor is passed
  const rowConditions = [...conditions];
  let useOffset = (page - 1) * pageSize;

  if (
    (params.sortMode === "newest" || params.sortMode === "oldest") &&
    params.cursorDate &&
    params.cursorId &&
    params.cursorId > 0
  ) {
    if (params.sortMode === "newest") {
      rowConditions.push(
        sql`(${backlinks.publishDate}, ${backlinks.id}) < (${params.cursorDate}::date, ${params.cursorId}::bigint)`
      );
    } else {
      rowConditions.push(
        sql`(${backlinks.publishDate}, ${backlinks.id}) > (${params.cursorDate}::date, ${params.cursorId}::bigint)`
      );
    }
    useOffset = 0;
  }

  const orderBySql = getSortOrderSql(params.sortMode, params.sortCol);
  const rowWhere = rowConditions.length > 0 ? and(...rowConditions) : undefined;

  const rowsPromise = db
    .select({
      id: backlinks.id,
      projectId: backlinks.projectId,
      projectName: projects.name,
      projectDomain: projects.domain,
      projectFaviconData: projects.faviconData,
      employeeId: backlinks.employeeId,
      employeeName: users.displayName,
      employeeUsername: users.username,
      backlinkTypeId: backlinks.backlinkTypeId,
      backlinkTypeName: backlinkTypes.name,
      backlinkTypeColor: backlinkTypes.color,
      targetLinkId: backlinks.targetLinkId,
      targetUrl: targetLinks.url,
      publishedUrl: backlinks.publishedUrl,
      backlinkDomain: backlinks.backlinkDomain,
      domainFaviconData: domainMetadata.faviconData,
      domainSiteName: domainMetadata.siteName,
      publishDate: backlinks.publishDate,
      isVisibleInReport: backlinks.isVisibleInReport,
      httpStatus: backlinks.httpStatus,
      httpStatusCheckedAt: backlinks.httpStatusCheckedAt,
      httpError: backlinks.httpError,
      anchorText: backlinks.anchorText,
      linkRel: backlinks.linkRel,
      linkFound: backlinks.linkFound,
      isNoindex: backlinks.isNoindex,
      isCanonicalOk: backlinks.isCanonicalOk,
      canonicalUrl: backlinks.canonicalUrl,
      isRobotsBlocked: backlinks.isRobotsBlocked,
      qaStatus: backlinks.qaStatus,
      lostDetectedAt: backlinks.lostDetectedAt,
      alertDismissed: backlinks.alertDismissed,
      versionCount: backlinks.versionCount,
      createdAt: backlinks.createdAt,
      updatedAt: backlinks.updatedAt,
    })
    .from(backlinks)
    .innerJoin(projects, eq(backlinks.projectId, projects.id))
    .innerJoin(users, eq(backlinks.employeeId, users.id))
    .innerJoin(backlinkTypes, eq(backlinks.backlinkTypeId, backlinkTypes.id))
    .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
    .leftJoin(domainMetadata, eq(backlinks.backlinkDomain, domainMetadata.domain))
    .where(rowWhere)
    .orderBy(orderBySql)
    .limit(pageSize)
    .offset(useOffset);

  const [[totalRes], [filteredRes], rows, prevRes] = await Promise.all([
    totalCountPromise,
    filteredCountPromise,
    rowsPromise,
    prevCountPromise ?? Promise.resolve(null),
  ]);

  const totalCount = totalRes?.cnt ?? 0;
  const filteredCount = filteredRes?.cnt ?? 0;
  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));

  let comparison: {
    previousCount: number;
    deltaPercent: number | null;
    prevStartDate: string;
    prevEndDate: string;
  } | null = null;

  if (prevRes && dateRange.prevStartDate && dateRange.prevEndDate) {
    const previousCount = prevRes[0]?.cnt ?? 0;
    const deltaPercent =
      previousCount === 0
        ? filteredCount > 0
          ? 100
          : 0
        : Number((((filteredCount - previousCount) / previousCount) * 100).toFixed(1));

    comparison = {
      previousCount,
      deltaPercent,
      prevStartDate: dateRange.prevStartDate,
      prevEndDate: dateRange.prevEndDate,
    };
  }

  const lastRow = rows[rows.length - 1];
  const nextCursor =
    lastRow && (params.sortMode === "newest" || params.sortMode === "oldest")
      ? { date: lastRow.publishDate, id: lastRow.id }
      : null;

  // Batch-load all attached backlink types for the page rows
  const rowIds = rows.map((r) => r.id);
  const typesMap = new Map<
    number,
    Array<{ id: number; name: string; color: string }>
  >();

  if (rowIds.length > 0) {
    const linkTypeRows = await db
      .select({
        backlinkId: backlinkLinkTypes.backlinkId,
        id: backlinkTypes.id,
        name: backlinkTypes.name,
        color: backlinkTypes.color,
      })
      .from(backlinkLinkTypes)
      .innerJoin(
        backlinkTypes,
        eq(backlinkLinkTypes.backlinkTypeId, backlinkTypes.id)
      )
      .where(inArray(backlinkLinkTypes.backlinkId, rowIds));

    for (const lt of linkTypeRows) {
      const list = typesMap.get(lt.backlinkId) ?? [];
      list.push({ id: lt.id, name: lt.name, color: lt.color });
      typesMap.set(lt.backlinkId, list);
    }
  }

  const enrichedRows = rows.map((r) => ({
    ...r,
    publishedUrl: params.maskUrls ? maskUrlForDisplay(r.publishedUrl) : r.publishedUrl,
    urlMasked: Boolean(params.maskUrls),
    projectFaviconData: toProjectIconSrc(r.projectId, r.projectFaviconData),
    domainFaviconData: toDomainIconSrc(r.backlinkDomain, r.domainFaviconData),
    types: typesMap.get(r.id) ?? [
      {
        id: r.backlinkTypeId,
        name: r.backlinkTypeName,
        color: r.backlinkTypeColor,
      },
    ],
  }));

  return {
    rows: enrichedRows,
    pagination: {
      page,
      pageSize,
      totalCount,
      filteredCount,
      totalPages,
      nextCursor,
    },
    dateRange,
    comparison,
  };
}

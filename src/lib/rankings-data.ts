import { asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  keywordRankDates,
  keywordRankHistory,
  keywordRankings,
  projectKeywords,
  projectLocations,
  projectProfiles,
  projects,
} from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import { ensureModulesReady } from "@/lib/modules-db";
import { parseProjectTags } from "@/lib/project-tags";
import {
  normalizeRankingChannels,
  type RankingChannelId,
} from "@/lib/ranking-channels";
import { getAssignedProjectIdsForUser } from "@/lib/rbac-server";

export interface RankingProjectRow {
  id: number;
  name: string;
  domain: string;
  groupName: string | null;
  tags: string[];
  country: string;
  kwCount: number;
  top10Count: number;
  droppedCount: number;
}

export interface RankingLocationRow {
  id: number;
  projectId: number;
  label: string;
  city: string | null;
  country: string;
}

export interface RankingKeywordRow {
  id: number;
  projectId: number;
  projectName: string;
  projectDomain: string;
  keyword: string;
  targetUrl: string;
  country: string;
  currentPos: number | null;
  previousPos: number | null;
  bestPos: number | null;
  gscClicks: number;
  gscImpressions: number;
  channels: RankingChannelId[];
  priority: string;
}

export interface RankingSlotRow {
  id: number;
  keywordId: number;
  projectId: number;
  locationId: number | null;
  channel: string;
  engine: string;
  currentPos: number | null;
  previousPos: number | null;
  bestPos: number | null;
  cited: boolean;
  citedUrl: string | null;
}

export interface RankingDateRow {
  id: number;
  projectId: number | null;
  checkDate: string;
}

export interface RankingHistoryRow {
  id: number;
  keywordId: number;
  projectId: number;
  locationId: number | null;
  channel: string;
  engine: string;
  checkDate: string;
  pos: number | null;
  cited: boolean;
}

export async function loadRankingsWorkspaceData(
  user: SessionUser,
  filterProjectId?: number | null
): Promise<{
  projects: RankingProjectRow[];
  locations: RankingLocationRow[];
  keywords: RankingKeywordRow[];
  rankings: RankingSlotRow[];
  rankDates: RankingDateRow[];
  history: RankingHistoryRow[];
}> {
  await ensureModulesReady();

  let allowedIds: number[] | null = null;
  if (
    user.role === "employee" &&
    user.permissions?.strictProjectIsolation
  ) {
    allowedIds = await getAssignedProjectIdsForUser(user.id);
    if (allowedIds.length === 0) {
      return {
        projects: [],
        locations: [],
        keywords: [],
        rankings: [],
        rankDates: [],
        history: [],
      };
    }
  }

  const filterPid =
    filterProjectId && Number.isInteger(filterProjectId) && filterProjectId > 0
      ? filterProjectId
      : null;

  const [projectRows, profileRows, kwAgg, locRows, kwRows, rankRows, dateRows, histRows] =
    await Promise.all([
      allowedIds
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
      db
        .select({
          id: projectLocations.id,
          projectId: projectLocations.projectId,
          label: projectLocations.label,
          city: projectLocations.city,
          country: projectLocations.country,
        })
        .from(projectLocations)
        .where(
          filterPid
            ? eq(projectLocations.projectId, filterPid)
            : allowedIds
            ? inArray(projectLocations.projectId, allowedIds)
            : undefined
        )
        .orderBy(asc(projectLocations.label)),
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
          channels: projectKeywords.channels,
          priority: projectKeywords.priority,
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
      db
        .select({
          id: keywordRankings.id,
          keywordId: keywordRankings.keywordId,
          projectId: keywordRankings.projectId,
          locationId: keywordRankings.locationId,
          channel: keywordRankings.channel,
          engine: keywordRankings.engine,
          currentPos: keywordRankings.currentPos,
          previousPos: keywordRankings.previousPos,
          bestPos: keywordRankings.bestPos,
          cited: keywordRankings.cited,
          citedUrl: keywordRankings.citedUrl,
        })
        .from(keywordRankings)
        .where(
          filterPid
            ? eq(keywordRankings.projectId, filterPid)
            : allowedIds
            ? inArray(keywordRankings.projectId, allowedIds)
            : undefined
        )
        .limit(10_000),
      db
        .select({
          id: keywordRankDates.id,
          projectId: keywordRankDates.projectId,
          checkDate: keywordRankDates.checkDate,
        })
        .from(keywordRankDates)
        .where(
          filterPid
            ? eq(keywordRankDates.projectId, filterPid)
            : allowedIds && allowedIds.length > 0
            ? or(isNull(keywordRankDates.projectId), inArray(keywordRankDates.projectId, allowedIds))
            : undefined
        )
        .orderBy(desc(keywordRankDates.checkDate))
        .limit(200),
      db
        .select({
          id: keywordRankHistory.id,
          keywordId: keywordRankHistory.keywordId,
          projectId: keywordRankHistory.projectId,
          locationId: keywordRankHistory.locationId,
          channel: keywordRankHistory.channel,
          engine: keywordRankHistory.engine,
          checkDate: keywordRankHistory.checkDate,
          pos: keywordRankHistory.pos,
          cited: keywordRankHistory.cited,
        })
        .from(keywordRankHistory)
        .where(
          filterPid
            ? eq(keywordRankHistory.projectId, filterPid)
            : allowedIds
            ? inArray(keywordRankHistory.projectId, allowedIds)
            : undefined
        )
        .orderBy(desc(keywordRankHistory.checkDate))
        .limit(25_000),
    ]);

  const countryMap = new Map(profileRows.map((p) => [p.projectId, p.country]));
  const aggMap = new Map(kwAgg.map((a) => [a.projectId, a]));
  const projMap = new Map(projectRows.map((p) => [p.id, p]));

  return {
    projects: projectRows.map((p) => {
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
    }),
    locations: locRows,
    keywords: kwRows.map((k) => {
      const p = projMap.get(k.projectId);
      return {
        ...k,
        channels: normalizeRankingChannels(k.channels),
        projectName: p?.name ?? `#${k.projectId}`,
        projectDomain: p?.domain ?? "",
      };
    }),
    rankings: rankRows,
    rankDates: dateRows,
    history: histRows,
  };
}

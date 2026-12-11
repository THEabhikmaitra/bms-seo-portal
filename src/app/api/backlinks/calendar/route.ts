import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { backlinks, projects, targetLinks } from "@/db/schema";
import { requireModuleApi } from "@/lib/module-guard";
import { BacklinkFilterParams, buildBacklinkConditions } from "@/lib/backlinks-query";
import {
  addDays,
  getMonthBounds,
  getTodayDateString,
  parseDateParts,
} from "@/lib/dates";
import { computeTargetProgress } from "@/lib/targets-engine";

function parseIntOrNull(val: string | null): number | null {
  if (!val) return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(request: Request) {
  const auth = await requireModuleApi("canViewBacklinks");
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const today = getTodayDateString();
  const rawMonth = searchParams.get("month") || today.slice(0, 7);
  const mMatch = /^(\d{4})-(\d{2})$/.exec(rawMonth);
  const todayParts = parseDateParts(today)!;
  const year = mMatch ? Number(mMatch[1]) : todayParts.year;
  const monthNum = mMatch
    ? Math.min(12, Math.max(1, Number(mMatch[2])))
    : todayParts.month;

  const monthStr = `${year}-${String(monthNum).padStart(2, "0")}`;
  const bounds = getMonthBounds(year, monthNum);

  const projectId = parseIntOrNull(searchParams.get("projectId"));
  const employeeId = parseIntOrNull(searchParams.get("employeeId"));
  const backlinkTypeId = parseIntOrNull(searchParams.get("backlinkTypeId"));
  const targetLinkId = parseIntOrNull(searchParams.get("targetLinkId"));
  const domain = searchParams.get("domain");

  const filters: BacklinkFilterParams = {
    projectId,
    employeeId,
    backlinkTypeId,
    targetLinkId,
    domain,
    q: searchParams.get("q"),
    httpStatusGroup:
      (searchParams.get("httpStatusGroup") as BacklinkFilterParams["httpStatusGroup"]) ||
      "all",
  };

  const { conditions } = buildBacklinkConditions(auth.user, filters, {
    overrideStartDate: bounds.start,
    overrideEndDate: bounds.end,
  });

  const [dailyRows, targetProgress] = await Promise.all([
    db
      .select({
        date: backlinks.publishDate,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(backlinks)
      .innerJoin(projects, eq(backlinks.projectId, projects.id))
      .innerJoin(targetLinks, eq(backlinks.targetLinkId, targetLinks.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .groupBy(backlinks.publishDate),
    computeTargetProgress(auth.user, {
      employeeId,
      projectId,
      backlinkTypeId,
      domain,
      targetLinkId,
      referenceDate: today,
    }),
  ]);

  const countByDate = new Map<string, number>();
  for (const r of dailyRows) {
    countByDate.set(r.date, r.count);
  }

  const days: Array<{
    date: string;
    dayOfWeek: number;
    isWorkingDay: boolean;
    count: number;
    target: number;
  }> = [];

  let cursor = bounds.start;
  while (cursor <= bounds.end) {
    const parts = parseDateParts(cursor)!;
    const dow = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
    const isWorkingDay = dow >= 1 && dow <= 5;
    days.push({
      date: cursor,
      dayOfWeek: dow,
      isWorkingDay,
      count: countByDate.get(cursor) ?? 0,
      target: isWorkingDay ? targetProgress.dailyTarget : 0,
    });
    cursor = addDays(cursor, 1);
  }

  return NextResponse.json({
    month: monthStr,
    startDate: bounds.start,
    endDate: bounds.end,
    today,
    days,
    targetProgress,
  });
}
